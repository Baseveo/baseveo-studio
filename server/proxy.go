package main

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"
)

// forwardedPrefixes are the gateway routes Studio calls: the proxy forwards
// nothing else, so the key it adds opens no route Studio does not need.
var forwardedPrefixes = []string{"/meta/v1/", "/rest/v1/", "/auth/v1/admin/", "/storage/v1/", functionsPrefix}

// functionsPrefix holds the administration of edge functions, and the functions themselves, which
// Studio calls to try them.
const functionsPrefix = "/functions/v1/"

// apiSettings is what the proxy needs to call the gateway in Studio's name.
type apiSettings struct {
	// target is the gateway, inside the Docker network (STUDIO_API_URL).
	target *url.URL
	// serviceKey is the service_role key, which never leaves the server (SERVICE_ROLE_KEY).
	serviceKey string
	// schema is the schema the rest service exposes, which Studio edits (STUDIO_SCHEMA).
	schema string
	// allowedHosts are the host names the page may be opened at (STUDIO_ALLOWED_HOSTS).
	allowedHosts []string
}

type errorBody struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

type configBody struct {
	Schema string `json:"schema"`
}

func writeError(writer http.ResponseWriter, status int, code, message string) {
	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(status)
	if err := json.NewEncoder(writer).Encode(errorBody{Error: code, Message: message}); err != nil {
		slog.Warn("error response not written", "error", err)
	}
}

// newAPIHandler serves /api/: Studio's settings at /api/config, and the gateway routes Studio
// uses, forwarded with the service_role key.
func newAPIHandler(settings apiSettings) http.Handler {
	proxy := &httputil.ReverseProxy{
		Rewrite: func(request *httputil.ProxyRequest) {
			request.Out.URL.Path = strings.TrimPrefix(request.In.URL.Path, "/api")
			request.Out.URL.RawPath = strings.TrimPrefix(request.In.URL.RawPath, "/api")
			request.SetURL(settings.target)
			// Whatever credentials the browser sent (the dashboard's basic authentication, a
			// cookie) are not the gateway's business; the key is the only credential it gets.
			for _, name := range []string{"Authorization", "Cookie", "Apikey", "Proxy-Authorization"} {
				request.Out.Header.Del(name)
			}
			request.Out.Header.Set("Apikey", settings.serviceKey)
			request.Out.Header.Set("Authorization", "Bearer "+settings.serviceKey)
		},
		ModifyResponse: func(response *http.Response) error {
			// The code of a project wrote this answer. Studio shows it as text: opened as a page, it
			// would run with Studio's rights.
			if strings.HasPrefix(response.Request.URL.Path, functionsPrefix) {
				response.Header.Set("Content-Security-Policy", "sandbox; default-src 'none'")
				response.Header.Set("Content-Disposition", "attachment")
				response.Header.Del("Set-Cookie")
			}
			return nil
		},
		ErrorHandler: func(writer http.ResponseWriter, request *http.Request, err error) {
			if request.Context().Err() != nil {
				// The browser closed the request, such as the SQL editor's Cancel: nobody reads
				// the answer, and closing the request to the gateway stopped the work behind it.
				writer.WriteHeader(statusClientClosedRequest)
				return
			}
			slog.Error("gateway not reached", "error", err)
			writeError(writer, http.StatusBadGateway, "gateway_unavailable", "Studio could not reach the API.")
		},
	}

	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if !allowedHost(request.Host, settings.allowedHosts) {
			// A name Studio is not served at, such as a domain an attacker made point to
			// 127.0.0.1 (DNS rebinding), would make the browser treat the attacker's page as
			// Studio's origin.
			writeError(writer, http.StatusForbidden, "host_not_allowed", "Studio is not served at this host name; see STUDIO_ALLOWED_HOSTS.")
			return
		}
		if crossSite(request) {
			// The proxy adds the key to whatever reaches it: a page of another site must not be
			// able to make the browser send it requests (CSRF).
			writeError(writer, http.StatusForbidden, "cross_site_request", "Studio's API only answers Studio's own pages.")
			return
		}

		name := strings.TrimPrefix(request.URL.Path, "/api")
		if name == "/config" && request.Method == http.MethodGet {
			writer.Header().Set("Content-Type", "application/json")
			writer.Header().Set("Cache-Control", "no-store")
			if err := json.NewEncoder(writer).Encode(configBody{Schema: settings.schema}); err != nil {
				slog.Warn("config response not written", "error", err)
			}
			return
		}
		// A path with "." or ".." segments could leave the forwarded routes once the gateway
		// cleans it: refused rather than cleaned here.
		if path.Clean(name) != name || !forwarded(name) {
			writeError(writer, http.StatusNotFound, "not_found", "Studio does not forward this route.")
			return
		}

		// A script runs up to the statement timeout and a file can be large: the server's
		// timeouts, meant for its own files, do not apply to the gateway's answers.
		controller := http.NewResponseController(writer)
		for _, clear := range []func(time.Time) error{controller.SetReadDeadline, controller.SetWriteDeadline} {
			if err := clear(time.Time{}); err != nil {
				slog.Warn("deadline not cleared", "error", err)
			}
		}
		proxy.ServeHTTP(writer, request)
	})
}

func forwarded(name string) bool {
	return slices.ContainsFunc(forwardedPrefixes, func(prefix string) bool {
		return strings.HasPrefix(name, prefix) || name == strings.TrimSuffix(prefix, "/")
	})
}

// allowedHost reports whether host, the Host header with its optional port, names Studio.
func allowedHost(host string, allowed []string) bool {
	name := host
	if withoutPort, _, err := net.SplitHostPort(host); err == nil {
		name = withoutPort
	}
	name = strings.Trim(strings.ToLower(name), "[]")
	return slices.ContainsFunc(allowed, func(candidate string) bool {
		return strings.Trim(strings.ToLower(candidate), "[]") == name
	})
}

// crossSite reports a request a browser sent for another site's page. Browsers say so in
// Sec-Fetch-Site; older ones only send Origin, compared with the host. Clients that are not
// browsers send neither, and cannot be led by another site.
func crossSite(request *http.Request) bool {
	if site := request.Header.Get("Sec-Fetch-Site"); site != "" {
		return site != "same-origin"
	}
	origin := request.Header.Get("Origin")
	if origin == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	return err != nil || !strings.EqualFold(parsed.Host, request.Host)
}

// statusClientClosedRequest is the status nginx made common for a request its client gave up on.
const statusClientClosedRequest = 499

// parseAPIURL checks STUDIO_API_URL: an absolute http or https URL.
func parseAPIURL(raw string) (*url.URL, error) {
	parsed, err := url.Parse(raw)
	if err != nil {
		return nil, err
	}
	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, errors.New("STUDIO_API_URL must be an absolute http or https URL, such as http://gateway:8000")
	}
	return parsed, nil
}

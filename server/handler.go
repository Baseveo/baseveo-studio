package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"
)

// contentSecurityPolicy lets the page load only its own files and call only its own server,
// which forwards to the gateway.
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; " +
	"img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; " +
	"form-action 'none'; frame-ancestors 'none'"

type health struct {
	Service string `json:"service"`
	Status  string `json:"status"`
	Version string `json:"version"`
}

func report(state health) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		writer.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(writer).Encode(state); err != nil {
			slog.Warn("health response not written", "error", err)
		}
	})
}

// newHandler serves the files of files, the version at /healthz and /readyz, api under /api/, and
// index.html at the root and at every screen address (/tables/public/todos), where Studio reads
// its route from the URL. Folders are never listed, and a missing file (a name with an
// extension, or under assets/) is a 404 rather than the page.
func newHandler(files fs.FS, version string, api http.Handler) http.Handler {
	router := http.NewServeMux()
	router.Handle("/api/", api)
	router.Handle("GET /healthz", report(health{Service: "studio", Status: "ok", Version: version}))
	// Studio is ready as soon as it listens: its pages need nothing else, and they show what the
	// gateway answers when a service is down.
	router.Handle("GET /readyz", report(health{Service: "studio", Status: "ready", Version: version}))
	// "/" rather than "GET /": a method on one pattern and not on the other would make the two
	// conflict for ServeMux.
	router.HandleFunc("/", func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet && request.Method != http.MethodHead {
			writer.Header().Set("Allow", "GET, HEAD")
			http.Error(writer, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		setSecurityHeaders(writer.Header())
		name := strings.TrimPrefix(request.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}
		// ValidPath refuses "..", empty elements and a trailing slash.
		if !fs.ValidPath(name) {
			http.NotFound(writer, request)
			return
		}
		if isScreenAddress(name) {
			name = "index.html"
		}
		contents, info, err := open(files, name)
		if err != nil {
			if !errors.Is(err, fs.ErrNotExist) {
				slog.Warn("file not served", "path", name, "error", err)
			}
			http.NotFound(writer, request)
			return
		}
		// Vite puts a hash of their contents in the names of assets/ files: they never change.
		// index.html points to them and must be checked again on every load.
		if strings.HasPrefix(name, "assets/") {
			writer.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			writer.Header().Set("Cache-Control", "no-cache")
		}
		// ServeContent picks the Content-Type from the name and answers Range and
		// If-Modified-Since requests.
		http.ServeContent(writer, request, name, info.ModTime(), contents)
	})
	return router
}

// isScreenAddress reports whether name is the address of a Studio screen rather than of a file:
// files have an extension, and everything under assets/ is a file.
func isScreenAddress(name string) bool {
	if name == "index.html" || strings.HasPrefix(name, "assets/") {
		return false
	}
	last := name[strings.LastIndex(name, "/")+1:]
	return !strings.Contains(last, ".")
}

// open reads a regular file of files; a folder counts as missing.
func open(files fs.FS, name string) (*bytes.Reader, fs.FileInfo, error) {
	info, err := fs.Stat(files, name)
	if err != nil {
		return nil, nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, nil, fs.ErrNotExist
	}
	contents, err := fs.ReadFile(files, name)
	if err != nil {
		return nil, nil, err
	}
	return bytes.NewReader(contents), info, nil
}

func setSecurityHeaders(header http.Header) {
	header.Set("Content-Security-Policy", contentSecurityPolicy)
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("X-Frame-Options", "DENY")
	header.Set("Referrer-Policy", "no-referrer")
	header.Set("Cross-Origin-Opener-Policy", "same-origin")
}

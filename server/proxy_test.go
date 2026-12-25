package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

// received is what the fake gateway saw of the last forwarded request.
type received struct {
	path, rawQuery, apikey, authorization, cookie string
}

func fakeGateway(t *testing.T) (*url.URL, *received) {
	t.Helper()
	last := &received{}
	gateway := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		*last = received{
			path:          request.URL.EscapedPath(),
			rawQuery:      request.URL.RawQuery,
			apikey:        request.Header.Get("Apikey"),
			authorization: request.Header.Get("Authorization"),
			cookie:        request.Header.Get("Cookie"),
		}
		writer.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(gateway.Close)
	target, err := url.Parse(gateway.URL)
	if err != nil {
		t.Fatal(err)
	}
	return target, last
}

func testSettings(target *url.URL) apiSettings {
	return apiSettings{target: target, serviceKey: "test-service-key", schema: "shop", allowedHosts: []string{"127.0.0.1", "localhost"}}
}

// send makes a same-origin request from Studio's page at 127.0.0.1:54402.
func send(t *testing.T, handler http.Handler, method, target string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(method, target, nil)
	request.Host = "127.0.0.1:54402"
	request.Header.Set("Sec-Fetch-Site", "same-origin")
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func TestForwardsStudioRoutesWithTheKeyInsteadOfTheBrowsersCredentials(t *testing.T) {
	target, last := fakeGateway(t)
	handler := newAPIHandler(testSettings(target))

	response := send(t, handler, http.MethodGet, "/api/storage/v1/object/photos/a%2Fb.png?download=1", map[string]string{
		"Authorization": "Basic ZGFzaGJvYXJkOnNlY3JldA==",
		"Cookie":        "session=browser",
	})

	if response.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", response.Code)
	}
	want := received{
		path: "/storage/v1/object/photos/a%2Fb.png", rawQuery: "download=1",
		apikey: "test-service-key", authorization: "Bearer test-service-key",
	}
	if *last != want {
		t.Errorf("gateway received %+v, want %+v", *last, want)
	}
}

func TestForwardsOnlyTheRoutesStudioUses(t *testing.T) {
	target, last := fakeGateway(t)
	handler := newAPIHandler(testSettings(target))

	for _, path := range []string{"/api/auth/v1/token", "/api/realtime/v1/websocket", "/api/meta/v1/../../auth/v1/token", "/api/healthz"} {
		if response := send(t, handler, http.MethodPost, path, nil); response.Code != http.StatusNotFound {
			t.Errorf("%s: status %d, want 404", path, response.Code)
		}
	}
	if last.path != "" {
		t.Errorf("the gateway received %s", last.path)
	}
}

// A function's answer is code that Studio did not write: it must not run as a page of Studio.
func TestAnAnswerOfAFunctionCannotRunInStudio(t *testing.T) {
	gateway := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "text/html")
		writer.Header().Set("Content-Security-Policy", "default-src *")
		writer.Header().Set("Set-Cookie", "a=b")
	}))
	t.Cleanup(gateway.Close)
	target, err := url.Parse(gateway.URL)
	if err != nil {
		t.Fatal(err)
	}

	response := send(t, newAPIHandler(testSettings(target)), http.MethodGet, "/api/functions/v1/hello", nil)

	if policy := response.Header().Get("Content-Security-Policy"); !strings.HasPrefix(policy, "sandbox;") {
		t.Errorf("Content-Security-Policy %q does not sandbox the answer", policy)
	}
	if disposition := response.Header().Get("Content-Disposition"); disposition != "attachment" {
		t.Errorf("Content-Disposition %q, want attachment", disposition)
	}
	if cookie := response.Header().Get("Set-Cookie"); cookie != "" {
		t.Errorf("cookie %q was kept", cookie)
	}
}

func TestRefusesRequestsFromAnotherSite(t *testing.T) {
	target, last := fakeGateway(t)
	handler := newAPIHandler(testSettings(target))

	for _, headers := range []map[string]string{
		{"Sec-Fetch-Site": "cross-site"},
		{"Sec-Fetch-Site": "same-site"},
		{"Sec-Fetch-Site": "", "Origin": "https://attacker.example"},
	} {
		if response := send(t, handler, http.MethodPost, "/api/meta/v1/query", headers); response.Code != http.StatusForbidden {
			t.Errorf("%v: status %d, want 403", headers, response.Code)
		}
	}
	if last.path != "" {
		t.Errorf("the gateway received %s", last.path)
	}
}

func TestRefusesAHostNameStudioIsNotServedAt(t *testing.T) {
	target, _ := fakeGateway(t)
	handler := newAPIHandler(testSettings(target))
	request := httptest.NewRequest(http.MethodGet, "/api/meta/v1/schemas", nil)
	// A domain an attacker made point to 127.0.0.1: for the browser, the page is same-origin.
	request.Host = "rebind.attacker.example:54402"
	request.Header.Set("Sec-Fetch-Site", "same-origin")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusForbidden {
		t.Errorf("status %d, want 403", recorder.Code)
	}
}

func TestGivesStudioTheExposedSchema(t *testing.T) {
	target, _ := fakeGateway(t)

	response := send(t, newAPIHandler(testSettings(target)), http.MethodGet, "/api/config", nil)

	var body configBody
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body.Schema != "shop" {
		t.Errorf("schema %q, want shop", body.Schema)
	}
}

func TestReportsAGatewayItCannotReach(t *testing.T) {
	target, err := url.Parse("http://127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}

	response := send(t, newAPIHandler(testSettings(target)), http.MethodGet, "/api/meta/v1/schemas", nil)

	if response.Code != http.StatusBadGateway || !strings.Contains(response.Body.String(), `"gateway_unavailable"`) {
		t.Errorf("status %d, body %q, want 502 gateway_unavailable", response.Code, response.Body.String())
	}
}

func TestRequiresTheGatewayAndTheKey(t *testing.T) {
	cases := map[string]map[string]string{
		"no key":         {"STUDIO_API_URL": "http://gateway:8000"},
		"no gateway":     {"SERVICE_ROLE_KEY": "key"},
		"relative URL":   {"STUDIO_API_URL": "gateway:8000", "SERVICE_ROLE_KEY": "key"},
		"another scheme": {"STUDIO_API_URL": "ftp://gateway", "SERVICE_ROLE_KEY": "key"},
		"example key":    {"STUDIO_API_URL": "http://gateway:8000", "SERVICE_ROLE_KEY": "Change-Me-to-a-secret-key-of-at-least-32-bytes"},
	}
	for name, variables := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := readAPISettings(func(key string) string { return variables[key] }); err == nil {
				t.Error("settings accepted")
			}
		})
	}
}

func TestDefaultsToThePublicSchemaOnTheLoopback(t *testing.T) {
	variables := map[string]string{"STUDIO_API_URL": "http://gateway:8000", "SERVICE_ROLE_KEY": "key"}

	settings, err := readAPISettings(func(key string) string { return variables[key] })

	if err != nil {
		t.Fatal(err)
	}
	if settings.schema != "public" || !allowedHost("[::1]:54402", settings.allowedHosts) || !allowedHost("localhost:54402", settings.allowedHosts) {
		t.Errorf("settings %+v", settings)
	}
}

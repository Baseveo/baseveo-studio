package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func testFiles() fstest.MapFS {
	return fstest.MapFS{
		"index.html":           {Data: []byte("<!doctype html><title>Baseveo Studio</title>")},
		"assets/index-abc.js":  {Data: []byte("console.log('studio')")},
		"assets/index-abc.css": {Data: []byte("body{}")},
	}
}

func get(t *testing.T, handler http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
	return recorder
}

func TestServesIndexAtTheRootWithSecurityHeaders(t *testing.T) {
	response := get(t, newHandler(testFiles(), "v1.0.0", http.NotFoundHandler()), "/")

	if response.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", response.Code)
	}
	if !strings.Contains(response.Body.String(), "Baseveo Studio") {
		t.Errorf("body %q does not hold index.html", response.Body.String())
	}
	if got := response.Header().Get("Cache-Control"); got != "no-cache" {
		t.Errorf("Cache-Control %q, want no-cache", got)
	}
	for _, name := range []string{"Content-Security-Policy", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"} {
		if response.Header().Get(name) == "" {
			t.Errorf("missing %s", name)
		}
	}
}

func TestServesHashedAssetsAsImmutable(t *testing.T) {
	response := get(t, newHandler(testFiles(), "v1.0.0", http.NotFoundHandler()), "/assets/index-abc.js")

	if response.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", response.Code)
	}
	if got := response.Header().Get("Cache-Control"); !strings.Contains(got, "immutable") {
		t.Errorf("Cache-Control %q, want immutable", got)
	}
	if got := response.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/javascript") {
		t.Errorf("Content-Type %q, want text/javascript", got)
	}
}

func TestNeverListsFoldersNorServesUnknownPaths(t *testing.T) {
	handler := newHandler(testFiles(), "v1.0.0", http.NotFoundHandler())

	for _, path := range []string{"/assets/", "/assets/missing", "/missing.js", "/tables/missing.css", "/../index.html/x", "/index.html/"} {
		// ServeMux first redirects a path that is not clean to its clean form.
		if response := get(t, handler, path); response.Code != http.StatusNotFound && response.Code/100 != 3 {
			t.Errorf("%s: status %d, want 404 or a redirect", path, response.Code)
		}
	}
}

func TestReportsItsVersion(t *testing.T) {
	response := get(t, newHandler(testFiles(), "v1.2.3", http.NotFoundHandler()), "/healthz")

	var body health
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body != (health{Service: "studio", Status: "ok", Version: "v1.2.3"}) {
		t.Errorf("health %+v", body)
	}
}

func TestServesThePageAtScreenAddresses(t *testing.T) {
	handler := newHandler(testFiles(), "dev", http.NotFoundHandler())
	for _, path := range []string{"/sql", "/tables/public/todos"} {
		response := get(t, handler, path)
		if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), "<title>Baseveo Studio</title>") {
			t.Errorf("%s: status %d, body %q, want index.html", path, response.Code, response.Body.String())
		}
		if response.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("%s: no Content-Security-Policy", path)
		}
	}
}

func TestTheAPIIsServedUnderItsPrefixAndThePageOnlyCallsItsOwnServer(t *testing.T) {
	api := http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) { writer.WriteHeader(http.StatusTeapot) })
	handler := newHandler(testFiles(), "dev", api)

	if response := get(t, handler, "/api/meta/v1/schemas"); response.Code != http.StatusTeapot {
		t.Errorf("/api/ status %d, want the API handler", response.Code)
	}
	if policy := get(t, handler, "/").Header().Get("Content-Security-Policy"); !strings.Contains(policy, "connect-src 'self';") {
		t.Errorf("Content-Security-Policy %q, want connect-src 'self'", policy)
	}
}

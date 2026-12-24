package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestProbeTellsWhetherTheServerIsReady(t *testing.T) {
	unavailable := http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.WriteHeader(http.StatusServiceUnavailable)
	})
	tests := []struct {
		name    string
		handler http.Handler
		stopped bool
		ready   bool
	}{
		{name: "ready", handler: newHandler(testFiles(), "v1.0.0", http.NotFoundHandler()), ready: true},
		{name: "answers an error", handler: unavailable},
		{name: "nothing listens", handler: unavailable, stopped: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(test.handler)
			defer server.Close()
			address, err := url.Parse(server.URL)
			if err != nil {
				t.Fatal(err)
			}
			if test.stopped {
				server.Close()
			}

			err = probe(t.Context(), address.Port())

			if (err == nil) != test.ready {
				t.Errorf("error %v, want ready %t", err, test.ready)
			}
		})
	}
}

func TestReadyzAnswersItsStateRatherThanThePage(t *testing.T) {
	response := get(t, newHandler(testFiles(), "v1.0.0", http.NotFoundHandler()), "/readyz")

	want := `{"service":"studio","status":"ready","version":"v1.0.0"}` + "\n"
	if response.Code != http.StatusOK || response.Body.String() != want {
		t.Errorf("status %d, body %q, want 200 and %q", response.Code, response.Body.String(), want)
	}
}

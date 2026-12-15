// Command server serves Studio in the published image: the built files (vite
// build), and under /api/ the gateway routes Studio uses, called with the service_role key it
// holds. The key never reaches the browser. The server adds no sign-in of its own: locally it
// is only published on the loopback, on a server it sits behind the proxy's basic
// authentication.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

// version is set at build time with -ldflags "-X main.version=v1.2.3", reported by /healthz.
var version = "dev"

func main() {
	root := environment("STUDIO_ROOT", "/studio")
	port := environment("PORT", "8080")
	if _, err := os.Stat(root + "/index.html"); err != nil {
		slog.Error("no index.html in STUDIO_ROOT", "root", root, "error", err)
		os.Exit(1)
	}
	settings, err := readAPISettings(os.Getenv)
	if err != nil {
		slog.Error("Studio is not configured", "error", err)
		os.Exit(1)
	}

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           newHandler(os.DirFS(root), version, newAPIHandler(settings)),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			slog.Warn("shutdown", "error", err)
		}
	}()

	slog.Info("studio listening", "port", port, "version", version)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

// readAPISettings reads the proxy's settings; STUDIO_API_URL and SERVICE_ROLE_KEY are required.
func readAPISettings(lookup func(string) string) (apiSettings, error) {
	rawURL, serviceKey := lookup("STUDIO_API_URL"), lookup("SERVICE_ROLE_KEY")
	if rawURL == "" || serviceKey == "" {
		return apiSettings{}, errors.New("set STUDIO_API_URL (the gateway, such as http://gateway:8000) and SERVICE_ROLE_KEY")
	}
	// The example values of compose/.env.example contain change-me: they are public, so a
	// dashboard started with one would hand full control of the database to anyone.
	if strings.Contains(strings.ToLower(serviceKey), "change-me") {
		return apiSettings{}, errors.New("SERVICE_ROLE_KEY is an example value: set the key the gateway uses")
	}
	target, err := parseAPIURL(rawURL)
	if err != nil {
		return apiSettings{}, err
	}
	schema := lookup("STUDIO_SCHEMA")
	if schema == "" {
		schema = "public"
	}
	hosts := lookup("STUDIO_ALLOWED_HOSTS")
	if hosts == "" {
		// Locally Studio is only published on the loopback.
		hosts = "127.0.0.1,localhost,::1"
	}
	allowed := []string{}
	for host := range strings.SplitSeq(hosts, ",") {
		if trimmed := strings.TrimSpace(host); trimmed != "" {
			allowed = append(allowed, trimmed)
		}
	}
	return apiSettings{target: target, serviceKey: serviceKey, schema: schema, allowedHosts: allowed}, nil
}

func environment(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

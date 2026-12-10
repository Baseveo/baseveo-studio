// Command server serves Studio's built files (vite build) in the published image. Studio runs
// entirely in the browser: the server only sends files, holds no key and calls no service.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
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

	server := &http.Server{
		Addr:              ":" + port,
		Handler:           newHandler(os.DirFS(root), version),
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

func environment(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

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

// contentSecurityPolicy lets the page load only its own files. connect-src stays open because
// the user types the address of their gateway, which can be any origin.
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; " +
	"img-src 'self' data: blob:; connect-src *; object-src 'none'; base-uri 'none'; " +
	"form-action 'none'; frame-ancestors 'none'"

type health struct {
	Service string `json:"service"`
	Status  string `json:"status"`
	Version string `json:"version"`
}

// newHandler serves the files of files, index.html at the root, and the version at /healthz.
// Folders are never listed: Studio has a single page, so any other path is a 404.
func newHandler(files fs.FS, version string) http.Handler {
	router := http.NewServeMux()
	router.HandleFunc("GET /healthz", func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		writer.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(writer).Encode(health{Service: "studio", Status: "ok", Version: version}); err != nil {
			slog.Warn("health response not written", "error", err)
		}
	})
	router.HandleFunc("GET /", func(writer http.ResponseWriter, request *http.Request) {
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

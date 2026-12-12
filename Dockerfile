# Studio's published image: the files of `vite build`, served by the small Go server in
# server/, which also forwards Studio's calls to the gateway with the service_role key it gets
# from its environment (STUDIO_API_URL, SERVICE_ROLE_KEY), so the key never reaches the browser.

# The built files are the same for every platform: build them once, on the runner's platform.
FROM --platform=$BUILDPLATFORM node:24 AS web
WORKDIR /source
RUN npm install --global pnpm@10.33.3
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# Cross-compiled by Go: much faster than emulating arm64 with QEMU.
FROM --platform=$BUILDPLATFORM golang:1.27 AS server
ARG TARGETOS TARGETARCH
# The release workflow passes the tag; a local build reports "dev".
ARG VERSION=dev
WORKDIR /source
COPY server/ ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/studio-server .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=web /source/dist /studio
COPY --from=server /out/studio-server /studio-server
EXPOSE 8080
ENTRYPOINT ["/studio-server"]

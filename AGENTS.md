# baseveo-studio

Baseveo's React (Vite) dashboard: table editor, SQL editor, users and files. It goes through the gateway, never directly to the services: `/meta/v1` for the catalog and SQL, `/rest/v1` for rows, `/auth/v1/admin` for accounts, `/storage/v1` for files, always with the `service_role` key.

## Commands

- `pnpm dev`: development server
- `pnpm check`: format, lint, type check, tests and build, to run before handing in a change
- CI (`.github/workflows/check.yml`, on every push to `main` and every pull request): `pnpm check`, `go vet` and `go test` of `server/`, and a build of the image that is then started and asked for `/` and `/healthz`
- Release (`.github/workflows/release.yml`, on a `vX.Y.Z` tag, the same as the services'): builds the image for amd64 and arm64 and pushes it to `ghcr.io/baseveo/baseveo-studio`
- DCO (`.github/workflows/dco.yml`, on every pull request): fails if a commit is not signed off by its own author; rules in `CONTRIBUTING.md` of `Baseveo/.github`
- Security (`.github/workflows/security.yml`, on every push to `main`, every pull request and every Monday): `pnpm audit --prod`, gitleaks on the whole history and zizmor on the workflows, through the workflow shared in `Baseveo/.github` and pinned to one of its commits; false positives of gitleaks go in `.gitleaksignore`

## Structure

- `src/api`: HTTP client for the gateway (`client.ts`) and zod schemas of the responses (`schemas.ts`). Studio does not use the `@baseveo/baseveo-js` SDK yet: it is not published on npm, and CI only has this repo.
- `src/connection`: connection form, connection kept in `sessionStorage`
- `src/tables`: table list, paginated grid, row form, value conversions (`rowValues.ts`)
- `src/sql`: SQL editor and result display
- `src/users`: paginated account list, search by email, creation and deletion
- `src/files`: buckets, a bucket's files, upload, download and deletion
- `src/test-support`: fake `fetch` and test tables
- `server/`: Go server of the published image (`Dockerfile`): serves `dist/` with security headers and `/healthz`; standard library only, so it needs no `vendor/`

## Rules not to break

- The `service_role` key stays in `sessionStorage`, never in `localStorage` or in the URL.
- A row is edited or deleted by its primary key only; without a primary key, the table is read-only.
- A deletion (row, user, file, bucket) asks for confirmation.
- The interface is in English.

## Conventions

- Code organized by domain in `src/<domain>/` (components, types and tests together).
- `strict`, never `any` or `@ts-ignore`, `as const` and `satisfies` for literal data.
- Vitest + Testing Library tests next to the components, querying by accessible role.

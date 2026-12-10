# baseveo-studio

Baseveo's web dashboard. Today: table editor (list, add, edit, delete rows), SQL editor, users (search, create, delete) and files (buckets, upload, download, delete). Coming: access policies, logs.

## Running

Each Baseveo version publishes a Studio image, `ghcr.io/baseveo/baseveo-studio:vX.Y.Z`, next to the services' images. It serves Studio's files on port 8080, on `127.0.0.1` only:

```bash
docker run -d --name baseveo-studio --restart unless-stopped -p 127.0.0.1:54402:8080 ghcr.io/baseveo/baseveo-studio:v1.0.0
```

Then open http://127.0.0.1:54402. On a server, reach it through an SSH tunnel (`ssh -L 54402:127.0.0.1:54402 server`) rather than publishing it: Studio itself holds no key, but whoever opens it is asked for the `service_role` key. `GET /healthz` answers its version.

As long as the repositories are private, so is the image: `docker login ghcr.io` with a GitHub token that has `read:packages`.

To develop Studio:

```bash
pnpm install && pnpm dev
```

Studio opens on a connection form: the project's API URL (`http://127.0.0.1:54400` for a stack started by `baseveo start`), its `service_role` key (in `baseveo/.env`) and the exposed schema. The key stays in `sessionStorage`: it is gone when the tab closes.

The gateway must allow Studio's origin (`CORS_ALLOWED_ORIGINS`, such as `http://127.0.0.1:54402`); the CLI's local stack allows them all.

## Versions

Studio is released with Baseveo: the same `vX.Y.Z` tag as the services, tested with the services of that version. Run the Studio of your stack's version. It only calls `/v1` routes, which stay compatible within a major version (decision 0028 in `baseveo-docs`), so within 1.x it also works with a newer stack; with an older stack, a page that needs a route the stack does not have yet shows the gateway's error.

## Things to know

- Rows go through `/rest/v1` with the `service_role` key: RLS filters nothing. Only tables with a primary key can be edited; views and tables without a key are read-only.
- Fields are sent as text and converted by Postgres to the column's type; an empty field when adding keeps the default value, the NULL checkbox sends `null`, and `json` and `jsonb` columns expect JSON.
- The SQL editor goes through `/meta/v1/query`: the script runs as the database owner, without RLS, in a transaction. `Ctrl+Enter` or `Cmd+Enter` runs it.
- Users go through `/auth/v1/admin/users`. A user created here signs in with the password entered; they receive no email. Deleting one closes their sessions, but their access tokens stay valid until they expire.
- Files go through `/storage/v1` with the `service_role` key, and therefore without the policies of `storage.objects`. An upload never replaces a file with the same name; a bucket can only be deleted once empty.

## Checking

```bash
pnpm check
```

Runs Prettier, ESLint, the type check, Vitest then the Vite build.

The image's server (`server/`, Go, standard library only) serves the built files with a strict Content Security Policy, never lists folders and answers 404 for any other path:

```bash
(cd server && go test ./...)
docker build -t baseveo-studio . && docker run --rm -p 127.0.0.1:54402:8080 baseveo-studio
```

## License

Apache-2.0, see `LICENSE`. Contributions are signed off with `git commit -s` (DCO), see [CONTRIBUTING.md](https://github.com/Baseveo/.github/blob/main/CONTRIBUTING.md).

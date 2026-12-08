# baseveo-studio

Baseveo's web dashboard. Today: table editor (list, add, edit, delete rows), SQL editor, users (search, create, delete) and files (buckets, upload, download, delete). Coming: access policies, logs.

## Running

```bash
pnpm install && pnpm dev
```

Studio opens on a connection form: the project's API URL (`http://127.0.0.1:54400` for a stack started by `baseveo start`), its `service_role` key (in `baseveo/.env`) and the exposed schema. The key stays in `sessionStorage`: it is gone when the tab closes.

The gateway must allow Studio's origin (`CORS_ALLOWED_ORIGINS`); the CLI's local stack allows them all.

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

## License

Apache-2.0, see `LICENSE`. Contributions are signed off with `git commit -s` (DCO), see [CONTRIBUTING.md](https://github.com/Baseveo/.github/blob/main/CONTRIBUTING.md).

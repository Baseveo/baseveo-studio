# baseveo-studio

Baseveo's web dashboard. Today: table editor (filter, sort, add, edit, delete, export, import rows; create and change tables), SQL editor (completion, tabs, saved scripts, templates, format, query plans, charts and exports of results, cancel, history), schema view (tables, primary keys and the references between them), users (search, create, delete), access policies (row level security per table, policies created from templates, edited or deleted, with the SQL shown before it runs and copied for a migration) edge functions (code, versions, secrets, logs, try a call) and files (buckets with their visibility, size limit and allowed types; search, sort, upload, download, delete). Coming: logs.

The same screens will be those of the Baseveo Cloud console: this repository also publishes them as the `@baseveo/studio` package, which the console mounts. Self-hosters use the image below.

## Running

Studio is reached as Supabase Studio is: its image serves the pages and, under `/api/`, forwards Studio's calls to the gateway with the `service_role` key it holds, so the key never reaches the browser. It asks for no password itself.

- **Locally**, `baseveo start` runs it next to the stack, on http://127.0.0.1:54402 (the API's port + 2), and it opens without signing in.
- **Self-hosted**, the stack of `baseveo-infra` runs it behind Caddy, at the root of `BASEVEO_DOMAIN`, after the dashboard password.

Each Baseveo version publishes the image, `ghcr.io/baseveo/baseveo-studio:vX.Y.Z`, next to the services' images. Its settings:

| Variable               | Role                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `STUDIO_API_URL`       | the gateway, as Studio's server reaches it, such as `http://gateway:8000`; required                                   |
| `SERVICE_ROLE_KEY`     | the key Studio's server calls the gateway with; required, and refused when it contains `change-me` (an example value) |
| `STUDIO_SCHEMA`        | the schema the API exposes, which Studio edits; `public` by default                                                   |
| `STUDIO_ALLOWED_HOSTS` | host names Studio is opened at, comma separated; `127.0.0.1,localhost,::1` by default, the domain behind a proxy      |
| `PORT`                 | `8080` by default                                                                                                     |

The server only forwards the routes Studio uses (`/meta/v1`, `/rest/v1`, `/auth/v1/admin`, `/storage/v1`), and refuses a request sent by another site's page or at another host name: otherwise a web page could use the key through the visitor's browser. Never publish the image anywhere but the loopback without a password in front of it: whoever reaches it has full control of the database. `GET /healthz` answers its version, and `GET /readyz` that it is ready, as soon as it listens. In the image, `/studio-server healthcheck` asks for the latter and exits with 1 when the server is not ready.

The image is public: no registry login is needed.

To develop Studio, start a stack with `baseveo start`, then:

```bash
pnpm install && pnpm dev
```

Vite sends `/api/` to that stack's Studio, which adds the key (`STUDIO_DEV_API` names another one).

Each screen has its address (`/tables/public/todos`, `/sql`, `/schema`, `/users`, `/policies`, `/files`, `/functions/send-email`), which can be bookmarked or shared. A table's address holds its filters, sort and page too: `/tables/public/todos?filter=email:ilike:*@acme.com&order=created_at.desc`.

## The package

`@baseveo/studio` exports the `Studio` component and what a host gives it:

```tsx
import { Studio } from '@baseveo/studio';
import '@baseveo/studio/fonts.css';
import '@baseveo/studio/styles.css';

<Studio
  transport={{ baseURL: '/api/projects/abc', headers: () => ({}), credentials: 'include' }}
  schema="public"
  location={{ path, href: (path) => `/project/abc${path}`, navigate }}
  topBar={<MyTopBar />}
  hostLinks={[{ label: 'Usage', href: '/project/abc/usage' }]}
/>;
```

- `transport`: the base URL the gateway routes are appended to, the headers that carry the credentials, and `credentials: 'include'` for a host that signs in with a cookie. The `service_role` key stays on the host's server, which adds it: `sameOriginTransport` is the image's.
- `location`: the path relative to the host's base path **with its query** (`/tables/public/todos?page=2`), the `href` of a path, and `navigate`. The host owns the URL. A host whose `path` leaves the query out shows tables without their filters, sort and page.
- `topBar` and `hostLinks`: what the host shows around the screens.

It is published with each version on the organization's GitHub Packages npm registry. `react` and `react-dom` 19 are peer dependencies.

## Versions

Studio is released with Baseveo: the same `vX.Y.Z` tag as the services, tested with the services of that version. Run the Studio of your stack's version. It only calls `/v1` routes, which stay compatible within a major version, so within 1.x it also works with a newer stack; with an older stack, a page that needs a route the stack does not have yet shows the gateway's error.

## Things to know

- Rows are read through `/rest/v1` with the `service_role` key: RLS filters nothing. Only tables with a primary key can be edited; views and tables without a key are read-only.
- Edits wait on screen until Save changes: a double click edits a cell, the panel edits or adds a whole row, and Delete marks the selected rows. They are saved together through `/meta/v1/query`, in the order they were made and in one transaction, as the database owner and so without RLS: when one is refused, nothing is saved and Studio shows which. Leaving the table with edits that wait asks for a confirmation.
- Filters and sort are applied by the rest service, still without RLS. All the filters must hold. In `like` and `ilike`, `*` stands for any text, and `%` and `_` for themselves; `in` takes values separated by commas, in double quotes when they hold one. A click on a header sorts, Shift and a click adds a column to the sort; the primary key always comes last, so that pages stay stable. "About N rows" is the exact number on a small table and the planner's estimate on a large one.
- `numeric` and `bigint` values are shown, edited, filtered and used as row keys as the strings the services send, with every digit: a key beyond 2^53 edits its own row, never its neighbour, and an amount such as `19.90` keeps its zero. Rows are sorted by Postgres, on the column's own type.
- Fields are sent as text, never written into the SQL, and converted by Postgres to the column's type; an empty field when adding keeps the default value, the NULL checkbox sends `NULL`, `json` and `jsonb` columns expect JSON, and arrays are JSON or a Postgres literal such as `{a,b}`.
- Export makes a CSV or an SQL file (one `INSERT` per row) of the selected rows, or of all those that the filters keep, in the order shown. The browser reads them 1,000 at a time, without a snapshot: rows written during the export may be in it or not. It does not start above 100,000 rows: use `baseveo db dump --data-only` or `pg_dump`. In CSV, `NULL` is an empty field and an empty text is `""`; documents and arrays are JSON, except arrays of documents, enums and composite types, written as Postgres does. The SQL keeps the identity values and leaves out the generated columns; it does not move the sequences.
- Import fills an existing table from a CSV file in UTF-8, of at most 50 MB and 100,000 rows, read in the browser. The rows go through `/meta/v1/query` in batches of 500 or fewer, one transaction each, as the database owner: without RLS, and with the table's triggers. The first row refused stops the import, with its line and its values; the batches before it stay in the table, and Studio says up to which line. A field with nothing in it is `NULL` or an empty text, as chosen; `""` is always an empty text. Identity values are kept as the file gives them, and the sequence does not follow. For more, use `psql` and `\copy`.
- New table and Structure create, change and drop tables: columns, primary key, unique, check, foreign keys, RLS and Realtime. Studio shows the SQL before it runs through `/meta/v1/query`, one transaction for each change, and marks the place of an error in it. What deletes or converts values asks for the table's name. Types, defaults and conditions are SQL that you write, run as shown. Structure waits until the edits of the rows are saved or discarded.
- A new table has RLS on, and so returns no row to the `anon` and `authenticated` keys until it has a policy.
- A table changed in Studio is not in your migrations: Copy the SQL into a new one (`baseveo migration new`) to keep it in Git. Views, indexes, enums and functions are made in the SQL editor or a migration.
- The SQL editor goes through `/meta/v1/query`: the script runs as the database owner, without RLS, in a transaction. `Ctrl+Enter` or `Cmd+Enter` runs it, or only what is selected. Cancel closes the request, which makes Postgres stop the script and roll back what it had not committed. The last 50 scripts run are kept in the browser's `localStorage`, one list per project, and not in the database: a script can hold a secret, such as a role's password.
- The SQL editor completes keywords, schemas, tables, views and columns, from a catalog read when it opens and after a script that creates, alters or drops something. `Ctrl+/` comments a line, `Shift+Alt+F` formats the script and `Ctrl+F` searches it; `Tab` indents, and `Escape` then `Tab` leaves the editor. Format only changes spaces, and leaves a script that it cannot read as it is.
- Each tab of the SQL editor has its own script, result and undo history. A double click or `F2` renames it, dragging it or `Alt` with an arrow moves it. The tabs and their scripts stay in the browser's `localStorage`, one list per project, shared by its windows; the results do not.
- Save (`Ctrl+S` or `Cmd+S`) keeps a script in the project's database, in the schema `baseveo_studio`, through `/meta/v1/studio`: everyone who opens Studio on this project sees it, with its folders and favorites, and it is in the backups of the database. Do not save a script that holds a secret. The history and the tabs never leave the browser. When someone else saved another text under the same script, Studio asks before it replaces it; a script deleted elsewhere stays in its tab, as one to save.
- Before it runs a `DROP`, a `TRUNCATE`, an `ALTER TABLE` that drops a column, or a `DELETE` or `UPDATE` without `WHERE`, the SQL editor lists the statements and asks. This catches mistakes and protects from nothing: it does not look into functions, `DO` blocks or strings.
- Explain shows the plan of the statement selected, or of the one at the cursor, without running it. Explain analyze runs it to measure each step, in a transaction that is always rolled back: only the next values of sequences, and what a function did outside the database, stay.
- A result can be copied as CSV, JSON or Markdown, downloaded, or drawn as bars or a line, one point per row in the order of the rows. All of it is made in the browser from the rows received, at most the `MAX_ROWS` of the meta service (1,000 by default): use `COPY` or `baseveo db dump` for more. Values stay text in JSON, so that numbers keep every digit.
- Each template runs as it is, on a table of its own. The one for `pg_cron` and the one for `pgvector` need their extension: the self-hosted stack has both, the one of `baseveo start` has neither, and the server's superuser enables them.
- Users go through `/auth/v1/admin/users`. A user created here signs in with the password entered; they receive no email. Deleting one closes their sessions, but their access tokens stay valid until they expire.
- Files go through `/storage/v1` with the `service_role` key, and therefore without the policies of `storage.objects`. An upload never replaces a file with the same name; a bucket can only be deleted once empty. A bucket's largest file (empty for the storage service's own `MAX_FILE_SIZE`) and allowed types (`image/*, application/pdf`, empty for any) are set at creation or with Edit settings; making a bucket public asks for a confirmation, since anyone can then read every file of it.
- Files are searched and sorted by the storage service, over the whole bucket and not only the page shown. Search in names looks after the name prefix, so a prefix such as `team/` searches in that folder and those below; the text is literal, case does not count, accents do. Files are sorted by name at first; a click on Name, Size or Modified sorts from the smallest or oldest, a second click the other way, and files with the same size or date go by name. Another search, prefix or order goes back to the first page, and another bucket forgets them. It needs a storage service that has `search` and `sort` on its lists.
- Edge functions go through `/functions/v1/admin`, for a project that runs them ([contract](https://github.com/Baseveo/baseveo-functions/blob/main/functions.md)).
  - Studio edits and deploys a function that imports nothing. The CLI bundles the others: Studio shows their files. A change made here is not in your repository: `baseveo functions download <name> --remote` brings it back.
  - A deployment replaces the version that you read, and nothing else: if someone deployed in the meantime, it is refused. A version that does not start is refused with its error, and the active one stays.
  - The value of a secret is sent once and never shown again. The logs show what a function wrote, as text: do not write a secret there.
  - Try makes a real call with the `service_role` key: it passes the access rule, and `context.user` is `null`. The answer is shown as text.
  - When a call fails, its record in Logs has the error, the output and the request ID, which finds the same request in the logs of the gateway and of the other services.

## Upgrading

- **Exact numbers**: from this version, the rest service, Realtime and the meta service send `numeric` and `bigint` values as strings. Studio shows them unchanged, so nothing changes on screen except that large keys and amounts keep every digit. A Studio from before this version, run against a newer stack, keeps working, since it treats row values as text; run the Studio of your stack's version all the same, as the Versions section says.

## Checking

The `e2e` workflow tests the proposed merge on internal pull requests (except Dependabot) and can also run manually. It builds this checkout with the other stack components and runs the [SDK end-to-end suite](https://github.com/Baseveo/baseveo-js#end-to-end-tests-from-source). The job summary lists the exact revisions.

```bash
pnpm check
```

Runs Prettier, ESLint, the type check, Vitest, the Vite build of the image, then the build of the package.

The image's server (`server/`, Go, standard library only) serves the built files with a strict Content Security Policy, answers `index.html` at every screen address, never lists folders, answers 404 for a missing file, and forwards `/api/` as above:

```bash
(cd server && go test ./...)
```

## License

Apache-2.0, see `LICENSE`. The image holds the licenses of its dependencies in `/licenses`. Contributions are signed off with `git commit -s` (DCO), see [CONTRIBUTING.md](https://github.com/Baseveo/.github/blob/main/CONTRIBUTING.md).

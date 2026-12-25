/**
 * Scripts to start from. Each one runs as it is on a new project, on tables of its own, except
 * for an extension that the server does not have.
 * @module
 */

/** A script offered in the Templates menu. */
export interface Template {
  readonly name: string;
  readonly script: string;
}

/** The scripts of the Templates menu. */
export const templates = [
  {
    name: 'Table with RLS',
    script: `-- A table whose rows belong to the user who adds them.
create table tasks (
  id bigint generated always as identity primary key,
  owner uuid not null default baseveo.user_id(),
  title text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

alter table tasks enable row level security;

grant select, insert, update, delete on tasks to authenticated;

create policy "users read their tasks" on tasks
  for select to authenticated
  using (owner = baseveo.user_id());

create policy "users add their tasks" on tasks
  for insert to authenticated
  with check (owner = baseveo.user_id());

create policy "users change their tasks" on tasks
  for update to authenticated
  using (owner = baseveo.user_id())
  with check (owner = baseveo.user_id());

create policy "users delete their tasks" on tasks
  for delete to authenticated
  using (owner = baseveo.user_id());
`,
  },
  {
    name: 'One policy per role',
    script: `-- Everyone reads what is published; signed-in users read everything.
create table articles (
  id bigint generated always as identity primary key,
  title text not null,
  published boolean not null default false
);

alter table articles enable row level security;

grant select on articles to anon, authenticated;

create policy "visitors read published articles" on articles
  for select to anon
  using (published);

create policy "signed-in users read every article" on articles
  for select to authenticated
  using (true);
`,
  },
  {
    name: 'updated_at trigger',
    script: `-- Keeps the time of the last change of each row.
create table profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  updated_at timestamptz not null default now()
);

alter table profiles enable row level security;

create function set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on profiles
  for each row execute function set_updated_at();
`,
  },
  {
    name: 'Full-text search',
    script: `-- Searches the title and the body; a match in the title counts more.
create table posts (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null default '',
  search tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') ||
    setweight(to_tsvector('english', body), 'B')
  ) stored
);

alter table posts enable row level security;

create index posts_search on posts using gin (search);

insert into posts (title, body)
values ('Hello world', 'The first post'), ('Second post', 'Nothing to see here');

select id, title, ts_rank(search, query) as rank
from posts, websearch_to_tsquery('english', 'first post') as query
where search @@ query
order by rank desc;
`,
  },
  {
    name: 'Scheduled job (pg_cron)',
    script: `-- Needs pg_cron, which the self-hosted stack has and the one of "baseveo start" does not.
-- The superuser of the server enables it once, in the project's database:
--   create extension pg_cron; grant usage on schema cron to baseveo_api;
create table events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);

alter table events enable row level security;

-- Every day at 03:00 (UTC). To stop it: select cron.unschedule('delete-old-events');
select cron.schedule(
  'delete-old-events',
  '0 3 * * *',
  $$delete from public.events where created_at < now() - interval '30 days'$$
);
`,
  },
  {
    name: 'Similarity search (pgvector)',
    script: `-- Needs pgvector, which the self-hosted stack has and the one of "baseveo start" does not.
-- The superuser of the server enables it once, in the project's database:
--   create extension vector;

-- Three dimensions for the example: use those of your embedding model.
create table documents (
  id bigint generated always as identity primary key,
  content text not null,
  embedding vector(3) not null
);

alter table documents enable row level security;

create index documents_embedding on documents using hnsw (embedding vector_cosine_ops);

insert into documents (content, embedding)
values ('cat', '[1, 0.9, 0]'), ('dog', '[0.9, 1, 0]'), ('car', '[0, 0.1, 1]');

select content, 1 - (embedding <=> '[1, 1, 0]') as similarity
from documents
order by embedding <=> '[1, 1, 0]'
limit 5;
`,
  },
  {
    name: 'Function for the API',
    script: `-- Called with POST /rest/v1/rpc/add_numbers and {"a": 1, "b": 2}.
create function add_numbers(a integer, b integer) returns integer
language sql
immutable
set search_path = ''
return a + b;

-- Every role may call a new function: leave only the ones that should.
revoke execute on function add_numbers from public;
grant execute on function add_numbers to authenticated;
`,
  },
  {
    name: 'Realtime on a table',
    script: `-- Sends the changes of a table to the clients that its policies let read the rows.
create table messages (
  id bigint generated always as identity primary key,
  body text not null,
  created_at timestamptz not null default now()
);

alter table messages enable row level security;

grant select on messages to authenticated;

create policy "signed-in users read messages" on messages
  for select to authenticated
  using (true);

alter publication baseveo_realtime add table messages;
`,
  },
] as const satisfies readonly Template[];

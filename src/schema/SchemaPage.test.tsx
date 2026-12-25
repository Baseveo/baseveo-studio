import { fireEvent, render, screen, within } from '@testing-library/react';

import type { Table } from '../api/schemas';
import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { column, todosTable } from '../test-support/tables';
import { SchemaPage } from './SchemaPage';

const projects: Table = {
  ...todosTable,
  name: 'projects',
  columns: [column('id', 'bigint', { nullable: false })],
};

const tasks: Table = {
  ...todosTable,
  name: 'tasks',
  columns: [column('id', 'bigint'), column('project_id', 'bigint'), column('owner', 'uuid')],
  foreign_keys: [
    {
      name: 'tasks_project_id_fkey',
      columns: ['project_id'],
      referenced_schema: 'public',
      referenced_table: 'projects',
      referenced_columns: ['id'],
      on_update: 'no action',
      on_delete: 'no action',
    },
    {
      name: 'tasks_owner_fkey',
      columns: ['owner'],
      referenced_schema: 'auth',
      referenced_table: 'users',
      referenced_columns: ['id'],
      on_update: 'no action',
      on_delete: 'no action',
    },
  ],
};

async function showSchema(onOpenTable: (table: string) => void = () => undefined) {
  const fake = fakeFetch({
    'GET /meta/v1/schemas/public/tables': { body: { tables: [projects, tasks] } },
  });
  render(
    <SchemaPage
      client={testClient(fake.fetch)}
      schema="public"
      tableHref={(table) => `/tables/public/${table}`}
      onOpenTable={onOpenTable}
    />,
  );
  await screen.findByRole('heading', { name: 'Schema public' });
}

function tableBox(name: string) {
  return within(screen.getByRole('article', { name: `Table ${name}` }));
}

describe('SchemaPage', () => {
  it('shows each table with its columns and primary key', async () => {
    await showSchema();

    expect(tableBox('projects').getByTitle('Primary key')).toBeDefined();
    expect(tableBox('tasks').getByText('project_id')).toBeDefined();
  });

  it('names the table and key each reference points to, in this schema or another', async () => {
    await showSchema();

    expect(tableBox('tasks').getByText('→ projects.id')).toBeDefined();
    expect(tableBox('tasks').getByText('→ auth.users.id')).toBeDefined();
  });

  it('opens a table in the table editor', async () => {
    const onOpenTable = vi.fn();
    await showSchema(onOpenTable);

    fireEvent.click(tableBox('tasks').getByRole('link', { name: 'tasks' }));

    expect(onOpenTable).toHaveBeenCalledWith('tasks');
  });

  it('says so when the schema has no table', async () => {
    const fake = fakeFetch({ 'GET /meta/v1/schemas/public/tables': { body: { tables: [] } } });
    render(
      <SchemaPage
        client={testClient(fake.fetch)}
        schema="public"
        tableHref={() => '/'}
        onOpenTable={() => undefined}
      />,
    );

    expect(await screen.findByText('There is no table in public.')).toBeDefined();
  });
});

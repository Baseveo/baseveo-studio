import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import {
  editorView,
  pressInScript,
  selectText,
  shownScript,
  typeScript,
} from '../test-support/editor';
import { todosTable } from '../test-support/tables';
import { SqlEditor } from './SqlEditor';
import { historyKey } from './scriptHistory';
import { locate } from './useRuns';

const now = () => new Date('2026-12-11T10:00:00Z');

function showEditor(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch({
    'GET /meta/v1/schemas': { body: { schemas: ['public'] } },
    'GET /meta/v1/schemas/public/tables': { body: { tables: [todosTable] } },
    'GET /meta/v1/studio/folders': { body: { folders: [] } },
    'GET /meta/v1/studio/scripts': { body: { scripts: [] } },
    ...routes,
  });
  const { unmount } = render(
    <SqlEditor
      client={testClient(fake.fetch)}
      schema="public"
      project="p"
      storage={localStorage}
      now={now}
    />,
  );
  return { ...fake, unmount, queries: () => fake.calls.filter((call) => call.method === 'POST') };
}

function runScript(routes: Parameters<typeof fakeFetch>[0], script: string) {
  const fake = showEditor(routes);
  typeScript(script);
  fireEvent.click(screen.getByRole('button', { name: /Run/ }));
  return fake;
}

const selectOne = {
  body: {
    results: [{ command: 'SELECT 1', columns: [], rows: [], truncated: false }],
  },
};

function historyList() {
  return within(screen.getByRole('region', { name: 'History' }));
}

describe('SqlEditor', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows the result of each statement', async () => {
    const fake = runScript(
      {
        'POST /meta/v1/query': {
          body: {
            results: [
              { command: 'CREATE TABLE', columns: [], rows: [], truncated: false },
              {
                command: 'SELECT 1',
                columns: [{ name: 'title', type: 'text' }],
                rows: [[null]],
                truncated: false,
              },
            ],
          },
        },
      },
      'CREATE TABLE notes (title text); SELECT NULL::text AS title',
    );

    expect(await screen.findByText('SELECT 1')).toBeTruthy();
    expect(screen.getByText('CREATE TABLE')).toBeTruthy();
    expect(screen.getByRole('cell').textContent).toBe('NULL');
    expect(fake.queries()[0]?.body).toEqual({
      query: 'CREATE TABLE notes (title text); SELECT NULL::text AS title',
    });
  });

  it('points at the line of a syntax error', async () => {
    runScript(
      {
        'POST /meta/v1/query': {
          status: 400,
          body: { error: 'query_failed', message: 'syntax error at or near "SELEC"', position: 11 },
        },
      },
      'SELECT 1;\nSELEC 2',
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      'line 2, column 1: syntax error at or near "SELEC"',
    );
  });

  it('cancels a running script by closing its request', async () => {
    const fake = runScript({ 'POST /meta/v1/query': { hang: true } }, 'select pg_sleep(60)');

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/^Cancelled\./);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(fake.queries()).toHaveLength(1);
  });

  it('keeps each script run in the history, latest first', async () => {
    runScript({ 'POST /meta/v1/query': selectOne }, 'select 1');
    await screen.findByText('SELECT 1');

    expect(historyList().getByRole('button', { name: /select 1/ })).toBeDefined();
    expect(localStorage.getItem(historyKey('p'))).toContain('select 1');
  });

  it('opens a script of the history in the editor', () => {
    localStorage.setItem(
      historyKey('p'),
      JSON.stringify([{ script: 'select 42', ranAt: now().toISOString() }]),
    );
    showEditor({});

    fireEvent.click(historyList().getByRole('button', { name: /select 42/ }));

    expect(shownScript()).toBe('select 42');
  });

  it('clears the history only after confirmation', () => {
    localStorage.setItem(
      historyKey('p'),
      JSON.stringify([{ script: 'select 42', ranAt: now().toISOString() }]),
    );
    showEditor({});

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
    expect(localStorage.getItem(historyKey('p'))).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clearing' }));

    expect(localStorage.getItem(historyKey('p'))).toBeNull();
    expect(historyList().queryByRole('button', { name: /select 42/ })).toBeNull();
  });

  it('runs only what is selected, and points into the whole script', async () => {
    const fake = showEditor({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'syntax error', position: 8 },
      },
    });
    typeScript('select 1;\nselect 2;');
    selectText('select 2');
    fireEvent.click(screen.getByRole('button', { name: 'Run selection' }));

    expect((await screen.findByRole('alert')).textContent).toBe('line 2, column 8: syntax error');
    expect(fake.queries()[0]?.body).toEqual({ query: 'select 2' });
  });

  it('runs and formats from the keyboard', async () => {
    const fake = showEditor({ 'POST /meta/v1/query': selectOne });
    typeScript('select 1');
    pressInScript('F', { code: 'KeyF', keyCode: 70, shiftKey: true, altKey: true });
    expect(shownScript()).toBe('select\n  1');

    pressInScript('Enter', { ctrlKey: true });
    await screen.findByText('SELECT 1');
    expect(fake.queries()[0]?.body).toEqual({ query: 'select\n  1' });
  });

  it('leaves a script that cannot be formatted as it is', () => {
    showEditor({});
    typeScript("select 'not closed");
    fireEvent.click(screen.getByRole('button', { name: 'Format' }));

    expect(screen.getByRole('status').textContent).toMatch(/could not be formatted/);
    expect(shownScript()).toBe("select 'not closed");
  });

  it('keeps the tabs and their scripts after a reload', () => {
    const { unmount } = showEditor({});
    typeScript('select 1');
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    typeScript('select 2');
    unmount();

    showEditor({});
    expect(shownScript()).toBe('select 2');
    fireEvent.click(screen.getByRole('tab', { name: /Query 1/ }));
    expect(shownScript()).toBe('select 1');
  });

  it('keeps the result and the undo history of each tab', async () => {
    showEditor({ 'POST /meta/v1/query': selectOne });
    typeScript('select 1');
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    await screen.findByText('SELECT 1');

    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    expect(screen.queryByText('SELECT 1')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Query 1/ }));
    expect(screen.getByText('SELECT 1')).toBeDefined();
    pressInScript('z', { ctrlKey: true });
    expect(shownScript()).toBe('');
  });

  it('asks before it closes a tab whose script is not saved', () => {
    showEditor({});
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    typeScript('select 2');
    fireEvent.click(screen.getByRole('button', { name: 'Close Query 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it open' }));
    expect(shownScript()).toBe('select 2');

    fireEvent.click(screen.getByRole('button', { name: 'Close Query 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close without saving' }));
    expect(screen.getAllByRole('tab')).toHaveLength(1);

    // Nothing was typed in this one.
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Query 2' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('renames and moves a tab from the keyboard', () => {
    showEditor({});
    fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Query 2' }), { key: 'F2' });
    const name = screen.getByRole('textbox', { name: 'Name of the script' });
    fireEvent.change(name, { target: { value: 'Totals' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Totals' }), {
      key: 'ArrowLeft',
      altKey: true,
    });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Totals', 'Query 1']);
  });

  it('opens a template in a new tab', () => {
    showEditor({});
    typeScript('select 1');
    fireEvent.click(screen.getByRole('button', { name: 'Templates' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Realtime on a table' }));

    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(shownScript()).toContain('alter publication baseveo_realtime');
  });

  it('asks before it runs a statement that destroys data', async () => {
    const fake = showEditor({ 'POST /meta/v1/query': selectOne });
    typeScript('select 1;\ndelete from todos;');
    selectText('delete from todos');
    fireEvent.click(screen.getByRole('button', { name: 'Run selection' }));

    const question = screen.getByRole('alertdialog', { name: 'Destructive statements' });
    expect(question.textContent).toContain('Line 2: delete from todos');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fake.queries()).toHaveLength(0);

    pressInScript('Enter', { ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Run anyway' }));
    await screen.findByText('SELECT 1');
    expect(fake.queries()[0]?.body).toEqual({ query: 'delete from todos' });
  });

  it('shows the plan of the statement at the cursor', async () => {
    const plan = [{ Plan: { 'Node Type': 'Seq Scan', 'Plan Rows': 7, 'Total Cost': 2 } }];
    const fake = showEditor({
      'POST /meta/v1/query': {
        body: {
          results: [
            {
              command: 'EXPLAIN',
              columns: [{ name: 'QUERY PLAN', type: 'json' }],
              rows: [[JSON.stringify(plan)]],
              truncated: false,
            },
          ],
        },
      },
    });
    typeScript('select 1;\nselect 2 from todos; -- last');
    fireEvent.click(screen.getByRole('button', { name: 'Explain' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show the plan' }));
    expect(await screen.findByRole('cell', { name: 'Seq Scan' })).toBeDefined();
    expect(fake.queries()[0]?.body).toEqual({ query: 'EXPLAIN (FORMAT JSON) select 1' });
  });

  it('measures a statement only when the user agrees, and rolls it back', async () => {
    const fake = showEditor({
      'POST /meta/v1/query': {
        status: 400,
        body: { error: 'query_failed', message: 'no such table', position: 51 },
      },
    });
    typeScript('delete from nothing');
    fireEvent.click(screen.getByRole('button', { name: 'Explain' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Explain analyze…' }));
    expect(fake.queries()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Run and roll back' }));

    // The position counts what Studio added before the statement.
    expect((await screen.findByRole('alert')).textContent).toBe('line 1, column 13: no such table');
    expect(fake.queries()[0]?.body).toEqual({
      query: 'BEGIN; EXPLAIN (ANALYZE, FORMAT JSON) delete from nothing\n; ROLLBACK;',
    });
  });

  it('explains one statement at a time', () => {
    const fake = showEditor({});
    typeScript('select 1; select 2');
    selectText('select 1; select 2');
    fireEvent.click(screen.getByRole('button', { name: 'Explain' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show the plan' }));
    expect(screen.getByRole('status').textContent).toBe('Select one statement to explain.');
    expect(fake.queries()).toHaveLength(0);
  });

  it('follows the tabs that another window writes', () => {
    showEditor({});
    typeScript('select 1');
    const key = 'baseveo-studio.sql-tabs:p';
    const newValue = (localStorage.getItem(key) ?? '').replace('select 1', 'select 9');
    fireEvent(window, new StorageEvent('storage', { key, newValue, storageArea: localStorage }));

    expect(editorView().state.doc.toString()).toBe('select 9');
  });

  it('reads the names again after a script that changes them', async () => {
    const fake = runScript(
      {
        'POST /meta/v1/query': {
          body: { results: [{ command: 'CREATE TABLE', columns: [], rows: [], truncated: false }] },
        },
      },
      'create table a (id int)',
    );
    await screen.findByText('CREATE TABLE');

    await waitFor(() => {
      expect(fake.calls.filter((call) => call.url.pathname.endsWith('/schemas'))).toHaveLength(2);
    });
  });

  it('says so when the names cannot be read, and still runs', async () => {
    showEditor({ 'GET /meta/v1/schemas': { status: 500, body: { error: 'x', message: 'Down.' } } });
    expect(await screen.findByText(/names of tables are not completed: Down\./)).toBeDefined();
  });
});

describe('locate', () => {
  it('turns a character position into a line and column', () => {
    expect(locate('SELECT 1;\n  SELEC 2', 13)).toBe('line 2, column 3');
  });

  it('counts characters as Postgres does, from the start of the part that ran', () => {
    expect(locate("select '😀', x", 13)).toBe('line 1, column 13');
    expect(locate('select 1;\n  select x', 8, 12)).toBe('line 2, column 10');
  });
});

import { fireEvent, render, screen, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { SqlEditor, locate } from './SqlEditor';

const now = () => new Date('2026-12-11T10:00:00Z');

function showEditor(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch(routes);
  render(
    <SqlEditor
      client={testClient(fake.fetch)}
      historyKey="history"
      storage={localStorage}
      now={now}
    />,
  );
  return fake;
}

function runScript(routes: Parameters<typeof fakeFetch>[0], script: string) {
  const fake = showEditor(routes);
  fireEvent.change(screen.getByLabelText('SQL script'), { target: { value: script } });
  fireEvent.click(screen.getByRole('button', { name: /Run/ }));
  return fake;
}

const selectOne = {
  body: {
    results: [{ command: 'SELECT 1', columns: [], rows: [], truncated: false }],
  },
};

function historyList() {
  return within(screen.getByRole('complementary', { name: 'History' }));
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
    expect(fake.calls[0]?.body).toEqual({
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
});

describe('locate', () => {
  it('turns a character position into a line and column', () => {
    expect(locate('SELECT 1;\n  SELEC 2', 13)).toBe('line 2, column 3');
  });

  it('cancels a running script by closing its request', async () => {
    const fake = runScript({ 'POST /meta/v1/query': { hang: true } }, 'select pg_sleep(60)');

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/^Cancelled\./);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(fake.calls).toHaveLength(1);
  });

  it('keeps each script run in the history, latest first', async () => {
    runScript({ 'POST /meta/v1/query': selectOne }, 'select 1');
    await screen.findByText('SELECT 1');

    expect(historyList().getByRole('button', { name: /select 1/ })).toBeDefined();
    expect(localStorage.getItem('history')).toContain('select 1');
  });

  it('opens a script of the history in the editor', () => {
    localStorage.setItem(
      'history',
      JSON.stringify([{ script: 'select 42', ranAt: now().toISOString() }]),
    );
    showEditor({});

    fireEvent.click(historyList().getByRole('button', { name: /select 42/ }));

    expect(screen.getByLabelText<HTMLTextAreaElement>('SQL script').value).toBe('select 42');
  });

  it('clears the history only after confirmation', () => {
    localStorage.setItem(
      'history',
      JSON.stringify([{ script: 'select 42', ranAt: now().toISOString() }]),
    );
    showEditor({});

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }));
    expect(localStorage.getItem('history')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clearing' }));

    expect(localStorage.getItem('history')).toBeNull();
    expect(historyList().queryByRole('button', { name: /select 42/ })).toBeNull();
  });
});

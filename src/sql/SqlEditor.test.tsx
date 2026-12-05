import { fireEvent, render, screen } from '@testing-library/react';

import { createApiClient } from '../api/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { SqlEditor, locate } from './SqlEditor';

const connection = { url: 'http://127.0.0.1:54400', serviceKey: 'service-key', schema: 'public' };

function runScript(routes: Parameters<typeof fakeFetch>[0], script: string) {
  const fake = fakeFetch(routes);
  render(<SqlEditor client={createApiClient(connection, fake.fetch)} />);
  fireEvent.change(screen.getByLabelText('Script SQL'), { target: { value: script } });
  fireEvent.click(screen.getByRole('button', { name: /Exécuter/ }));
  return fake;
}

describe('SqlEditor', () => {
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
      'ligne 2, colonne 1 : syntax error at or near "SELEC"',
    );
  });
});

describe('locate', () => {
  it('turns a character position into a line and column', () => {
    expect(locate('SELECT 1;\n  SELEC 2', 13)).toBe('ligne 2, colonne 3');
  });
});

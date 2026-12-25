import { fireEvent, render, screen } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { todosTable } from '../test-support/tables';
import { ExportPanel } from './ExportPanel';
import { defaultRowQuery } from './rowQuery';

const milk = { id: 1, title: 'milk', done: null };

function show(answers: FakeResponse | FakeResponse[], selectedRows = [milk]) {
  const fake = fakeFetch({ 'GET /rest/v1/todos': answers });
  const saveFile = vi.fn<(contents: Blob, name: string) => void>();
  render(
    <ExportPanel
      client={testClient(fake.fetch)}
      schema="public"
      table={todosTable}
      query={defaultRowQuery}
      selectedRows={selectedRows}
      unsaved={false}
      onClose={() => undefined}
      saveFile={saveFile}
    />,
  );
  return { fake, saveFile };
}

const download = () => fireEvent.click(screen.getByRole('button', { name: 'Download' }));

describe('ExportPanel', () => {
  it('makes a file of the selected rows without asking for them again', async () => {
    const { fake, saveFile } = show({ body: [] });

    fireEvent.click(screen.getByLabelText(/^SQL/));
    download();

    expect(await screen.findByText('1 row exported.')).toBeTruthy();
    expect(fake.calls).toHaveLength(0);
    const [contents, name] = saveFile.mock.calls[0] ?? [];
    expect(name).toBe('todos.sql');
    expect(await contents?.text()).toContain("VALUES ('1', 'milk', NULL);");
  });

  it('makes a file of every row', async () => {
    const { saveFile } = show(
      [
        { body: [milk], headers: { 'Content-Range': '0-0/2' } },
        { body: [{ id: 2, title: '', done: true }] },
      ],
      [],
    );

    download();

    expect(await screen.findByText('2 rows exported.')).toBeTruthy();
    const [contents, name] = saveFile.mock.calls[0] ?? [];
    expect(name).toBe('todos.csv');
    expect(await contents?.text()).toBe('id,title,done\r\n1,milk,\r\n2,"",true\r\n');
  });

  it('says what to use for a table that is too large', async () => {
    const { saveFile } = show({ body: [milk], headers: { 'Content-Range': '0-0/250000' } }, []);

    download();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('250,000 rows');
    expect(alert.textContent).toContain('pg_dump');
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('stops the requests and makes no file when cancelled', async () => {
    const { saveFile } = show({ hang: true }, []);

    download();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByText('Export cancelled: no file was made.')).toBeTruthy();
    expect(saveFile).not.toHaveBeenCalled();
  });
});

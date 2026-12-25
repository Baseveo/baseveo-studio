import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { pressInScript, shownScript, typeScript } from '../test-support/editor';
import { fakeFetch, type FakeResponse } from '../test-support/fakeFetch';
import { SqlEditor } from './SqlEditor';

const reports = { id: 'f1', name: 'Reports', parent_id: null };
const monthly = { id: 'f2', name: 'Monthly', parent_id: 'f1' };
const totals = { id: 's1', name: 'Totals', folder_id: 'f1', favorite: false };
const scripts = '/meta/v1/studio/scripts';
const folders = '/meta/v1/studio/folders';

function showEditor(routes: Record<string, FakeResponse | FakeResponse[]> = {}) {
  const fake = fakeFetch({
    'GET /meta/v1/schemas': { body: { schemas: [] } },
    'GET /meta/v1/schemas/public/tables': { body: { tables: [] } },
    [`GET ${folders}`]: { body: { folders: [reports, monthly] } },
    [`GET ${scripts}`]: { body: { scripts: [totals] } },
    [`GET ${scripts}/s1`]: { body: { ...totals, content: 'select 1' } },
    ...routes,
  });
  render(
    <SqlEditor
      client={testClient(fake.fetch)}
      schema="public"
      project="p"
      storage={localStorage}
    />,
  );
  return {
    changes: () =>
      fake.calls
        .filter((call) => call.method !== 'GET')
        .map(({ method, url, body }) => [`${method} ${url.pathname}`, body]),
  };
}

const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const choose = async (menu: string, item: string) => {
  fireEvent.click(await screen.findByRole('button', { name: menu }));
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};
async function openTotals() {
  fireEvent.click(await screen.findByRole('button', { name: 'Totals' }));
  await screen.findByRole('tab', { name: /^Totals/ });
}
const savedPanel = () => within(screen.getByRole('region', { name: 'Saved scripts' }));

describe('saved scripts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves a new script under a name and in a folder', async () => {
    const created = { id: 's2', name: 'Late', folder_id: 'f2', favorite: false, content: '' };
    const fake = showEditor({ [`POST ${scripts}`]: { status: 201, body: created } });
    await screen.findByRole('button', { name: 'Totals' });
    typeScript('select 2');
    pressInScript('s', { ctrlKey: true });

    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Late' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Folder' }), { target: { value: 'f2' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));

    await screen.findByText('Saved.');
    expect(fake.changes()).toEqual([
      [`POST ${scripts}`, { name: 'Late', folder_id: 'f2', content: 'select 2' }],
    ]);
    expect(screen.getByRole('tab').textContent).toContain('Late');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  });

  it('says beside the form why a script was not saved, and keeps it', async () => {
    showEditor({
      [`POST ${scripts}`]: {
        status: 422,
        body: { error: 'limit_reached', message: 'a project holds at most 1000 scripts' },
      },
    });
    typeScript('select 2');
    click('Save');
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
    expect((await dialog.findByRole('alert')).textContent).toBe(
      'A project holds at most 1000 scripts.',
    );
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(shownScript()).toBe('select 2');
  });

  it('opens a saved script once, and saves its edits', async () => {
    const fake = showEditor({ [`PATCH ${scripts}/s1`]: { body: totals } });
    await openTotals();
    expect(shownScript()).toBe('select 1');
    fireEvent.click(savedPanel().getByRole('button', { name: 'Totals' }));
    expect(screen.getAllByRole('tab')).toHaveLength(1);

    typeScript('select 11');
    click('Save');
    await screen.findByText('Saved.');
    expect(fake.changes()).toEqual([[`PATCH ${scripts}/s1`, { content: 'select 11' }]]);
  });

  it('does not replace a text that someone else saved without asking', async () => {
    const fake = showEditor({
      [`GET ${scripts}/s1`]: [
        { body: { ...totals, content: 'select 1' } },
        { body: { ...totals, content: 'select theirs' } },
      ],
      [`PATCH ${scripts}/s1`]: { body: totals },
    });
    await openTotals();
    typeScript('select mine');
    click('Save');

    await screen.findByRole('alertdialog', { name: 'The script changed elsewhere' });
    expect(fake.changes()).toEqual([]);
    click('Replace it');
    await screen.findByText('Saved.');
    expect(fake.changes()).toEqual([[`PATCH ${scripts}/s1`, { content: 'select mine' }]]);
  });

  it('keeps the text of a script that was deleted elsewhere', async () => {
    showEditor({
      [`GET ${scripts}/s1`]: [
        { body: { ...totals, content: 'select 1' } },
        { status: 404, body: { error: 'not_found', reason: 'unknown_script', message: 'gone' } },
      ],
    });
    await openTotals();
    typeScript('select mine');
    click('Save');
    expect(await screen.findByRole('dialog', { name: 'Save the script' })).toBeDefined();
    expect(shownScript()).toBe('select mine');
  });

  it('offers to save before it closes an edited tab', async () => {
    const fake = showEditor({ [`PATCH ${scripts}/s1`]: { body: totals } });
    await openTotals();
    typeScript('select 3');
    click('Close Totals');
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('tab').textContent).toContain('Query 1');
    });
    expect(fake.changes()).toHaveLength(1);
  });

  it('renames, moves, stars and deletes a script', async () => {
    const fake = showEditor({
      [`PATCH ${scripts}/s1`]: { body: totals },
      [`DELETE ${scripts}/s1`]: { status: 204 },
    });
    await openTotals();
    const menu = 'Actions of Totals';

    await choose(menu, 'Rename…');
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Sums' } });
    click('Rename');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await choose(menu, 'Move to…');
    fireEvent.change(screen.getByRole('combobox', { name: 'Folder' }), { target: { value: '' } });
    click('Move');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await choose(menu, 'Add to favorites');
    await choose(menu, 'Delete…');
    expect(fake.changes()).toHaveLength(3);
    click('Delete');
    await waitFor(() => {
      expect(fake.changes()).toEqual([
        [`PATCH ${scripts}/s1`, { name: 'Sums' }],
        [`PATCH ${scripts}/s1`, { folder_id: null }],
        [`PATCH ${scripts}/s1`, { favorite: true }],
        [`DELETE ${scripts}/s1`, undefined],
      ]);
    });
    // Its text stays in the tab, as a script to save.
    expect(shownScript()).toBe('select 1');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false);
    });
  });

  it('moves by dragging, but no folder into itself', async () => {
    const fake = showEditor({ [`PATCH ${scripts}/s1`]: { body: totals } });
    const row = async (name: string) =>
      (await screen.findByRole('button', { name })).closest('li') as HTMLElement;

    fireEvent.dragStart(await row('Reports'));
    fireEvent.drop(await row('Monthly'));
    fireEvent.dragStart(await row('Totals'));
    fireEvent.drop(await row('Monthly'));
    await waitFor(() => {
      expect(fake.changes()).toEqual([[`PATCH ${scripts}/s1`, { folder_id: 'f2' }]]);
    });
  });

  it('shows favorites apart, and says why a folder stays', async () => {
    showEditor({
      [`GET ${scripts}`]: { body: { scripts: [{ ...totals, favorite: true }] } },
      [`DELETE ${folders}/f1`]: {
        status: 409,
        body: { error: 'conflict', reason: 'folder_not_empty', message: 'the folder is not empty' },
      },
    });
    const favorites = within(await screen.findByRole('region', { name: 'Favorites' }));
    expect(favorites.getByRole('button', { name: 'Totals' })).toBeDefined();

    await choose('Actions of folder Reports', 'Delete…');
    click('Delete');
    expect((await savedPanel().findByRole('alert')).textContent).toBe('The folder is not empty.');
  });

  it('works without a service that saves scripts', async () => {
    showEditor({ [`GET ${folders}`]: { status: 404, body: { error: 'not_found', message: 'x' } } });
    expect((await screen.findByRole('alert')).textContent).toMatch(/upgrade it/);
    typeScript('select 5');
    expect(shownScript()).toBe('select 5');
  });
});

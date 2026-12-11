import { fireEvent, render, screen } from '@testing-library/react';

import { todosTable } from '../test-support/tables';
import { PolicyEditor } from './PolicyEditor';

function showEditor(copyText: (text: string) => Promise<void>) {
  render(
    <PolicyEditor
      schema="public"
      table={todosTable}
      original={null}
      onSave={() => Promise.resolve(null)}
      onCancel={() => undefined}
      copyText={copyText}
    />,
  );
}

describe('PolicyEditor', () => {
  it('copies the SQL it shows and says to keep it in a migration', async () => {
    const copyText = vi.fn(() => Promise.resolve());
    showEditor(copyText);

    fireEvent.click(screen.getByRole('button', { name: 'Copy SQL' }));

    expect((await screen.findByRole('status')).textContent).toContain('baseveo migration new');
    expect(copyText).toHaveBeenCalledWith(expect.stringContaining('create policy'));
  });

  it('says when the clipboard cannot be used', async () => {
    showEditor(() => Promise.reject(new Error('denied')));

    fireEvent.click(screen.getByRole('button', { name: 'Copy SQL' }));

    expect((await screen.findByRole('status')).textContent).toContain('not available');
  });

  it('asks only for the clause the command uses', () => {
    showEditor(() => Promise.resolve());

    fireEvent.change(screen.getByLabelText('Command'), { target: { value: 'INSERT' } });

    expect(screen.queryByLabelText('Rows it applies to (USING)')).toBeNull();
    expect(screen.getByLabelText('Rows it accepts (WITH CHECK)')).toBeDefined();
  });
});

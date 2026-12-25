import { fireEvent, render, screen } from '@testing-library/react';

import { ResultView } from './ResultView';

const perDay = {
  command: 'SELECT 2',
  columns: [
    { name: 'd', type: 'timestamptz' },
    { name: 'count', type: 'int8' },
  ],
  rows: [
    ['2026-12-24 00:00:00+00', '3'],
    ['2026-12-25 00:00:00+00', '5'],
  ],
  truncated: false,
};

function choose(menu: string, item: string) {
  fireEvent.click(screen.getByRole('button', { name: menu }));
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
}

describe('ResultView', () => {
  it('copies the result, and says when the browser refuses', async () => {
    const copyText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
    render(<ResultView result={perDay} copyText={copyText} />);

    choose('Copy as', 'CSV');
    expect((await screen.findByRole('status')).textContent).toBe('Copied.');
    expect(copyText).toHaveBeenCalledWith(expect.stringMatching(/^d,count\r\n/));

    choose('Copy as', 'Markdown');
    expect(await screen.findByText(/clipboard is not available/)).toBeDefined();
  });

  it('downloads a file', async () => {
    const saveFile = vi.fn<(contents: Blob, name: string) => void>();
    render(<ResultView result={perDay} saveFile={saveFile} />);
    choose('Download', 'JSON');

    const [contents, name] = saveFile.mock.calls[0] ?? [];
    expect(name).toBe('result.json');
    expect(JSON.parse((await contents?.text()) ?? '')).toHaveLength(2);
  });

  it('draws a bar for each day, with a label that says its value', () => {
    render(<ResultView result={perDay} />);
    fireEvent.click(screen.getByRole('button', { name: 'Chart' }));

    expect(screen.getByRole('group', { name: 'count by d' })).toBeDefined();
    expect(screen.getAllByRole('img').map((bar) => bar.getAttribute('aria-label'))).toEqual([
      '2026-12-24: 3',
      '2026-12-25: 5',
    ]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'line' } });
    expect(document.querySelector('.chart-line')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chart' }));
    expect(screen.getByRole('table')).toBeDefined();
  });

  it('says what a chart leaves out', () => {
    const { rerender } = render(
      <ResultView result={{ ...perDay, rows: [...perDay.rows, ['2026-12-26', null]] }} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Chart' }));
    expect(screen.getByText('1 row has no number in count and is left out.')).toBeDefined();

    rerender(<ResultView result={{ ...perDay, columns: [], rows: [] }} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

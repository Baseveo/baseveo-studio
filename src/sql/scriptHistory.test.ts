import { addToHistory, historyLimit, readHistory, writeHistory } from './scriptHistory';

const ranAt = new Date('2026-12-11T10:00:00Z');

describe('script history', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('puts the latest script first and keeps one run of each script', () => {
    const history = addToHistory(
      addToHistory(addToHistory([], 'select 1', ranAt), 'select 2', ranAt),
      'select 1',
      ranAt,
    );

    expect(history.map((entry) => entry.script)).toEqual(['select 1', 'select 2']);
  });

  it('forgets the oldest scripts past the limit', () => {
    const full = Array.from({ length: historyLimit }, (_, index) => ({
      script: `select ${String(index)}`,
      ranAt: ranAt.toISOString(),
    }));

    const history = addToHistory(full, 'select new', ranAt);

    expect(history).toHaveLength(historyLimit);
    expect(history.at(-1)?.script).toBe(`select ${String(historyLimit - 2)}`);
  });

  it('reads back what it stored', () => {
    writeHistory(localStorage, 'key', addToHistory([], 'select 1', ranAt));

    expect(readHistory(localStorage, 'key')).toEqual([
      { script: 'select 1', ranAt: '2026-12-11T10:00:00.000Z' },
    ]);
  });

  it('starts over from something it cannot read', () => {
    localStorage.setItem('key', '{not json');

    expect(readHistory(localStorage, 'key')).toEqual([]);
  });
});

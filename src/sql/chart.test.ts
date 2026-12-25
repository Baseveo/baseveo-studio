import { barPath, chartPoints, layoutChart, numericColumns, ticks } from './chart';

const points = (...values: number[]) =>
  values.map((value) => ({ label: String(value), value, text: String(value) }));

describe('chart', () => {
  it('draws numeric columns only', () => {
    const types = ['text', 'int8', 'numeric', 'timestamptz', 'float8', '_int4'];
    expect(numericColumns(types.map((type) => ({ name: 'c', type })))).toEqual([1, 2, 4]);
  });

  it('shortens days, and leaves out what is no number', () => {
    const rows = [
      ['2026-12-24 00:00:00+00', '3'],
      ['2026-12-25 00:00:00+00', null],
      ['2026-12-26 00:00:00+00', 'NaN'],
      ['2026-12-27 00:00:00+00', '9007199254740993'],
    ];
    const drawn = chartPoints(rows, 0, 1);
    expect(drawn.skipped).toBe(2);
    expect(drawn.points.map(({ label, text }) => [label, text])).toEqual([
      ['2026-12-24', '3'],
      ['2026-12-27', '9007199254740993'],
    ]);
    expect(chartPoints([...rows, ['2026-12-28 10:00:00+00', '1']], 0, 1).points[0]?.label).toBe(
      '2026-12-24 00:00:00+00',
    );
  });

  it('puts round values on the axis', () => {
    expect(ticks(0, 97)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(ticks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
    expect(ticks(-3, 4)).toEqual([-4, -2, 0, 2, 4]);
    expect(ticks(5, 5)).toEqual([5]);
  });

  it('starts bars at zero, on both sides of it', () => {
    const { marks, baseline, ticks: axis } = layoutChart(points(10, -10), 'bar');
    expect(baseline).toBe(axis.find((tick) => tick.value === 0)?.y);
    expect(marks[0]?.y).toBeLessThan(baseline);
    expect(marks[1]?.y).toBeGreaterThan(baseline);
    expect(layoutChart(points(100, 110), 'line').ticks[0]?.value).toBe(100);
  });

  it('stays readable with one point, equal points and many points', () => {
    for (const some of [points(0), points(7, 7), points(...Array<number>(1000).fill(3))]) {
      for (const kind of ['bar', 'line'] as const) {
        const { marks, labelled, step } = layoutChart(some, kind);
        expect(marks.every((mark) => Number.isFinite(mark.x) && Number.isFinite(mark.y))).toBe(
          true,
        );
        expect(labelled.length * 84).toBeLessThanOrEqual(step * some.length + 84);
      }
    }
  });

  it('draws a bar down as it does up', () => {
    expect(barPath(10, 0, 8, 100)).toBe('M6,100V4q0,-4 4,-4h0q4,0 4,4V100Z');
    expect(barPath(10, 200, 8, 100)).toBe('M6,100V196q0,4 4,4h0q4,0 4,-4V100Z');
  });
});

/**
 * The geometry of the charts of the SQL editor: what is drawn, and where.
 * @module
 */
import type { QueryResult } from '../api/schemas';

/** The kinds of chart. */
export const chartKinds = ['bar', 'line'] as const;

/** A kind of chart. */
export type ChartKind = (typeof chartKinds)[number];

/** A value to draw. */
export interface Point {
  readonly label: string;
  readonly value: number;
  /** The value as Postgres printed it, with every digit. */
  readonly text: string;
}

const numericTypes = new Set(['int2', 'int4', 'int8', 'float4', 'float8', 'numeric']);

/** The places of the columns that can be drawn. */
export function numericColumns(columns: QueryResult['columns']): number[] {
  return columns.flatMap((column, index) => (numericTypes.has(column.type) ? [index] : []));
}

/** The points of the columns x and y, and how many rows have no number to draw. */
export function chartPoints(
  rows: QueryResult['rows'],
  x: number,
  y: number,
): { readonly points: Point[]; readonly skipped: number } {
  const labels = rows.map((row) => row[x] ?? 'NULL');
  // Days come as times at midnight: the time says nothing when every label has the same.
  const midnight = /[ T]00:00:00(?:[+-]\d\d(?::?\d\d)?)?$/;
  const days = labels.every((label) => label === 'NULL' || midnight.test(label));
  const points = rows.flatMap((row, index) => {
    const text = row[y] ?? '';
    const value = text === '' ? NaN : Number(text);
    const label = labels[index] ?? '';
    return Number.isFinite(value)
      ? [{ label: days ? label.replace(midnight, '') : label, value, text }]
      : [];
  });
  return { points, skipped: rows.length - points.length };
}

/** Round values that span from low to high, about count of them. */
export function ticks(low: number, high: number, count = 5): number[] {
  if (low === high) {
    return [low];
  }
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power;
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  // Multiplied, not added up, and rounded: 0.1 + 0.2 would not be 0.3.
  return Array.from({ length: last - first + 1 }, (_tick, index) =>
    Number(((first + index) * step).toPrecision(12)),
  );
}

/** Where a point is drawn. */
export interface Mark extends Point {
  /** The middle of its place on the horizontal axis. */
  readonly x: number;
  readonly y: number;
}

/** A chart in the pixels of its SVG. */
export interface ChartLayout {
  readonly width: number;
  readonly height: number;
  /** The left and right ends of the drawing. */
  readonly left: number;
  readonly right: number;
  /** The width of the place of one point. */
  readonly step: number;
  readonly marks: readonly Mark[];
  /** Where the bars start: 0, or the end of the axis nearest to it. */
  readonly baseline: number;
  readonly ticks: readonly { readonly value: number; readonly y: number }[];
  /** The points whose label is written, so that the labels do not touch. */
  readonly labelled: readonly Mark[];
}

const height = 280;
const top = 12;
const bottom = height - 28;
const left = 64;
/** The room of a label under the axis. */
const labelWidth = 84;

/** Places the points; bars start at 0 and widen the chart when there are many. */
export function layoutChart(points: readonly Point[], kind: ChartKind): ChartLayout {
  const values = points.map((point) => point.value);
  const zero = kind === 'bar' ? [0] : [];
  const scale = ticks(Math.min(...values, ...zero), Math.max(...values, ...zero));
  const low = scale[0] ?? 0;
  const high = scale.at(-1) ?? 0;
  const place = (value: number) =>
    high === low ? (top + bottom) / 2 : bottom - ((value - low) / (high - low)) * (bottom - top);

  const plotWidth = kind === 'bar' ? Math.max(720, points.length * 8) : 720;
  const step = plotWidth / points.length;
  const marks = points.map((point, index) => ({
    ...point,
    x: left + (index + 0.5) * step,
    y: place(point.value),
  }));
  const every = Math.ceil(labelWidth / step);
  return {
    width: left + plotWidth + 16,
    height,
    left,
    right: left + plotWidth,
    step,
    marks,
    baseline: place(Math.min(Math.max(0, low), high)),
    ticks: scale.map((value) => ({ value, y: place(value) })),
    labelled: marks.filter((_mark, index) => index % every === 0),
  };
}

/** A bar from baseline to y, with round corners at the end of its value. */
export function barPath(x: number, y: number, width: number, baseline: number): string {
  const size = Math.abs(baseline - y);
  const radius = Math.min(4, width / 2, size);
  const inward = y <= baseline ? radius : -radius;
  return [
    `M${String(x - width / 2)},${String(baseline)}`,
    `V${String(y + inward)}`,
    `q0,${String(-inward)} ${String(radius)},${String(-inward)}`,
    `h${String(width - 2 * radius)}`,
    `q${String(radius)},0 ${String(radius)},${String(inward)}`,
    `V${String(baseline)}Z`,
  ].join('');
}

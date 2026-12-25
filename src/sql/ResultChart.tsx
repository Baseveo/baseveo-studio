import { useState } from 'react';

import type { QueryResult } from '../api/schemas';
import {
  barPath,
  chartKinds,
  chartPoints,
  layoutChart,
  numericColumns,
  type ChartKind,
  type ChartLayout,
} from './chart';

const kindLabels = { bar: 'Bars', line: 'Line' } as const satisfies Record<ChartKind, string>;

/** A result drawn as bars or as a line, one point per row, in the order of the rows. */
export function ResultChart({ result }: { readonly result: QueryResult }) {
  const [kind, setKind] = useState<ChartKind>('bar');
  const [chosenX, setX] = useState(0);
  const [chosenY, setY] = useState<number | null>(null);
  const numeric = numericColumns(result.columns);
  // The script may have run again with other columns.
  const x = chosenX < result.columns.length ? chosenX : 0;
  const y =
    chosenY !== null && numeric.includes(chosenY)
      ? chosenY
      : (numeric.find((index) => index !== x) ?? numeric[0]);
  if (y === undefined) {
    return <p role="status">There is no numeric column to draw.</p>;
  }
  const { points, skipped } = chartPoints(result.rows, x, y);
  const name = (index: number) => result.columns[index]?.name ?? '';

  return (
    <div className="chart">
      <div className="actions">
        <label>
          Type
          <select
            value={kind}
            onChange={(event) => {
              setKind(chartKinds.find((known) => known === event.target.value) ?? 'bar');
            }}
          >
            {chartKinds.map((known) => (
              <option key={known} value={known}>
                {kindLabels[known]}
              </option>
            ))}
          </select>
        </label>
        <ColumnChoice
          label="X"
          value={x}
          columns={result.columns.map((_column, index) => index)}
          name={name}
          onChange={setX}
        />
        <ColumnChoice label="Y" value={y} columns={numeric} name={name} onChange={setY} />
      </div>
      {points.length === 0 ? (
        <p role="status">There is no value to draw in {name(y)}.</p>
      ) : (
        <Drawing
          kind={kind}
          layout={layoutChart(points, kind)}
          title={`${name(y)} by ${name(x)}`}
        />
      )}
      {skipped > 0 && points.length > 0 && (
        <p className="muted">
          {skipped === 1 ? '1 row has' : `${String(skipped)} rows have`} no number in {name(y)} and
          {skipped === 1 ? ' is' : ' are'} left out.
        </p>
      )}
    </div>
  );
}

function ColumnChoice(props: {
  readonly label: string;
  readonly value: number;
  readonly columns: readonly number[];
  readonly name: (index: number) => string;
  readonly onChange: (index: number) => void;
}) {
  return (
    <label>
      {props.label}
      <select
        value={props.value}
        onChange={(event) => {
          props.onChange(Number(event.target.value));
        }}
      >
        {props.columns.map((index) => (
          <option key={index} value={index}>
            {props.name(index)}
          </option>
        ))}
      </select>
    </label>
  );
}

const tickFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 3 });

function shorten(label: string): string {
  return label.length > 12 ? `${label.slice(0, 11)}…` : label;
}

function Drawing({
  kind,
  layout,
  title,
}: {
  readonly kind: ChartKind;
  readonly layout: ChartLayout;
  readonly title: string;
}) {
  const [pointed, setPointed] = useState<number | null>(null);
  const { width, height, left, right, step, marks, baseline } = layout;
  const shown = pointed === null ? undefined : marks[pointed];
  const tip = shown === undefined ? '' : `${shown.label}: ${shown.text}`;
  // The font has one width: the box follows the text.
  const tipWidth = tip.length * 7.3 + 16;
  const tipLeft =
    shown === undefined ? 0 : Math.max(4, Math.min(shown.x - tipWidth / 2, width - tipWidth - 4));
  const bars = Math.max(1, Math.min(step - 2, 48));

  return (
    <div className="chart-area">
      <svg
        width={width}
        height={height}
        role="group"
        aria-label={title}
        onPointerLeave={() => {
          setPointed(null);
        }}
      >
        {layout.ticks.map((tick) => (
          <g key={tick.value} aria-hidden="true">
            <line className="chart-grid" x1={left} x2={right} y1={tick.y} y2={tick.y} />
            <text x={left - 8} y={tick.y + 4} textAnchor="end">
              {tickFormat.format(tick.value)}
            </text>
          </g>
        ))}
        {layout.labelled.map((mark, index) => (
          <text key={index} x={mark.x} y={height - 8} textAnchor="middle" aria-hidden="true">
            {shorten(mark.label)}
          </text>
        ))}
        {kind === 'bar' ? (
          marks.map((mark, index) => (
            <path
              key={index}
              className={index === pointed ? 'chart-bar pointed' : 'chart-bar'}
              d={barPath(mark.x, mark.y, bars, baseline)}
            />
          ))
        ) : (
          <polyline
            className="chart-line"
            points={marks.map((mark) => `${String(mark.x)},${String(mark.y)}`).join(' ')}
          />
        )}
        {kind === 'line' &&
          marks.map(
            (mark, index) =>
              (index === pointed || marks.length <= 40) && (
                <circle key={index} className="chart-dot" cx={mark.x} cy={mark.y} r={4} />
              ),
          )}
        {marks.map((mark, index) => (
          <rect
            key={index}
            className="chart-target"
            role="img"
            aria-label={`${mark.label}: ${mark.text}`}
            x={mark.x - step / 2}
            y={0}
            width={step}
            height={height}
            onPointerEnter={() => {
              setPointed(index);
            }}
          />
        ))}
        {shown !== undefined && (
          <g className="chart-tip" aria-hidden="true">
            <rect x={tipLeft} y={Math.max(2, shown.y - 34)} width={tipWidth} height={24} rx={6} />
            <text x={tipLeft + 8} y={Math.max(2, shown.y - 34) + 16}>
              {tip}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

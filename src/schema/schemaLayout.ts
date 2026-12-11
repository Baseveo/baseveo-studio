/**
 * Where the schema view draws each table and each reference (studio #3). Sizes are fixed, so the
 * links can be drawn without measuring the page: a referenced table stands left of the tables
 * that reference it, one column per depth.
 * @module
 */
import type { Table } from '../api/schemas';

/** Width of a table's box. */
export const boxWidth = 240;
/** Height of a table's name, above its columns. */
export const headerHeight = 36;
/** Height of one column's line. */
export const rowHeight = 24;
/** Space between two columns of boxes. */
export const columnGap = 96;
/** Space between two boxes of a column. */
export const rowGap = 32;

/** A table's box. */
export interface Box {
  readonly table: Table;
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

/** A reference between two tables of the schema, drawn from column line to column line. */
export interface Link {
  readonly name: string;
  /** SVG path data. */
  readonly path: string;
}

/** Boxes and links of the schema view, and the size they need. */
export interface SchemaLayout {
  readonly boxes: readonly Box[];
  readonly links: readonly Link[];
  readonly width: number;
  readonly height: number;
}

/**
 * Depth of each table: 0 for a table that references no other table of the schema, one more
 * than its deepest referenced table otherwise; tables of other schemas do not count. A cycle of references stops at the table met
 * twice, which counts as 0.
 */
function depths(schema: string, tables: readonly Table[]): Map<string, number> {
  const byName = new Map(tables.map((table) => [table.name, table]));
  const known = new Map<string, number>();
  const visiting = new Set<string>();

  function depthOf(name: string): number {
    const cached = known.get(name);
    if (cached !== undefined) {
      return cached;
    }
    const table = byName.get(name);
    if (table === undefined || visiting.has(name)) {
      return -1;
    }
    visiting.add(name);
    let depth = 0;
    for (const key of table.foreign_keys) {
      const local = key.referenced_schema === schema && byName.has(key.referenced_table);
      if (local && key.referenced_table !== name) {
        depth = Math.max(depth, depthOf(key.referenced_table) + 1);
      }
    }
    visiting.delete(name);
    known.set(name, depth);
    return depth;
  }

  for (const table of tables) {
    depthOf(table.name);
  }
  return known;
}

/** Height of a box with columnCount columns. */
function boxHeight(columnCount: number): number {
  return headerHeight + Math.max(1, columnCount) * rowHeight;
}

/** Middle height of column's line in box, or of its name when the column is not shown. */
function lineY(box: Box, column: string | undefined): number {
  const index = box.table.columns.findIndex((candidate) => candidate.name === column);
  return index < 0 ? box.y + headerHeight / 2 : box.y + headerHeight + (index + 0.5) * rowHeight;
}

function curve(fromX: number, fromY: number, toX: number, toY: number, bend: number): string {
  return `M ${String(fromX)} ${String(fromY)} C ${String(fromX + bend)} ${String(fromY)}, ${String(
    toX - bend,
  )} ${String(toY)}, ${String(toX)} ${String(toY)}`;
}

/** Lays out the tables of schema and the references between them. */
export function layOutSchema(schema: string, tables: readonly Table[]): SchemaLayout {
  const depthByName = depths(schema, tables);
  const columns: Table[][] = [];
  for (const table of [...tables].sort((first, second) => first.name.localeCompare(second.name))) {
    const depth = depthByName.get(table.name) ?? 0;
    (columns[depth] ??= []).push(table);
  }

  const boxes: Box[] = [];
  columns.forEach((column, depth) => {
    let y = 0;
    for (const table of column) {
      const height = boxHeight(table.columns.length);
      boxes.push({ table, x: depth * (boxWidth + columnGap), y, height });
      y += height + rowGap;
    }
  });

  const boxByName = new Map(boxes.map((box) => [box.table.name, box]));
  const links: Link[] = [];
  for (const source of boxes) {
    for (const key of source.table.foreign_keys) {
      const target =
        key.referenced_schema === schema ? boxByName.get(key.referenced_table) : undefined;
      if (target === undefined) {
        continue;
      }
      const fromY = lineY(source, key.columns[0]);
      const toY = lineY(target, key.referenced_columns[0]);
      let path: string;
      if (target.x < source.x) {
        // The usual case: from the referencing column, left, to the referenced key.
        path = curve(source.x, fromY, target.x + boxWidth, toY, -columnGap / 2);
      } else if (target.x > source.x) {
        path = curve(source.x + boxWidth, fromY, target.x, toY, columnGap / 2);
      } else {
        // Same column (a table referencing itself, or a cycle): a loop on the right side.
        const right = source.x + boxWidth;
        path = `M ${String(right)} ${String(fromY)} C ${String(right + columnGap / 2)} ${String(
          fromY,
        )}, ${String(right + columnGap / 2)} ${String(toY)}, ${String(right)} ${String(toY)}`;
      }
      links.push({ name: `${source.table.name}.${key.name}`, path });
    }
  }

  const width = Math.max(boxWidth, ...boxes.map((box) => box.x + boxWidth)) + columnGap / 2;
  const height = Math.max(0, ...boxes.map((box) => box.y + box.height));
  return { boxes, links, width, height };
}

import type { ForeignKey, Table } from '../api/schemas';
import { column, todosTable } from '../test-support/tables';
import { boxWidth, columnGap, layOutSchema } from './schemaLayout';

function reference(columns: string[], table: string, schema = 'public'): ForeignKey {
  return {
    name: `${columns.join('_')}_fkey`,
    columns,
    referenced_schema: schema,
    referenced_table: table,
    referenced_columns: ['id'],
    on_update: 'no action',
    on_delete: 'no action',
  };
}

function table(name: string, foreignKeys: ForeignKey[] = []): Table {
  return {
    ...todosTable,
    name,
    columns: [column('id', 'bigint'), column('project_id', 'bigint'), column('owner', 'uuid')],
    foreign_keys: foreignKeys,
  };
}

const step = boxWidth + columnGap;

function xOf(layout: ReturnType<typeof layOutSchema>, name: string) {
  return layout.boxes.find((box) => box.table.name === name)?.x;
}

describe('layOutSchema', () => {
  it('puts a referenced table left of the tables that reference it', () => {
    const layout = layOutSchema('public', [
      table('tasks', [reference(['project_id'], 'projects')]),
      table('projects'),
      table('comments', [reference(['project_id'], 'tasks')]),
    ]);

    expect([xOf(layout, 'projects'), xOf(layout, 'tasks'), xOf(layout, 'comments')]).toEqual([
      0,
      step,
      2 * step,
    ]);
  });

  it('stacks the tables of one depth in name order', () => {
    const layout = layOutSchema('public', [table('b'), table('a')]);

    expect(layout.boxes.map((box) => [box.table.name, box.x, box.y > 0])).toEqual([
      ['a', 0, false],
      ['b', 0, true],
    ]);
  });

  it('draws a link from the referencing column to the referenced key', () => {
    const layout = layOutSchema('public', [
      table('tasks', [reference(['project_id'], 'projects')]),
      table('projects'),
    ]);

    expect(layout.links).toHaveLength(1);
    // From the left edge of tasks, on its second line, to the right edge of projects, on id.
    expect(layout.links[0]?.path).toMatch(
      new RegExp(`^M ${String(step)} 72 C .* ${String(boxWidth)} 48$`),
    );
  });

  it('draws no link to a table of another schema', () => {
    const layout = layOutSchema('public', [
      table('tasks', [reference(['owner'], 'users', 'auth')]),
    ]);

    expect(layout.links).toEqual([]);
    expect(xOf(layout, 'tasks')).toBe(0);
  });

  it('lays out tables that reference each other, and a table that references itself', () => {
    const layout = layOutSchema('public', [
      table('a', [reference(['project_id'], 'b')]),
      table('b', [reference(['project_id'], 'a')]),
      table('tree', [reference(['project_id'], 'tree')]),
    ]);

    expect(layout.boxes).toHaveLength(3);
    expect(layout.links).toHaveLength(3);
  });
});

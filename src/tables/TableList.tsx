import type { Table } from '../api/schemas';

interface TableListProps {
  readonly tables: readonly Table[];
  readonly selectedName: string | null;
  readonly onSelect: (name: string) => void;
}

const kindLabels = {
  table: null,
  view: 'vue',
  materialized_view: 'vue matérialisée',
  foreign_table: 'table externe',
} as const satisfies Record<Table['kind'], string | null>;

/** Tables and views of the schema, to pick the one to open. */
export function TableList({ tables, selectedName, onSelect }: TableListProps) {
  if (tables.length === 0) {
    return <p>Aucune table. Créez-en une depuis l&apos;éditeur SQL ou une migration.</p>;
  }
  return (
    <nav aria-label="Tables">
      <ul>
        {tables.map((table) => {
          const kind = kindLabels[table.kind];
          return (
            <li key={table.name}>
              <button
                type="button"
                aria-current={table.name === selectedName ? 'true' : undefined}
                onClick={() => {
                  onSelect(table.name);
                }}
              >
                {table.name}
                {kind !== null && <small> ({kind})</small>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

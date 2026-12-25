/**
 * Reads the JSON that EXPLAIN writes, and finds where the time goes.
 * @module
 */
import { z } from 'zod';

const nodeSchema = z.object({
  'Node Type': z.string(),
  Operation: z.string().optional(),
  'Join Type': z.string().optional(),
  Schema: z.string().optional(),
  'Relation Name': z.string().optional(),
  'Function Name': z.string().optional(),
  'CTE Name': z.string().optional(),
  'Index Name': z.string().optional(),
  'Plan Rows': z.number(),
  'Total Cost': z.number(),
  'Workers Launched': z.number().optional(),
  'Actual Total Time': z.number().optional(),
  'Actual Rows': z.number().optional(),
  'Actual Loops': z.number().optional(),
  get Plans() {
    return z.array(nodeSchema).optional();
  },
});

const planSchema = z
  .array(
    z.object({
      Plan: nodeSchema,
      'Planning Time': z.number().optional(),
      'Execution Time': z.number().optional(),
    }),
  )
  .min(1);

/** What a node did, when EXPLAIN ran the statement. */
export interface Measure {
  /** In all its loops. */
  readonly rows: number;
  /** Milliseconds spent in the node itself, without the nodes under it. */
  readonly time: number;
  /** 0 when the node was never needed. */
  readonly loops: number;
}

/** A step of a plan, before the steps it reads from. */
export interface PlanNode {
  readonly operation: string;
  /** The table, function or index that it reads or changes. */
  readonly target: string | null;
  /** 0 for the first step. */
  readonly depth: number;
  readonly estimatedRows: number;
  readonly cost: number;
  readonly measure: Measure | null;
}

/** A plan, its steps in the order of the tree. */
export interface Plan {
  readonly nodes: readonly PlanNode[];
  /** Milliseconds, when the statement ran. */
  readonly executionTime: number | null;
  /** The step that took the most time itself; null when the statement did not run. */
  readonly slowest: PlanNode | null;
}

type RawNode = z.infer<typeof nodeSchema>;

/** Milliseconds that passed in node and under it, whose processes each count their own time. */
function elapsed(node: RawNode, processes: number): number {
  return ((node['Actual Total Time'] ?? 0) * (node['Actual Loops'] ?? 0)) / processes;
}

function describe(node: RawNode): Pick<PlanNode, 'operation' | 'target'> {
  const type = node.Operation ?? node['Node Type'];
  const join = node['Join Type'];
  const relation = node['Relation Name'] ?? node['Function Name'] ?? node['CTE Name'];
  const index = node['Index Name'];
  return {
    operation: join === undefined || join === 'Inner' ? type : `${type} (${join})`,
    target: [relation, index === undefined ? undefined : `using ${index}`]
      .filter((part) => part !== undefined)
      .join(' '),
  };
}

function flatten(node: RawNode, depth: number, processes: number): PlanNode[] {
  // Under a Gather, the leader and its workers run the same steps at the same time.
  const below = processes * ((node['Workers Launched'] ?? 0) + 1);
  const children = node.Plans ?? [];
  const under = children.reduce((sum, child) => sum + elapsed(child, below), 0);
  const { operation, target } = describe(node);
  const loops = node['Actual Loops'];
  return [
    {
      operation,
      target: target === '' ? null : target,
      depth,
      estimatedRows: node['Plan Rows'],
      cost: node['Total Cost'],
      measure:
        loops === undefined
          ? null
          : {
              rows: Math.round((node['Actual Rows'] ?? 0) * loops),
              // The time of a subplan may be counted elsewhere than in the node above it.
              time: Math.max(0, elapsed(node, processes) - under),
              loops,
            },
    },
    ...children.flatMap((child) => flatten(child, depth + 1, below)),
  ];
}

/** Reads a plan written by EXPLAIN (FORMAT JSON); null when it is not one. */
export function readPlan(json: string): Plan | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const root = planSchema.safeParse(parsed).data?.[0];
  if (root === undefined) {
    return null;
  }
  const nodes = flatten(root.Plan, 0, 1);
  const measured = nodes.filter((node) => node.measure !== null);
  return {
    nodes,
    executionTime: root['Execution Time'] ?? null,
    slowest: measured.reduce<PlanNode | null>(
      (slowest, node) =>
        (node.measure?.time ?? 0) > (slowest?.measure?.time ?? 0) ? node : slowest,
      null,
    ),
  };
}

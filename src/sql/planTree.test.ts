import { readPlan } from './planTree';

const node = (type: string, more: object = {}) => ({
  'Node Type': type,
  'Plan Rows': 10,
  'Total Cost': 5.5,
  ...more,
});
const measured = (time: number, loops = 1, rows = 1) => ({
  'Actual Total Time': time,
  'Actual Loops': loops,
  'Actual Rows': rows,
});

describe('readPlan', () => {
  it('lists the steps in the order of the tree', () => {
    const plan = readPlan(
      JSON.stringify([
        {
          Plan: node('Hash Join', {
            'Join Type': 'Left',
            Plans: [
              node('Seq Scan', { 'Relation Name': 'posts' }),
              node('Hash', {
                Plans: [
                  node('Index Scan', { 'Relation Name': 'todos', 'Index Name': 'todos_pkey' }),
                ],
              }),
            ],
          }),
        },
      ]),
    );
    expect(plan?.nodes.map((step) => [step.depth, step.operation, step.target])).toEqual([
      [0, 'Hash Join (Left)', null],
      [1, 'Seq Scan', 'posts'],
      [1, 'Hash', null],
      [2, 'Index Scan', 'todos using todos_pkey'],
    ]);
    expect(plan?.slowest).toBeNull();
    expect(plan?.nodes[0]).toMatchObject({ estimatedRows: 10, cost: 5.5, measure: null });
  });

  it('gives each step its own time, over all its loops', () => {
    const plan = readPlan(
      JSON.stringify([
        {
          'Execution Time': 101,
          Plan: node('Nested Loop', {
            ...measured(100),
            Plans: [
              node('Seq Scan', measured(10, 1, 20)),
              node('Index Scan', measured(4, 20, 0.5)),
              node('Materialize', measured(0, 0, 0)),
            ],
          }),
        },
      ]),
    );
    expect(plan?.nodes.map((step) => step.measure)).toEqual([
      { rows: 1, time: 10, loops: 1 },
      { rows: 20, time: 10, loops: 1 },
      { rows: 10, time: 80, loops: 20 },
      { rows: 0, time: 0, loops: 0 },
    ]);
    expect(plan?.slowest?.operation).toBe('Index Scan');
    expect(plan?.executionTime).toBe(101);
  });

  it('does not count the time of parallel workers several times', () => {
    const plan = readPlan(
      JSON.stringify([
        {
          Plan: node('Gather', {
            ...measured(50),
            'Workers Launched': 2,
            Plans: [node('Parallel Seq Scan', measured(40, 3, 100))],
          }),
        },
      ]),
    );
    expect(plan?.nodes.map((step) => step.measure?.time)).toEqual([10, 40]);
    expect(plan?.nodes[1]?.measure?.rows).toBe(300);
  });

  it.each(['', '[]', '{"Plan": 1}', 'Seq Scan'])('refuses %j', (text) => {
    expect(readPlan(text)).toBeNull();
  });
});

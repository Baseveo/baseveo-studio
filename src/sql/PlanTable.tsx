import type { Plan } from './planTree';

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const milliseconds = (time: number) => `${time.toFixed(time < 10 ? 2 : 0)} ms`;

/** The steps of a plan, each one under the step that reads from it. */
export function PlanTable({ plan }: { readonly plan: Plan }) {
  const ran = plan.nodes.some((node) => node.measure !== null);
  return (
    <figure className="result">
      <figcaption>
        Query plan
        {plan.executionTime !== null &&
          ` (ran in ${milliseconds(plan.executionTime)}, then rolled back)`}
      </figcaption>
      <div className="grid">
        <table>
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">Estimated rows</th>
              <th scope="col">Cost</th>
              {ran && <th scope="col">Rows</th>}
              {ran && <th scope="col">Own time</th>}
            </tr>
          </thead>
          <tbody>
            {plan.nodes.map((node, index) => (
              <tr key={index} className={node === plan.slowest ? 'slowest' : undefined}>
                <td style={{ paddingLeft: `${String(12 + node.depth * 20)}px` }}>
                  {node.depth > 0 && <span aria-hidden="true">└ </span>}
                  <strong>{node.operation}</strong>
                  {node.target !== null && ` ${node.target}`}
                </td>
                <td>{number.format(node.estimatedRows)}</td>
                <td>{number.format(node.cost)}</td>
                {node.measure !== null && node.measure.loops === 0 && <td colSpan={2}>not run</td>}
                {node.measure !== null && node.measure.loops > 0 && (
                  <>
                    <td>{number.format(node.measure.rows)}</td>
                    <td>
                      {milliseconds(node.measure.time)}
                      {node === plan.slowest && <span className="badge off">slowest</span>}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

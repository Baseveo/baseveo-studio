import { formatScript } from './format';
import { templates } from './templates';

describe('formatScript', () => {
  it('lays a script out and keeps its words', () => {
    expect(formatScript('SELECT id, title from todos where done')).toBe(
      'SELECT\n  id,\n  title\nfrom\n  todos\nwhere\n  done',
    );
  });

  it.each<readonly [string, string]>([
    ...templates.map(({ name, script }) => [name, script] as const),
    ['a comment', 'select 1 -- one\n, 2 /* two */;select $$ a  b $$'],
    ['JSON and arrays', `select a->>'b', c #> '{d,e}', f @> g, h[1:2], '1 day'::interval, a ? 'b'`],
  ])('changes nothing the second time: %s', (_name, script) => {
    const once = formatScript(script);
    expect(formatScript(once)).toBe(once);
  });

  it('refuses a script that it cannot read', () => {
    expect(() => formatScript("select 'not closed")).toThrow();
  });
});

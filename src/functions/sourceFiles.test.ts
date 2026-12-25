import { entryOf, importsNothing, parseSettings, settingsText, uploadOf } from './sourceFiles';

const settings = { access: 'key' };

describe('importsNothing', () => {
  it.each([
    ['export default () => new Response()', true],
    ["import type { A } from '../_shared/a.ts'\nexport default () => new Response()", true],
    ["import { z } from 'npm:zod@4'", false],
    ["import type { A } from './a.ts'\nimport { b } from './b.ts'", false],
    ["export default async () => (await import('./b.ts')).default()", false],
    ["export { default } from './b.ts'", false],
  ])('reads %s', (code, expected) => {
    expect(importsNothing('hello/index.ts', code)).toBe(expected);
  });

  it('leaves JSX to the CLI', () => {
    expect(importsNothing('hello/index.tsx', 'export default 1')).toBe(false);
  });
});

it('finds the file that starts the function, and not the one of another', () => {
  expect(
    entryOf('hello', { settings, sources: { '_shared/index.ts': '', 'hello/index.js': '' } }),
  ).toBe('hello/index.js');
  expect(entryOf('hello', { settings, sources: null })).toBeNull();
});

it('shows the settings as their author wrote them, or those that apply', () => {
  expect(settingsText('a', { settings, sources: { 'a/function.json': '{}' } })).toBe('{}');
  expect(JSON.parse(settingsText('a', { settings }))).toEqual(settings);
});

it('accepts only a JSON object as settings', () => {
  expect(parseSettings('{"access":"key"}')).toEqual(settings);
  expect(['[]', 'null', '{', '"a"'].map(parseSettings)).toEqual([null, null, null, null]);
});

it('keeps the other files of an edited function', () => {
  const upload = uploadOf(
    'a',
    'a/index.ts',
    'new',
    { text: '{ }', values: {} },
    {
      settings,
      sources: { 'a/index.ts': 'old', '_shared/types.ts': 't' },
      assets: { 'a.txt': 'YQ==' },
    },
  );

  expect(upload).toEqual({
    settings: {},
    bundle: 'new',
    typescript: true,
    sources: { 'a/index.ts': 'new', 'a/function.json': '{ }', '_shared/types.ts': 't' },
    assets: { 'a.txt': 'YQ==' },
  });
});

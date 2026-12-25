import { writeResult } from './resultExport';

const result = {
  columns: [
    { name: 'a,b', type: 'text' },
    { name: 'x|y', type: 'text' },
    { name: 'a,b', type: 'text' },
  ],
  rows: [
    ['say "hi", you', 'one\r\ntwo', null],
    ['', 'p|q \\ <b>', '9007199254740993'],
  ],
};

describe('writeResult', () => {
  it('writes CSV, where a missing value and an empty text differ', () => {
    expect(writeResult(result, 'csv')).toBe(
      '"a,b",x|y,"a,b"\r\n"say ""hi"", you","one\r\ntwo",\r\n"",p|q \\ <b>,9007199254740993\r\n',
    );
  });

  it('writes JSON without losing a column whose name comes twice', () => {
    expect(JSON.parse(writeResult(result, 'json'))).toEqual([
      { 'a,b': 'say "hi", you', 'x|y': 'one\r\ntwo', 'a,b_2': null },
      { 'a,b': '', 'x|y': 'p|q \\ <b>', 'a,b_2': '9007199254740993' },
    ]);
  });

  it('writes a Markdown table that a value cannot break', () => {
    expect(writeResult(result, 'markdown').split('\n')).toEqual([
      '| a,b | x\\|y | a,b |',
      '| --- | --- | --- |',
      '| say "hi", you | one<br>two | NULL |',
      '|  | p\\|q \\\\ \\<b> | 9007199254740993 |',
      '',
    ]);
  });
});

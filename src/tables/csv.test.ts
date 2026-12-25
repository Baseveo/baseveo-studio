import { guessSeparator, parseCsv } from './csv';

const fieldsOf = (text: string, separator: ',' | ';' | '\t' = ',') => {
  const reading = parseCsv(text, separator);
  return reading.ok ? reading.records.map(({ fields }) => fields) : reading;
};

describe('parseCsv', () => {
  it('reads quoted commas, quotes and line breaks', () => {
    expect(fieldsOf('a,"b, ""c""",d\r\n"1\r\n2",3,4')).toEqual([
      ['a', 'b, "c"', 'd'],
      ['1\r\n2', '3', '4'],
    ]);
  });

  it('keeps a field with nothing in it and an empty text apart', () => {
    expect(fieldsOf(',"",\n')).toEqual([[null, '', null]]);
  });

  it('accepts line feeds and CRLF, and a file without a last one', () => {
    expect(fieldsOf('a\nb\r\nc')).toEqual([['a'], ['b'], ['c']]);
    expect(fieldsOf('a\r\n')).toEqual([['a']]);
    expect(fieldsOf('')).toEqual([]);
  });

  it('reads the other separators', () => {
    expect(fieldsOf('a,b;c', ';')).toEqual([['a,b', 'c']]);
    expect(fieldsOf('a\tb', '\t')).toEqual([['a', 'b']]);
  });

  it('numbers the records by the line of the file where they start', () => {
    const reading = parseCsv('h\n"1\n2\n3"\n4\n', ',');

    expect(reading.ok && reading.records.map(({ line }) => line)).toEqual([1, 2, 5]);
  });

  it.each([
    ['a\n"b\nc', 2, 'never closed'],
    ['a\n"b"c', 2, 'closing quote'],
    ['a\nb"c"', 2, 'inside a field'],
    ['a\rb', 1, 'carriage return'],
  ])('says what is wrong with %j', (text, line, error) => {
    expect(parseCsv(text, ',')).toEqual({
      ok: false,
      line,
      error: expect.stringContaining(error) as string,
    });
  });
});

describe('guessSeparator', () => {
  it('takes the one the first line uses most', () => {
    expect(guessSeparator('a;b;c,d\n1,2,3,4,5')).toBe(';');
    expect(guessSeparator('a\tb')).toBe('\t');
    expect(guessSeparator('name')).toBe(',');
  });
});

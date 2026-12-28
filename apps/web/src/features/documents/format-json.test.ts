import { expect, test } from 'bun:test';
import { formatJson } from './format-json.ts';

test('changes nothing but the space between the parts', () => {
  expect(formatJson('{"a":[1,{"b":"x, {y}: \\" z"}],"e":{},"l":[ ],"id":12345678901234567890,"a":1.0}')).toBe(`{
  "a": [
    1,
    {
      "b": "x, {y}: \\" z"
    }
  ],
  "e": {},
  "l": [],
  "id": 12345678901234567890,
  "a": 1.0
}
`);
  expect(formatJson(' "a  b" ')).toBe('"a  b"\n');
});

test('gives the same result a second time', () => {
  const once = formatJson('[[],[true,null,-1e5],"\\\\"]');
  expect(formatJson(once)).toBe(once);
});

test('refuses what is not JSON', () => {
  expect(() => formatJson('{a: 1}')).toThrow();
});

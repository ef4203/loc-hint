import assert from 'node:assert/strict';
import { countLines, isBinary } from '../../countLines.ts';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('countLines', () => {
  it('empty file has 0 lines', () => assert.equal(countLines(new Uint8Array()), 0));
  it('"a" has 1 line', () => assert.equal(countLines(bytes('a')), 1));
  it('"a\\n" has 1 line', () => assert.equal(countLines(bytes('a\n')), 1));
  it('"a\\nb" has 2 lines', () => assert.equal(countLines(bytes('a\nb')), 2));
  it('"a\\r\\nb\\r\\n" has 2 lines', () => assert.equal(countLines(bytes('a\r\nb\r\n')), 2));
});

describe('isBinary', () => {
  const withNulAt = (i: number) => { const b = new Uint8Array(9000).fill(97); b[i] = 0; return b; };
  it('NUL at byte 8191 is binary', () => assert.equal(isBinary(withNulAt(8191)), true));
  it('NUL at byte 8192 is not checked', () => assert.equal(isBinary(withNulAt(8192)), false));
  it('text is not binary', () => assert.equal(isBinary(bytes('a\n')), false));
});

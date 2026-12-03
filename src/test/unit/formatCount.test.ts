import assert from 'node:assert/strict';
import { formatCount } from '../../formatCount.ts';

describe('formatCount', () => {
  it('1 → "1 line"', () => assert.equal(formatCount(1), '1 line'));
  it('1205 → "1,205 lines"', () => assert.equal(formatCount(1205), '1,205 lines'));
  it('0 → "0 lines"', () => assert.equal(formatCount(0), '0 lines'));
});

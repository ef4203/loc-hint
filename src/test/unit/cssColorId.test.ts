import assert from 'node:assert/strict';
import { cssColorId } from '../../cssColorId.ts';

// What VS Code writes into the stylesheet.
const css = (id: string) => `var(--vscode-${id})`;

describe('cssColorId', () => {
  it('matches the id tested in the prototype', () =>
    assert.equal(
      cssColorId({ text: '142 lines', fontSize: 90 }),
      'lochint-none, inherit); & > div::after { content: "142 lines"; opacity: 60%; margin-left: 6px; font-size: 90%; }; color: var(--lochint-unset',
    ));

  it('has no dots, even with a dotted restore color or fractional font size', () => {
    const id = cssColorId({ text: '1,205 lines', fontSize: 90.4, restoreColor: 'gitDecoration.modifiedResourceForeground' });
    assert.ok(!id.includes('.'), id);
    assert.ok(id.includes('font-size: 90%'), id);
    assert.ok(id.endsWith('var(--vscode-gitDecoration-modifiedResourceForeground'), id);
  });

  it('balances parentheses once VS Code adds the closing ")"', () => {
    let depth = 0;
    for (const c of css(cssColorId({ text: '142 lines', fontSize: 90 }))) {
      if (c === '(') depth++;
      if (c === ')') assert.ok(--depth >= 0);
    }
    assert.equal(depth, 0);
  });

  it('escapes quotes and backslashes in the text', () =>
    assert.ok(cssColorId({ text: 'a"b\\c', fontSize: 90 }).includes('content: "a\\"b\\\\c";')));

  it('throws if the text contains a dot', () =>
    assert.throws(() => cssColorId({ text: '1.205 lines', fontSize: 90 })));
});

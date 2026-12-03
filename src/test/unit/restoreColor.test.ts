import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gitColor } from '../../restoreColor.ts';

// Status member names in declaration order, read from the copied typings, so value i really is that member.
const dts = readFileSync(new URL('../../git.d.ts', import.meta.url), 'utf8');
const statuses = dts.match(/enum Status \{([^}]*)\}/)![1].match(/\w+/g)!;

// The table from the outline (Resource.getStatusColor in Git's repository.ts).
const expected: Record<string, string> = {
  INDEX_MODIFIED: 'stageModifiedResourceForeground',
  MODIFIED: 'modifiedResourceForeground',
  TYPE_CHANGED: 'modifiedResourceForeground',
  INDEX_DELETED: 'stageDeletedResourceForeground',
  DELETED: 'deletedResourceForeground',
  INDEX_ADDED: 'addedResourceForeground',
  INTENT_TO_ADD: 'addedResourceForeground',
  INDEX_RENAMED: 'renamedResourceForeground',
  INDEX_COPIED: 'renamedResourceForeground',
  INTENT_TO_RENAME: 'renamedResourceForeground',
  UNTRACKED: 'untrackedResourceForeground',
  IGNORED: 'ignoredResourceForeground',
  ADDED_BY_US: 'conflictingResourceForeground',
  ADDED_BY_THEM: 'conflictingResourceForeground',
  DELETED_BY_US: 'conflictingResourceForeground',
  DELETED_BY_THEM: 'conflictingResourceForeground',
  BOTH_ADDED: 'conflictingResourceForeground',
  BOTH_DELETED: 'conflictingResourceForeground',
  BOTH_MODIFIED: 'conflictingResourceForeground',
};

describe('gitColor', () => {
  it('covers all 19 Status values', () => assert.deepEqual([...statuses].sort(), Object.keys(expected).sort()));

  statuses.forEach((name, value) =>
    it(`${name} (${value}) → ${expected[name]}`, () => assert.equal(gitColor(value), `gitDecoration.${expected[name]}`)));
});

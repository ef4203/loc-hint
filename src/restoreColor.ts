import type * as vscode from 'vscode';
import type { API, Repository, Status } from './git.d.ts';

// Same mapping as Resource.getStatusColor in Git's repository.ts. Numeric keys: Status is a const enum
// from a .d.ts, which neither esbuild nor Node's type stripping can inline.
const COLORS: Record<Status, string> = {
  0: 'stageModifiedResourceForeground', // INDEX_MODIFIED
  1: 'addedResourceForeground', // INDEX_ADDED
  2: 'stageDeletedResourceForeground', // INDEX_DELETED
  3: 'renamedResourceForeground', // INDEX_RENAMED
  4: 'renamedResourceForeground', // INDEX_COPIED
  5: 'modifiedResourceForeground', // MODIFIED
  6: 'deletedResourceForeground', // DELETED
  7: 'untrackedResourceForeground', // UNTRACKED
  8: 'ignoredResourceForeground', // IGNORED
  9: 'addedResourceForeground', // INTENT_TO_ADD
  10: 'renamedResourceForeground', // INTENT_TO_RENAME
  11: 'modifiedResourceForeground', // TYPE_CHANGED
  12: 'conflictingResourceForeground', // ADDED_BY_US
  13: 'conflictingResourceForeground', // ADDED_BY_THEM
  14: 'conflictingResourceForeground', // DELETED_BY_US
  15: 'conflictingResourceForeground', // DELETED_BY_THEM
  16: 'conflictingResourceForeground', // BOTH_ADDED
  17: 'conflictingResourceForeground', // BOTH_DELETED
  18: 'conflictingResourceForeground', // BOTH_MODIFIED
};

export function gitColor(status: Status): string {
  return `gitDecoration.${COLORS[status]}`;
}

// The color Git would give a file, so our CSS can put it back (only one provider's color survives).
export class GitColors {
  private ignored = new Set<string>(); // fsPaths that `git check-ignore` matched
  private pending = new Map<Repository, Map<string, vscode.Uri>>(); // fsPath → uri, per repo
  private timer: ReturnType<typeof setTimeout> | undefined;

  private git: API;
  private refresh: (uris: vscode.Uri[]) => void;

  constructor(git: API, refresh: (uris: vscode.Uri[]) => void) {
    this.git = git;
    this.refresh = refresh;
  }

  get(uri: vscode.Uri): string | undefined {
    const repo = this.git.getRepository(uri);
    if (!repo) return undefined;
    const s = repo.state;
    let color: string | undefined;
    // Git's own order; the last group wins.
    for (const group of [s.indexChanges, s.untrackedChanges, s.workingTreeChanges, s.mergeChanges])
      for (const c of group) if (c.uri.fsPath === uri.fsPath) color = gitColor(c.status);
    if (color) return color;
    this.checkIgnoreSoon(repo, uri);
    return this.ignored.has(uri.fsPath) ? gitColor(8) : undefined;
  }

  // One `git check-ignore` per repo every 500 ms (like Git's GitIgnoreDecorationProvider); refresh only flips.
  private checkIgnoreSoon(repo: Repository, uri: vscode.Uri): void {
    let uris = this.pending.get(repo);
    if (!uris) this.pending.set(repo, (uris = new Map()));
    uris.set(uri.fsPath, uri);
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      const batch = this.pending;
      this.pending = new Map();
      for (const [repo, uris] of batch)
        repo.checkIgnore([...uris.keys()]).then(ignored => {
          const flipped = [...uris.keys()].filter(p => ignored.has(p) !== this.ignored.has(p));
          for (const p of flipped) ignored.has(p) ? this.ignored.add(p) : this.ignored.delete(p);
          if (flipped.length) this.refresh(flipped.map(p => uris.get(p)!));
        }, () => {}); // e.g. a path inside a submodule; Git's own provider gives up the same way
    }, 500);
  }
}

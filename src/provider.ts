import { minimatch } from 'minimatch';
import * as vscode from 'vscode';
import { countLines, isBinary } from './countLines.ts';
import { cssColorId } from './cssColorId.ts';
import { formatCount } from './formatCount.ts';
import type { GitColors } from './restoreColor.ts';

export class LineCountProvider implements vscode.FileDecorationProvider {
  readonly changed = new vscode.EventEmitter<vscode.Uri[] | undefined>();
  readonly onDidChangeFileDecorations = this.changed.event;
  gitColors: GitColors | undefined; // set once the Git API is available; never on the web
  // Disk counts by uri string; lines is undefined for binary files. Re-validated by stat, so a
  // refresh of every row costs one stat per rendered row.
  readonly cache = new Map<string, { mtime: number; size: number; lines: number | undefined }>();

  async provideFileDecoration(uri: vscode.Uri): Promise<vscode.FileDecoration | undefined> {
    // settings.json can hold anything, whatever the schema in package.json says.
    const config = vscode.workspace.getConfiguration('locHint');
    if (config.get('enabled') === false) return undefined;
    const exclude = config.get('exclude');
    const path = vscode.workspace.asRelativePath(uri, false);
    if (Array.isArray(exclude) && exclude.some(g => typeof g === 'string' && minimatch(path, g, { dot: true }))) return undefined;
    const maxMB = config.get('maxFileSizeMB');
    const lines = await this.lines(uri, (typeof maxMB === 'number' ? maxMB : 2) * 2 ** 20);
    if (typeof lines === 'string') return new vscode.FileDecoration(undefined, lines); // tooltip only
    if (lines === undefined) return undefined;
    const text = formatCount(lines);
    const restoreColor = this.gitColors?.get(uri);
    const fontSize = Math.min(150, Math.max(50, Number(config.get('fontSize')) || 90));
    return new vscode.FileDecoration(undefined, text, new vscode.ThemeColor(cssColorId({ text, fontSize, restoreColor })));
  }

  // A count, a tooltip for a file too large to read, or undefined for no decoration.
  private async lines(uri: vscode.Uri, maxBytes: number): Promise<number | string | undefined> {
    const key = uri.toString();
    const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === key);
    // lineCount includes the empty line after a final newline; countLines (wc -l) doesn't.
    if (doc?.isDirty) return doc.lineCount - (doc.lineAt(doc.lineCount - 1).text ? 0 : 1);
    let stat: vscode.FileStat, bytes: Uint8Array;
    try {
      stat = await vscode.workspace.fs.stat(uri);
      if (stat.type !== vscode.FileType.File) return undefined;
      if (stat.size > maxBytes) return `Not counted: ${(stat.size / 2 ** 20).toFixed(1)} MB`;
      const hit = this.cache.get(key);
      if (hit?.mtime === stat.mtime && hit.size === stat.size) return hit.lines;
      bytes = await vscode.workspace.fs.readFile(uri);
    } catch {
      return undefined; // deleted since the row rendered, or a scheme workspace.fs can't read (e.g. untitled:)
    }
    const lines = isBinary(bytes) ? undefined : countLines(bytes);
    this.cache.delete(key); // re-insert at the end, so the first key is the oldest
    this.cache.set(key, { mtime: stat.mtime, size: stat.size, lines });
    if (this.cache.size > 4096) this.cache.delete(this.cache.keys().next().value!);
    return lines;
  }
}

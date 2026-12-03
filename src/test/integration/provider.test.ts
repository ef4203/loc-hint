import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { activate } from '../../extension.ts';

type Api = Awaited<ReturnType<typeof activate>>;
const root = vscode.workspace.workspaceFolders![0].uri;
const tmp = vscode.Uri.joinPath(root, 'tmp-integration'); // deleted afterwards, keeps the fixture clean
let api: Api;

const tooltip = async (uri: vscode.Uri) => (await api.provider.provideFileDecoration(uri))?.tooltip;
const xLines = (n: number) => new TextEncoder().encode('x\n'.repeat(n));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// The next decoration change event that covers uri, failing after `ms`.
function changeFor(uri: vscode.Uri, ms = 1000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { sub.dispose(); reject(new Error(`no change event for ${uri} within ${ms} ms`)); }, ms);
    const sub = api.provider.onDidChangeFileDecorations(uris => {
      if (uris && !uris.some(u => u.toString() === uri.toString())) return;
      clearTimeout(timer);
      sub.dispose();
      resolve();
    });
  });
}

before(async () => {
  api = await vscode.extensions.getExtension<Api>('local.loc-hint')!.activate();
});

after(async () => {
  await vscode.workspace.fs.delete(tmp, { recursive: true, useTrash: false }).then(undefined, () => {});
});

describe('LineCountProvider', () => {
  it('follows a disk change', async () => {
    const file = vscode.Uri.joinPath(tmp, 'disk.txt');
    await vscode.workspace.fs.writeFile(file, xLines(10));
    await sleep(1000); // let the watcher report the new folder first, so the change below gets its own event
    assert.equal(await tooltip(file), '10 lines');
    const changed = changeFor(file);
    await vscode.workspace.fs.writeFile(file, xLines(15)); // workspace.fs has no append
    await changed;
    assert.equal(await tooltip(file), '15 lines');
  });

  it('follows a change inside a folder the watcher reports as one event', async () => {
    const file = vscode.Uri.joinPath(tmp, 'new-folder', 'disk.txt');
    await vscode.workspace.fs.writeFile(file, xLines(10));
    assert.equal(await tooltip(file), '10 lines');
    const changed = changeFor(file);
    await vscode.workspace.fs.writeFile(file, xLines(15)); // workspace.fs has no append
    await changed;
    assert.equal(await tooltip(file), '15 lines');
  });

  it('follows an unsaved edit, and goes back on revert', async () => {
    const file = vscode.Uri.joinPath(root, 'provider.ts');
    const editor = await vscode.window.showTextDocument(file);
    try {
      const edited = changeFor(file);
      await editor.edit(e => e.insert(new vscode.Position(0, 0), 'x\n'.repeat(20)));
      await edited;
      assert.equal(await tooltip(file), '162 lines');
      const reverted = changeFor(file);
      await vscode.commands.executeCommand('workbench.action.files.revert');
      await reverted;
      assert.equal(await tooltip(file), '142 lines');
    } finally {
      // Never leave the fixture dirty (hot exit would restore it next run); nothing is saved.
      if (editor.document.isDirty) await vscode.commands.executeCommand('workbench.action.files.revert');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
  });

  it('counts an empty dirty document as 0 lines, like the disk count', async () => {
    const file = vscode.Uri.joinPath(tmp, 'empty-dirty.txt');
    await vscode.workspace.fs.writeFile(file, xLines(1));
    const editor = await vscode.window.showTextDocument(file);
    try {
      await editor.edit(e => e.delete(new vscode.Range(0, 0, 1, 0)));
      assert.equal(await tooltip(file), '0 lines');
      await editor.edit(e => e.insert(new vscode.Position(0, 0), 'a\n'));
      assert.equal(await tooltip(file), '1 line');
    } finally {
      await vscode.commands.executeCommand('workbench.action.files.revert');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
  });

  it('refreshes everything once when 300 files change together', async () => {
    const events: (vscode.Uri[] | undefined)[] = [];
    const sub = api.provider.onDidChangeFileDecorations(uris => events.push(uris));
    for (let i = 0; i < 300; i++) api.refresh.add(vscode.Uri.joinPath(tmp, `bulk-${i}.txt`));
    await sleep(300);
    sub.dispose();
    assert.deepEqual(events, [undefined]);
  });
});

// Global (user) settings live in the test's user-data dir, so the fixture gets no .vscode/settings.json.
describe('settings', () => {
  const set = async (key: string, value: unknown) => {
    const changed = changeFor(root); // any locHint change refreshes every row
    await vscode.workspace.getConfiguration('locHint').update(key, value, vscode.ConfigurationTarget.Global);
    await changed;
  };
  // ThemeColor.id exists at runtime but is missing from @types/vscode 1.80.
  const colorId = async (uri: vscode.Uri) => ((await api.provider.provideFileDecoration(uri))?.color as { id: string } | undefined)?.id;

  afterEach(async () => {
    for (const key of ['enabled', 'fontSize', 'maxFileSizeMB', 'exclude'])
      await vscode.workspace.getConfiguration('locHint').update(key, undefined, vscode.ConfigurationTarget.Global);
  });

  it('hides and shows the counts with the toggle command', async () => {
    const file = vscode.Uri.joinPath(root, 'one.txt');
    let changed = changeFor(root);
    await vscode.commands.executeCommand('locHint.toggle');
    await changed;
    assert.equal(await api.provider.provideFileDecoration(file), undefined);
    changed = changeFor(root);
    await vscode.commands.executeCommand('locHint.toggle');
    await changed;
    assert.equal(await tooltip(file), '1 line');
  });

  it('applies locHint.fontSize to the count text, clamped to 50-150', async () => {
    const file = vscode.Uri.joinPath(root, 'one.txt');
    assert.match((await colorId(file))!, /font-size: 90%/);
    await set('fontSize', 80);
    assert.match((await colorId(file))!, /font-size: 80%/);
    await set('fontSize', 1000);
    assert.match((await colorId(file))!, /font-size: 150%/);
  });

  it('shows only the size for a file above locHint.maxFileSizeMB', async () => {
    const file = vscode.Uri.joinPath(tmp, 'big.txt');
    await vscode.workspace.fs.writeFile(file, new Uint8Array(Math.round(3.4 * 2 ** 20)).fill(0x0a));
    const decoration = await api.provider.provideFileDecoration(file);
    assert.equal(decoration?.tooltip, 'Not counted: 3.4 MB');
    assert.equal(decoration?.color, undefined);
    assert.equal(decoration?.badge, undefined);
    await set('maxFileSizeMB', 4);
    assert.equal(await tooltip(file), '3,565,158 lines');
  });

  it('skips files matching locHint.exclude', async () => {
    const min = vscode.Uri.joinPath(tmp, 'app.min.js');
    const dot = vscode.Uri.joinPath(tmp, '.hidden', 'x.min.js');
    const app = vscode.Uri.joinPath(tmp, 'app.js');
    for (const file of [min, dot, app]) await vscode.workspace.fs.writeFile(file, xLines(2));
    await set('exclude', ['**/*.min.js']);
    assert.equal(await api.provider.provideFileDecoration(min), undefined);
    assert.equal(await api.provider.provideFileDecoration(dot), undefined);
    assert.equal(await tooltip(app), '2 lines');
  });
});

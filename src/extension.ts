import * as vscode from 'vscode';
import type { API, GitExtension, Repository } from './git.d.ts';
import { LineCountProvider } from './provider.ts';
import { Refresh } from './refresh.ts';
import { GitColors } from './restoreColor.ts';

export async function activate(context: vscode.ExtensionContext): Promise<{ provider: LineCountProvider; refresh: Refresh }> {
  const provider = new LineCountProvider();
  const refresh = new Refresh(uris => provider.changed.fire(uris));
  let registration: vscode.Disposable | undefined;
  // VS Code puts the newest provider first, and our CSS only works while our color comes first.
  const register = () => {
    registration?.dispose();
    registration = vscode.window.registerFileDecorationProvider(provider);
  };
  register();
  context.subscriptions.push({ dispose: () => registration?.dispose() }, provider.changed);

  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  // A folder created or deleted with files inside can arrive as one event for the folder alone.
  const onDisk = (uri: vscode.Uri) => {
    const key = uri.toString();
    for (const k of provider.cache.keys())
      if (k.startsWith(`${key}/`)) { provider.cache.delete(k); refresh.add(vscode.Uri.parse(k)); }
    provider.cache.delete(key);
    refresh.add(uri);
  };
  // Unsaved edits: wait until typing pauses for 300 ms.
  const typing = new Map<string, ReturnType<typeof setTimeout>>();
  const onEdit = ({ document: { uri } }: vscode.TextDocumentChangeEvent) => {
    const key = uri.toString();
    clearTimeout(typing.get(key));
    typing.set(key, setTimeout(() => { typing.delete(key); refresh.add(uri); }, 300));
  };
  context.subscriptions.push(
    watcher, watcher.onDidChange(onDisk), watcher.onDidCreate(onDisk), watcher.onDidDelete(onDisk),
    vscode.workspace.onDidChangeTextDocument(onEdit),
    // Saving or closing an edited file goes back to the disk count.
    vscode.workspace.onDidSaveTextDocument(doc => refresh.add(doc.uri)),
    vscode.workspace.onDidCloseTextDocument(doc => refresh.add(doc.uri)),
    // Settings are read on every request and checked before the cache, so redrawing is enough.
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('locHint')) refresh.add(); }),
    vscode.commands.registerCommand('locHint.toggle', toggle),
  );

  const api = { provider, refresh };
  const git = await gitApi();
  if (!git) return api;
  provider.gitColors = new GitColors(git, uris => uris.forEach(uri => refresh.add(uri)));
  // Any change can recolor many rows; the stat-checked cache keeps refreshing all of them cheap.
  const watch = (repo: Repository) => context.subscriptions.push(repo.state.onDidChange(() => refresh.add()));
  git.repositories.forEach(watch);
  // Git registers its providers when a repository opens; wait for that, then become newest again.
  context.subscriptions.push(git.onDidOpenRepository(repo => { watch(repo); setTimeout(register, 500); }));
  if (git.repositories.length) setTimeout(register, 500);
  return api;
}

// Flips locHint.enabled where it is set, so a workspace value doesn't override the change.
function toggle(): Thenable<void> {
  const config = vscode.workspace.getConfiguration('locHint');
  const target = config.inspect('enabled')?.workspaceValue === undefined
    ? vscode.ConfigurationTarget.Global
    : vscode.ConfigurationTarget.Workspace;
  return config.update('enabled', config.get('enabled') === false, target);
}

// Missing on the web, or when the user disabled Git (getAPI throws then).
async function gitApi(): Promise<API | undefined> {
  try {
    return (await vscode.extensions.getExtension<GitExtension>('vscode.git')?.activate())?.getAPI(1);
  } catch {
    return undefined;
  }
}

import type * as vscode from 'vscode';

// Batches decoration refreshes into one event per 100 ms. Above 250 uris VS Code keeps only about
// one per folder and leaves the rest stale (research §3), so then it refreshes everything instead.
export class Refresh {
  private uris: Map<string, vscode.Uri> | undefined = new Map(); // undefined: refresh everything
  private timer: ReturnType<typeof setTimeout> | undefined;
  private fire: (uris: vscode.Uri[] | undefined) => void;

  constructor(fire: (uris: vscode.Uri[] | undefined) => void) {
    this.fire = fire;
  }

  // No uri: refresh every row.
  add(uri?: vscode.Uri): void {
    if (!uri) this.uris = undefined;
    else this.uris?.set(uri.toString(), uri);
    this.timer ??= setTimeout(() => {
      const uris = this.uris;
      this.timer = undefined;
      this.uris = new Map();
      this.fire(uris && uris.size <= 250 ? [...uris.values()] : undefined);
    }, 100);
  }
}

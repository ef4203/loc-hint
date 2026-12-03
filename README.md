# loc-hint

Shows each file's line count right after its name in the built-in Explorer, in smaller, dimmed text:

```text
provider.ts  142 lines
```

Hovering a file shows the same count. Git colors and badges stay as they are, and counts follow unsaved edits. Binary files, files over the size cap, and excluded files get no count. Folders get no count. Works on desktop, remote, and vscode.dev.

Lines are counted like `wc -l`: the number of line breaks, plus one if the last line has none.

## Settings

| Setting | Default | Effect |
| --- | --- | --- |
| `locHint.enabled` | `true` | Shows the counts. Run **loc-hint: Toggle Line Counts** from the Command Palette (Cmd+Shift+P / Ctrl+Shift+P) to flip it. |
| `locHint.fontSize` | `90` | Size of the count text, in percent of the file name's size (50–150). |
| `locHint.maxFileSizeMB` | `2` | Larger files are not read. Their tooltip shows the size instead of a count. |
| `locHint.exclude` | `[]` | Glob patterns, matched against the workspace-relative path, for files that get no count (e.g. `**/*.min.js`). |

## How it works

The extension uses only the stable API: one file decoration provider that sets a tooltip and a `ThemeColor`. VS Code allows extensions only a two-character badge next to a file name, but it pastes the `ThemeColor` id into a CSS rule without escaping it. The extension uses an id that closes the color value and adds a nested `::after` rule with the count, then restores the file's Git color. This is a loophole, not a feature, so a VS Code update can close it.

## Limitations

- **If a VS Code update escapes the id**, the inline text disappears. The tooltip still shows the count on hover.
- **Rows with Problems markers** (errors or warnings) show the count only in the tooltip. The Problems color always outranks extensions.
- **It must be the first decoration provider.** Older VS Code versions use only the first provider's color, and newer ones put it first in the CSS, where a color before it would swallow the count. So the extension re-registers after Git opens a repository. Another extension that registers a decoration provider later can hide the inline text.

## Install

Not on the Marketplace. Download the `.vsix` file from the [latest release](https://github.com/ef4203/loc-hint/releases/latest), then install it:

```sh
code --install-extension loc-hint-0.1.0.vsix
```

Or use *Extensions → … → Install from VSIX…*. Reload the window afterwards.

To build the package yourself, run `npm install` and `npm run package`.

## Releasing

On an up-to-date `main`:

```sh
npm version patch   # or minor / major: bumps package.json, commits and tags
git push --follow-tags
```

The pushed `v*` tag starts the [release workflow](.github/workflows/release.yml), which tests, packages and publishes the GitHub release.

## Development

| Script | Does |
| --- | --- |
| `npm run build` | Bundles `dist/extension.js` (desktop), `dist/web/extension.js` (web), and the integration tests. |
| `npm run typecheck` | Type-checks with `tsc`. |
| `npm run test:unit` | Unit tests with Mocha, outside VS Code. |
| `npm run test:integration` | Integration tests inside VS Code Stable. |
| `npm run smoke` | Launches VS Code Stable and Insiders and checks that the counts render in the Explorer. |
| `npm run test:web` | Opens the extension in a browser build of VS Code, on `test/fixtures/basic`. |
| `npm run package` | Builds and writes `loc-hint-0.1.0.vsix`. |

Press F5 ("Run Extension") to try it in a development window on `test/fixtures/basic`.

## License

[MIT](LICENSE)

// VS Code pastes a ThemeColor id unescaped into `color: var(--vscode-<id>);`, turning every `.` into `-`.
// This id closes that var(), adds a nested rule that writes `text` after the name, then reopens a
// color declaration (restoring `restoreColor`) for VS Code's closing `)`.
export function cssColorId(o: { text: string; fontSize: number; restoreColor?: string }): string {
  const text = o.text.replace(/[\\"]/g, '\\$&');
  const reopen = o.restoreColor ? `--vscode-${o.restoreColor.replaceAll('.', '-')}` : '--lochint-unset';
  const id = `lochint-none, inherit); & > div::after { content: "${text}"; opacity: 60%; margin-left: 6px; font-size: ${Math.round(o.fontSize)}%; }; color: var(${reopen}`;
  if (id.includes('.')) throw new Error(`ThemeColor id must not contain ".": ${id}`);
  return id;
}

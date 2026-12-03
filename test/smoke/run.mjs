// Launches real VS Code (Stable, then Insiders) and checks the rendered Explorer rows show the counts.
// Only Stable decides the exit code; an Insiders failure is the early warning that the CSS trick will break.
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { connect, until } from './cdp.mjs';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'test/smoke/out');
// Expected ::after content per row; for Git rows also the theme color the name must keep.
const gitExpected = {
  'clean.txt': '"1 line"',
  'modified.txt': '"3 lines" gitDecoration.modifiedResourceForeground',
  'untracked.txt': '"1 line" gitDecoration.untrackedResourceForeground',
  'ignored.txt': '"2 lines" gitDecoration.ignoredResourceForeground',
};
const cases = {
  basic: { fixture: 'basic', expected: { 'provider.ts': '"142 lines"', 'one.txt': '"1 line"', 'image.png': 'none' } },
  git: { fixture: 'git', setup: gitRepo, expected: gitExpected },
  // The repo appears after we activated, so Git registers its provider after ours. Without our
  // re-registration Git's color comes first and swallows the injected CSS (seen on 1.149).
  'git-late': { fixture: 'git', setup: gitRepo, late: true, expected: gitExpected },
};

// Commit the fixture, then make one file modified, one untracked and one ignored.
function gitRepo(dir) {
  const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' });
  git('init', '-q');
  git('config', 'user.name', 'loc-hint smoke');
  git('config', 'user.email', 'smoke@example.invalid');
  git('add', '.');
  git('commit', '-q', '--no-verify', '-m', 'fixture');
  appendFileSync(join(dir, 'modified.txt'), 'c\n');
  writeFileSync(join(dir, 'untracked.txt'), 'u\n');
  writeFileSync(join(dir, 'ignored.txt'), 'i\ni\n');
}

async function run(version, name) {
  const { fixture, expected, setup, late } = cases[name];
  const exe = await downloadAndUnzipVSCode(version);
  // Short on purpose: VS Code's IPC socket lives in the user-data dir and its path must stay under 103 chars.
  // realpath: macOS's tmpdir is a symlink, and Git reports real paths.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'lh-')));
  // A copy outside this repo, so only the case's own Git state (if any) decorates the rows.
  const ws = join(dir, fixture);
  cpSync(join(root, 'test/fixtures', fixture), ws, { recursive: true });
  if (!late) setup?.(ws);
  const port = await freePort();
  const child = spawn(exe, [
    `--user-data-dir=${dir}/ud`, `--extensions-dir=${dir}/ext`, `--extensionDevelopmentPath=${root}`,
    `--remote-debugging-port=${port}`, '--disable-extensions', '--disable-workspace-trust',
    '--skip-welcome', '--skip-release-notes', '--new-window', ws,
  ], { detached: true, stdio: 'ignore' });
  let cdp, code = '?';
  try {
    cdp = await connect(port);
    code = (await cdp.eval('navigator.userAgent')).match(/Code[^/]*\/(\S+)/)?.[1] ?? '?';
    const colorIds = Object.values(expected).map(v => v.split(' ')[2]).filter(Boolean);
    // Per row: `<::after content> [<color id the name's color matches, else the raw color>]`.
    const rows = async () => {
      const { rows, probes } = await cdp.eval(`(() => {
        const probe = id => {
          const p = document.createElement('div');
          p.style.color = 'var(--vscode-' + id.replaceAll('.', '-') + ', rgb(1, 2, 3))'; // fallback never matches a label
          document.querySelector('.monaco-workbench').append(p);
          const color = getComputedStyle(p).color;
          p.remove();
          return color;
        };
        return {
          probes: Object.fromEntries(${JSON.stringify(colorIds)}.map(id => [id, probe(id)])),
          rows: Object.fromEntries([...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].map(r => [
            r.getAttribute('aria-label'),
            [getComputedStyle(r.querySelector('.monaco-icon-label-container'), '::after').content,
             getComputedStyle(r.querySelector('.label-name')).color],
          ])),
        };
      })()`);
      return Object.fromEntries(Object.entries(rows).map(([row, [content, color]]) => {
        if (!expected[row]?.includes(' gitDecoration')) return [row, content];
        return [row, `${content} ${Object.keys(probes).find(id => probes[id] === color) ?? color}`];
      }));
    };
    if (late) {
      await until(async () => (await rows())['clean.txt'] === '"1 line"', 60_000, 'Explorer rows before git init');
      setup(ws);
    }
    let seen = {};
    try {
      await until(async () => {
        seen = await rows();
        return Object.entries(expected).every(([name, content]) => seen[name] === content);
      }, 60_000, 'Explorer rows');
    } catch {
      throw new Error(`rows don't match.\n  expected ${JSON.stringify(expected)}\n  got      ${JSON.stringify(seen)}`);
    }
    return code;
  } catch (e) {
    e.message = `VS Code ${code}: ${e.message}`;
    throw e;
  } finally {
    // Always saved, so a passing Stable run can be compared to experiments/04-font-90.png by eye.
    if (cdp) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, `${version}-${name}.png`), await cdp.screenshot());
      cdp.close();
    }
    // SIGKILL the whole group (Electron spawns helpers): a graceful quit keeps writing to the profile after rm.
    const exited = new Promise(r => child.exitCode === null ? child.once('exit', r) : r());
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    await exited;
    rmSync(dir, { recursive: true, force: true });
  }
}

function freePort() {
  return new Promise(r => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => r(port));
    });
  });
}

let failed = false;
for (const version of ['stable', 'insiders']) {
  for (const name of Object.keys(cases)) {
    try {
      console.log(`${version} ${name}: PASS (VS Code ${await run(version, name)})`);
    } catch (e) {
      console.log(`${version} ${name}: FAIL ${e.message}`);
      if (version === 'stable') failed = true;
    }
  }
}
process.exitCode = failed ? 1 : 0;

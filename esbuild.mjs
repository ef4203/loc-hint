import { build } from 'esbuild';

const common = {
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node16', // VS Code 1.80 ships Electron 22 (Node 16),
  external: ['vscode'],
  sourcemap: true,
};

await build({ ...common, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js' });
// vscode.dev and other web hosts. Platform "browser" fails the build on any Node built-in import.
await build({ ...common, platform: 'browser', target: 'es2020', entryPoints: ['src/extension.ts'], outfile: 'dist/web/extension.js' });
// Integration tests run inside VS Code's extension host, which can't load .ts files.
await build({ ...common, entryPoints: ['src/test/integration/*.test.ts'], outdir: 'dist/test/integration' });

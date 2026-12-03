import { defineConfig } from '@vscode/test-cli';

export default defineConfig({
  files: 'dist/test/integration/**/*.test.js',
  version: 'stable', // same .vscode-test cache as the smoke test
  workspaceFolder: 'test/fixtures/basic',
  // Other decoration providers registered after ours would take the color slot.
  launchArgs: ['--disable-extensions'],
  mocha: { ui: 'bdd' }, // test-cli defaults to tdd; the unit tests use bdd
});

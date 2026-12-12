import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tsxCli = path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

// Passed as argv, not through cmd.exe. Quoted globs in an npm script stay
// literal on Windows, so tsx never ignores Vite's *.timestamp-* files and
// restarts forever.
const ignore = [
  'src/index/**',
  'dist/**',
  'vendor/**',
  'src/dev-template/**',
  'src/spec-template/**',
  'src/canvas-template/**',
  'src/html-template/**',
  '**/*.timestamp-*',
  '**/*.timestamp-*.mjs',
  'vite.config.ts.timestamp-*',
];

const child = spawn(process.execPath, [
  tsxCli,
  'watch',
  ...ignore.flatMap((pattern) => ['--ignore', pattern]),
  'src/server/cli.ts',
  '--',
  '--dev',
  ...process.argv.slice(2),
], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: process.env,
});

const stop = (signal) => {
  if (child.exitCode === null && !child.killed) child.kill(signal);
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
child.on('exit', (code) => {
  process.exit(code ?? 1);
});

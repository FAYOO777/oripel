import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(
  root,
  process.argv[2] ?? '.output/store-release/sources.zip',
);
const git = (args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' });

if (git(['status', '--porcelain']).trim()) {
  throw new Error('Commit release source changes before creating sources.zip.');
}
const commit = git(['rev-parse', 'HEAD']).trim();
mkdirSync(dirname(output), { recursive: true });
git(['archive', '--format=zip', '--output', output, commit]);
console.log(`${output} (${commit})`);

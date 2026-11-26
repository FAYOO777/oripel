import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const version = process.argv[2]?.trim() ?? '';
if (!/^\d+\.\d+\.\d+$/u.test(version)) {
  console.error('Usage: pnpm version:set <X.Y.Z> (pure numeric SemVer)');
  process.exit(1);
}

const targets = [
  'package.json',
  'apps/extension/package.json',
  'apps/web/package.json',
  'packages/core/package.json',
  'packages/ui/package.json',
];

for (const rel of targets) {
  const full = resolve(process.cwd(), rel);
  const pkg = JSON.parse(readFileSync(full, 'utf8'));
  pkg.version = version;
  writeFileSync(full, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log(`Updated ${rel} -> ${version}`);
}

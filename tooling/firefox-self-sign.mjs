import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const id = 'oripel-self@fayoo777.github.io';
const updateUrl =
  'https://raw.githubusercontent.com/FAYOO777/oripel/main/updates/firefox-self.json';
const updatePath = resolve(root, 'updates/firefox-self.json');
const extensionOutput = '.output/firefox-mv3';
const filter = ['--filter', '@oripel/extension'];
const credentialNames = ['AMO_JWT_ISSUER', 'AMO_JWT_SECRET'];

function readCredentials() {
  const values = credentialNames.map((name) => process.env[name]);
  if (values.every(Boolean)) return values;

  let file = {};
  try {
    file = parseEnv(readFileSync(resolve(root, '.env.amo.local'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error('Cannot read .env.amo.local.', { cause: error });
    }
  }
  return credentialNames.map((name, index) => {
    const value = values[index] || file[name];
    if (!value) {
      throw new Error(`Set ${name} in the environment or in .env.amo.local.`);
    }
    return value;
  });
}

function xpiFiles(directory) {
  return new Map(
    readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.xpi'))
      .map(({ name }) => [
        name,
        statSync(resolve(directory, name), { bigint: true }).ctimeNs,
      ]),
  );
}

function main() {
  let options;
  try {
    ({ values: options } = parseArgs({
      options: {
        version: { type: 'string' },
        tag: { type: 'string' },
        'dry-run': { type: 'boolean' },
      },
    }));
  } catch {
    throw new Error(
      'Usage: pnpm ext:firefox:self [--version X.Y.Z[.N]] [--tag TAG] [--dry-run]',
    );
  }

  const version =
    options.version ??
    JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;
  if (
    typeof version !== 'string' ||
    !/^\d+\.\d+\.\d+(\.\d+)?$/u.test(version)
  ) {
    throw new Error('Firefox self-hosted version must be X.Y.Z or X.Y.Z.N.');
  }
  const tag = options.tag ?? `v${version}`;
  if (!tag.trim() || tag === '.' || tag === '..') {
    throw new Error('Provide a valid GitHub Release tag.');
  }
  if (process.env.ORIPEL_RELEASE === '1') {
    throw new Error(
      'Unset ORIPEL_RELEASE before building a self-hosted package.',
    );
  }

  const dryRun = options['dry-run'];
  const [issuer, secret] = dryRun ? [] : readCredentials();
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !credentialNames.includes(name) && !name.startsWith('WEB_EXT_'),
    ),
  );
  const build = spawnSync('pnpm', [...filter, 'build:firefox'], {
    cwd: root,
    env: {
      ...env,
      ORIPEL_FIREFOX_SELF: '1',
      ORIPEL_FIREFOX_SELF_VERSION: version,
    },
    stdio: 'inherit',
  });
  if (build.status !== 0) throw new Error('Firefox self-hosted build failed.');

  const manifest = JSON.parse(
    readFileSync(
      resolve(root, 'apps/extension', extensionOutput, 'manifest.json'),
      'utf8',
    ),
  );
  const gecko = manifest.browser_specific_settings?.gecko;
  if (
    gecko?.id !== id ||
    gecko.update_url !== updateUrl ||
    manifest.version !== version
  ) {
    throw new Error(
      'Firefox self-hosted manifest ID, update URL or version does not match.',
    );
  }
  console.log('Verified Firefox self-hosted manifest:', {
    id,
    updateUrl,
    version,
  });
  if (dryRun) return;

  const updateManifest = JSON.parse(readFileSync(updatePath, 'utf8'));
  const addon = updateManifest.addons?.[id];
  if (!Array.isArray(addon?.updates)) {
    throw new Error(
      'Missing add-on updates array in updates/firefox-self.json.',
    );
  }

  const artifacts = `.output/firefox-self/${version}`;
  const directory = resolve(root, artifacts);
  mkdirSync(directory, { recursive: true });
  const before = xpiFiles(directory);
  console.log('Submitting the build to AMO for Unlisted signing...');
  const sign = spawnSync(
    'pnpm',
    [
      ...filter,
      'exec',
      'web-ext',
      'sign',
      '--channel=unlisted',
      '--no-config-discovery',
      '--source-dir',
      extensionOutput,
      '--artifacts-dir',
      `../../${artifacts}`,
    ],
    {
      cwd: root,
      env: { ...env, WEB_EXT_API_KEY: issuer, WEB_EXT_API_SECRET: secret },
      // Signing subprocess output may contain sensitive data.
      stdio: 'ignore',
    },
  );
  if (sign.status !== 0) {
    throw new Error(
      `AMO signing failed (${sign.error?.code ?? sign.signal ?? sign.status}). Check the AMO developer dashboard for submission status.`,
    );
  }

  const signed = [...xpiFiles(directory)].filter(
    ([name, time]) => before.get(name) !== time,
  );
  if (signed.length !== 1) {
    throw new Error('Expected exactly one signed XPI from this web-ext run.');
  }
  const [signedName] = signed[0];
  const filename = `oripel-self-${version}-firefox.xpi`;
  const xpi = resolve(directory, filename);
  if (signedName !== filename)
    copyFileSync(resolve(directory, signedName), xpi);
  const hash = `sha256:${createHash('sha256').update(readFileSync(xpi)).digest('hex')}`;

  addon.updates = addon.updates.filter((update) => update.version !== version);
  addon.updates.push({
    version,
    update_link: `https://github.com/FAYOO777/oripel/releases/download/${encodeURIComponent(tag)}/${filename}`,
    update_hash: hash,
    applications: { gecko: { strict_min_version: '140.0' } },
  });
  const temporary = `${updatePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(updateManifest, null, 2) + '\n');
    renameSync(temporary, updatePath);
  } finally {
    rmSync(temporary, { force: true });
  }

  console.log(xpi);
  console.log(hash);
  console.log(`1. Upload ${filename} to the GitHub Release for ${tag}.`);
  console.log('2. Commit and push updates/firefox-self.json to main.');
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

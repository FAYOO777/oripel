import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserTargets, inspectEnvironment } from './preflight.mjs';

function fixture(changes = {}) {
  const calls = [];
  const options = {
    env: { PATH: '/tools' },
    uid: 0,
    gid: 0,
    platform: 'linux',
    executable: () => true,
    browserPath: (name) => `/cache/${name}`,
    run: (file, args, settings) => {
      calls.push({ file, args });
      assert.equal(settings.timeout, 10_000);
      if (file === '/tools/id') {
        if (args.at(-1) === 'absent') throw Error('No such user');
        if (args[0] === '-u') return args.at(-1) === 'root' ? '0' : '1000';
        if (args[0] === '-g') return '1000';
        return 'scout';
      }
      if (file === '/tools/ldd') return 'libc.so.6 => /lib/libc.so.6';
      if (file === '/tools/python3') return '';
      throw Error(`Unexpected command: ${file}`);
    },
    ...changes,
  };
  return {
    calls,
    options,
    check: () => inspectEnvironment(browserTargets(), options),
  };
}

test('root defaults to scout and validates both installed browsers without launching them', () => {
  const { check, calls } = fixture();
  const report = check();
  assert.equal(report.ok, true);
  assert.deepEqual(report.browserUser, {
    name: 'scout',
    uid: 1000,
    gid: 1000,
    source: 'default-scout',
  });
  assert.deepEqual(
    report.browsers.map((browser) => browser.name),
    ['chromium', 'firefox'],
  );
  assert.equal(
    calls.some(({ args }) => args.includes('dev')),
    false,
  );
  assert.ok(
    calls.every(({ file }) =>
      ['/tools/id', '/tools/ldd', '/tools/python3'].includes(file),
    ),
  );
});

test('an explicit existing non-root account takes precedence over scout', () => {
  const report = fixture({
    env: { PATH: '/tools', FFF_E2E_BROWSER_USER: 'tester' },
  }).check();
  assert.equal(report.ok, true);
  assert.equal(report.browserUser.name, 'tester');
  assert.equal(report.browserUser.source, 'override');
});

test('non-root runners retain their identity and do not require setpriv', () => {
  const report = fixture({
    uid: 1000,
    gid: 1000,
    executable: (path) => path !== '/tools/setpriv',
  }).check();
  assert.equal(report.ok, true);
  assert.equal(report.browserUser.source, 'current-user');
  assert.equal(report.tools.setpriv, undefined);
});

test('a non-root runner cannot silently claim to switch users', () => {
  const report = fixture({
    uid: 2000,
    gid: 2000,
    env: { PATH: '/tools', FFF_E2E_BROWSER_USER: 'scout' },
  }).check();
  assert.equal(report.ok, false);
  assert.equal(report.browserUser, null);
  assert.match(
    report.issues.join('\n'),
    /non-root runners can only use their own account/,
  );
});

test('missing accounts, root accounts and blank overrides fail with no fallback', () => {
  for (const user of ['absent', 'root', '   ']) {
    const report = fixture({
      env: { PATH: '/tools', FFF_E2E_BROWSER_USER: user },
    }).check();
    assert.equal(report.ok, false);
    assert.equal(report.browserUser, null);
    assert.match(report.issues.join('\n'), /non-root/);
  }
});

test('all missing tools and browsers are reported together', () => {
  const report = fixture({
    executable: (path) =>
      !['/tools/Xvfb', '/tools/xdotool', '/cache/firefox'].includes(path),
  }).check();
  assert.equal(report.browserUser.name, 'scout');
  assert.equal(report.ok, false);
  assert.equal(report.issues.length, 3);
  assert.match(report.issues.join('\n'), /Xvfb/);
  assert.match(report.issues.join('\n'), /xdotool/);
  assert.match(report.issues.join('\n'), /cached firefox/);
  assert.match(report.guidance, /separate paths/);
});

test('library failures and bounded probe failures are not counted as a ready environment', () => {
  const { options } = fixture();
  const original = options.run;
  options.run = (file, args, settings) => {
    if (file === '/tools/python3') throw Error('missing libX11');
    if (file === '/tools/ldd' && args[0] === '/cache/chromium')
      return 'libgtk.so => not found';
    if (file === '/tools/ldd') throw Error('timeout');
    return original(file, args, settings);
  };
  const report = inspectEnvironment(browserTargets(), options);
  assert.equal(report.ok, false);
  assert.equal(report.issues.length, 3);
  assert.match(report.issues.join('\n'), /libgtk.so.*not found/);
  assert.match(report.issues.join('\n'), /firefox.*timed out/);
  assert.match(report.issues.join('\n'), /libX11/);
});

test('unsupported platforms stop without probing a desktop or running commands', () => {
  const { check, calls } = fixture({ platform: 'darwin' });
  assert.equal(check().ok, false);
  assert.equal(calls.length, 0);
});

test('browser selection does not require an unused browser installation', () => {
  const { options } = fixture({
    executable: (path) => path !== '/cache/firefox',
  });
  assert.equal(
    inspectEnvironment(browserTargets('chromium'), options).ok,
    true,
  );
  assert.throws(() => browserTargets('edge'), /Expected browser target/);
});

test('the real runner stops before builds, output directories or locks when tools are missing', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'fff-preflight-test-'));
  try {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./run.mjs', import.meta.url)), 'chromium'],
      {
        cwd: directory,
        env: { ...process.env, PATH: '' },
        encoding: 'utf8',
        timeout: 20_000,
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /preflight failed before build/);
    assert.match(result.stderr, /Missing executable on PATH: Xvfb/);
    assert.doesNotMatch(result.stdout, /Building production extension/);
    assert.deepEqual(await readdir(directory), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

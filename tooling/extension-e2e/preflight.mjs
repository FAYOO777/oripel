import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { delimiter, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, firefox } from '@playwright/test';

export function browserTargets(target = 'all') {
  if (target === 'all') return ['chromium', 'firefox'];
  if (target === 'chromium' || target === 'firefox') return [target];
  throw Error('Expected browser target: all, chromium or firefox');
}

// Read-only: do not build, copy browsers, create profiles, start displays or
// inspect the user's desktop/session. Dependencies are injectable for tests.
export function inspectEnvironment(
  targets,
  {
    env = process.env,
    uid = process.getuid?.(),
    gid = process.getgid?.(),
    platform = process.platform,
    run = execFileSync,
    executable = (path) => {
      try {
        accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
    browserPath = (name) =>
      (name === 'chromium' ? chromium : firefox).executablePath(),
  } = {},
) {
  const report = {
    backend: 'xvfb',
    ok: false,
    browserUser: null,
    tools: {},
    browsers: [],
    issues: [],
    guidance:
      'Xvfb automation and Scout GNOME desktop acceptance are separate paths. See docs/EXTENSION_E2E.md and docs/SCOUT_DESKTOP.md. Do not install tools, create users, disable the sandbox or switch desktop backends automatically.',
  };
  if (platform !== 'linux') {
    report.issues.push('This isolated Xvfb runner requires Linux.');
    return report;
  }
  const required = [
    'node',
    'pnpm',
    'id',
    'ldd',
    'Xvfb',
    'xauth',
    'xdotool',
    'python3',
  ];
  if (uid === 0) required.push('setpriv');
  for (const name of required) {
    const path = (env.PATH || '')
      .split(delimiter)
      .filter(Boolean)
      .map((directory) => resolve(directory, name))
      .find(executable);
    if (path) report.tools[name] = path;
    else report.issues.push(`Missing executable on PATH: ${name}`);
  }
  const command = (file, args) =>
    run(file, args, {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const override = env.FFF_E2E_BROWSER_USER;
  if (override !== undefined && !override.trim()) {
    report.issues.push(
      'FFF_E2E_BROWSER_USER must name an existing non-root user.',
    );
  } else if (report.tools.id) {
    const root = uid === 0;
    const user = override ?? (root ? 'scout' : undefined);
    try {
      const browserUid = user
        ? Number(command(report.tools.id, ['-u', '--', user]))
        : uid;
      const browserGid = root
        ? Number(command(report.tools.id, ['-g', '--', user]))
        : gid;
      if (!Number.isSafeInteger(browserUid) || browserUid <= 0)
        throw Error('Browser must run as a non-root user');
      if (!Number.isSafeInteger(browserGid) || browserGid < 0)
        throw Error('Invalid browser group');
      if (!root && browserUid !== uid)
        throw Error('A non-root runner cannot switch to another browser user');
      report.browserUser = {
        name: user ?? command(report.tools.id, ['-un']),
        uid: browserUid,
        gid: browserGid,
        source:
          override !== undefined
            ? 'override'
            : root
              ? 'default-scout'
              : 'current-user',
      };
    } catch {
      report.issues.push(
        `Cannot use browser user ${user ?? '(current user)'}. Choose an existing non-root account with FFF_E2E_BROWSER_USER; non-root runners can only use their own account.`,
      );
    }
  }
  for (const name of targets) {
    const source = browserPath(name);
    const browser = { name, executable: source };
    report.browsers.push(browser);
    if (!executable(source)) {
      report.issues.push(`Missing executable for cached ${name}: ${source}`);
      continue;
    }
    if (report.tools.ldd) {
      try {
        const libraries = command(report.tools.ldd, [source]);
        const missing = libraries
          .split('\n')
          .filter((line) => line.includes('not found'));
        if (missing.length)
          report.issues.push(
            `${name} missing shared libraries: ${missing.map((line) => line.trim()).join('; ')}`,
          );
      } catch {
        report.issues.push(
          `Could not check ${name} shared libraries (ldd failed or timed out).`,
        );
      }
    }
  }
  if (report.tools.python3) {
    try {
      command(report.tools.python3, [
        '-c',
        'import ctypes; ctypes.CDLL("libX11.so.6")',
      ]);
    } catch {
      report.issues.push(
        'Native X11 capture unavailable: python3 could not load libX11.so.6.',
      );
    }
  }
  report.ok = report.issues.length === 0;
  return report;
}

export function requireEnvironment(targets) {
  const report = inspectEnvironment(targets);
  if (!report.ok)
    throw Error(
      `Extension E2E preflight failed before build or browser startup:\n${JSON.stringify(report, null, 2)}`,
    );
  return report;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const report = inspectEnvironment(browserTargets(process.argv[2]));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

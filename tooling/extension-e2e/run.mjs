import * as fs from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepareRuntime, launchDriver, bounded } from './runtime.mjs';
import { smoke, verifyRestart } from './smoke.mjs';

const target = process.argv[2] || 'all';
if (!['all', 'chromium', 'firefox'].includes(target))
  throw Error(
    'Usage: node tooling/extension-e2e/run.mjs [all|chromium|firefox]',
  );
const batch = new Date().toISOString().replaceAll(/[:.]/g, '-');
const output = resolve('.output/e2e', batch);
await fs.mkdir(output, { recursive: true });
// Refuse concurrent smoke runs in this checkout. Do not touch other services.
const lockPath = resolve('.output/e2e/.run-lock');
let lock;
try {
  lock = await fs.open(lockPath, 'wx');
} catch {
  throw Error(
    `Extension E2E lock exists: ${lockPath}. Check its PID before removing a stale lock.`,
  );
}
await lock.writeFile(String(process.pid));
const report = {
  batch,
  head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  startedAt: new Date().toISOString(),
  scope:
    'real headed extensions, isolated profiles, serial; simulated model responses only',
  limitations: [
    'No signed-store install or optional bookmarks prompt test. Firefox authenticationInfo consent covered only in the cached build with synthetic data.',
    'No live DeepSeek connection. Fake key seeded using native storage; model fetch simulated in page.',
    'Firefox temporary addon reinstalled on restart with keepStorageOnUninstall/keepUuidOnUninstall in test profile only.',
    'Firefox clicks use X11 trusted input; text uses RDP DOM input events. No Firefox Playwright trace; native screenshots and action log instead.',
    'No real IME, Zen/Nightly, full feature matrix or multistep execution coverage.',
  ],
  browsers: [],
};
const save = () =>
  fs.writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
try {
  for (const name of target === 'all' ? ['chromium', 'firefox'] : [target]) {
    const directory = join(output, name);
    await fs.mkdir(directory);
    const result = { browser: name, passed: false, checks: [] };
    report.browsers.push(result);
    let runtime, driver;
    const record = (check, details) => {
      result.checks.push({ check, passed: true, ...details });
      console.log(`[${name}] PASS ${check}`);
    };
    try {
      console.log(`[${name}] Building production extension`);
      const buildLog = await fs.open(join(directory, 'build.log'), 'w');
      try {
        execFileSync(
          'pnpm',
          [
            '--filter',
            '@fff/extension',
            `build:${name === 'chromium' ? 'chromium' : 'firefox'}`,
          ],
          {
            stdio: ['ignore', buildLog.fd, buildLog.fd],
            timeout: 120_000,
          },
        );
      } finally {
        await buildLog.close();
      }
      const extension = resolve(
        'apps/extension/.output',
        name === 'chromium' ? 'chrome-mv3' : 'firefox-mv3',
      );
      const manifest = JSON.parse(
        await fs.readFile(join(extension, 'manifest.json'), 'utf8'),
      );
      await fs.writeFile(
        join(directory, 'manifest.json'),
        JSON.stringify(manifest, null, 2),
      );
      runtime = await prepareRuntime(
        name,
        extension,
        join(directory, 'environment.log'),
      );
      result.environment = {
        version: runtime.version,
        browserUid: runtime.uid,
        headless: false,
        chromiumSandbox: name === 'chromium',
      };
      const attach = (d) => {
        for (const method of [
          'click',
          'fill',
          'newTab',
          'reload',
          'screenshot',
        ]) {
          const original = d[method];
          if (!original) continue;
          d[method] = async (...args) => {
            await fs.appendFile(
              join(directory, 'actions.log'),
              `${new Date().toISOString()} ${method} ${JSON.stringify(args)}\n`,
            );
            return original(...args);
          };
        }
        const evaluate = d.evaluate;
        d.evaluate = async (expression) => {
          // Expressions contain synthetic fixture data only. Keep native API
          // and RDP failures reviewable without logging any browser profile.
          await fs.appendFile(
            join(directory, 'actions.log'),
            `${new Date().toISOString()} ${expression}\n`,
          );
          return evaluate(expression);
        };
        return d;
      };
      driver = attach(await launchDriver(name, runtime, directory, 'smoke'));
      result.extension = { ...driver.evidence };
      delete result.extension.collectErrors;
      const persisted = await bounded(
        smoke(driver, directory, record),
        `${name} smoke`,
        150_000,
      );
      result.extension = { ...driver.evidence };
      delete result.extension.collectErrors;
      await driver.close();
      driver = undefined;
      driver = attach(await launchDriver(name, runtime, directory, 'restart'));
      await bounded(
        verifyRestart(driver, persisted, directory, record),
        `${name} restart`,
        45_000,
      );
      result.passed = true;
    } catch (error) {
      result.error = String(error.stack || error);
      console.error(`[${name}] FAIL ${result.error}`);
      await fs.writeFile(join(directory, 'failure.txt'), result.error);
      if (driver) {
        try {
          await driver.screenshot(join(directory, 'failure.png'));
        } catch (e) {
          result.screenshotError = String(e);
        }
        try {
          await fs.writeFile(
            join(directory, 'failure-dom.txt'),
            String(await driver.evaluate('document.documentElement.outerHTML')),
          );
        } catch {
          /* browser may already have exited */
        }
      }
    } finally {
      try {
        await driver?.close();
      } catch (error) {
        result.passed = false;
        result.closeError = String(error);
      }
      try {
        await runtime?.close();
      } catch (error) {
        result.passed = false;
        result.cleanupError = String(error);
      }
      await save();
    }
  }
} finally {
  report.finishedAt = new Date().toISOString();
  report.passed =
    report.browsers.length > 0 && report.browsers.every((r) => r.passed);
  await save();
  await lock.close();
  await fs.unlink(lockPath);
}
console.log(`Report: ${join(output, 'report.json')}`);
if (!report.passed) process.exitCode = 1;

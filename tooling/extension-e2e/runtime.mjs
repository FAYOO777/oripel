/* global document, window */
import { chromium, firefox } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, basename } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { chromeInspector } from './firefox-chrome.mjs';

export const delay = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, label, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (!(await fn())) {
    if (Date.now() >= end) throw Error(`Timed out: ${label}`);
    await delay(80);
  }
}
export async function bounded(promise, label, timeout = 15_000) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(`Timed out: ${label}`)), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";

// Root coordinates files only. Browser processes drop to an existing user, with
// a private HOME/profile and copied binaries; /root permissions stay untouched.
export async function prepareRuntime(name, extension, logPath) {
  const dir = await fs.mkdtemp(join(tmpdir(), 'fff-extension-e2e-'));
  let display;
  const log = await fs.open(logPath, 'a');
  try {
    const root = process.getuid() === 0;
    const user = root ? process.env.FFF_E2E_BROWSER_USER || 'dev' : undefined;
    const uid = root
      ? Number(execFileSync('id', ['-u', user], { encoding: 'utf8' }).trim())
      : process.getuid();
    const gid = root
      ? Number(execFileSync('id', ['-g', user], { encoding: 'utf8' }).trim())
      : process.getgid();
    assert.ok(uid > 0, 'Browser must run as a non-root user');
    await fs.chown(dir, uid, gid);
    const source = (name === 'chromium' ? chromium : firefox).executablePath();
    const binaryDir = join(dir, 'browser');
    await fs.cp(dirname(source), binaryDir, { recursive: true });
    const binary = join(binaryDir, basename(source));
    const dependencyCheck = execFileSync('ldd', [binary], { encoding: 'utf8' });
    assert.ok(!dependencyCheck.includes('not found'), dependencyCheck);
    const version = execFileSync(binary, ['--version'], {
      encoding: 'utf8',
      timeout: 10_000,
    }).trim();
    await log.write(
      `${version}\nBrowser uid=${uid}, ${name === 'chromium' ? 'Chromium sandbox enabled' : 'Firefox default sandbox'}; binary=${source}\n${dependencyCheck}\n`,
    );
    const profile = join(dir, 'profile');
    const home = join(dir, 'home');
    const copiedExtension = join(dir, 'extension');
    for (const d of [profile, home]) {
      await fs.mkdir(d);
      await fs.chown(d, uid, gid);
    }
    await fs.cp(extension, copiedExtension, { recursive: true });
    // A separate X server for each browser, local Unix socket only. No shared
    // display or xhost/global graphics changes. Xauthority remains private.
    const auth = join(dir, 'Xauthority');
    await fs.writeFile(auth, '');
    const displayNumber = randomInt(1000, 30000);
    execFileSync('xauth', [
      '-f',
      auth,
      'add',
      `:${displayNumber}`,
      '.',
      randomBytes(16).toString('hex'),
    ]);
    await fs.chown(auth, uid, gid);
    await fs.chmod(auth, 0o600);
    display = spawn(
      'Xvfb',
      [
        `:${displayNumber}`,
        '-screen',
        '0',
        '1440x1000x24',
        '-nolisten',
        'tcp',
        '-auth',
        auth,
      ],
      {
        stdio: ['ignore', log.fd, log.fd],
      },
    );
    let displayError;
    display.once('error', (error) => {
      displayError = error;
    });
    await until(async () => {
      if (displayError) throw displayError;
      if (display.exitCode !== null)
        throw Error(`Xvfb exited ${display.exitCode}`);
      return fs.stat(`/tmp/.X11-unix/X${displayNumber}`).then(
        () => true,
        () => false,
      );
    }, 'Xvfb startup');
    let executablePath = binary;
    if (root) {
      executablePath = join(dir, 'launch-browser');
      await fs.writeFile(
        executablePath,
        `#!/bin/sh\nexec /usr/bin/setpriv --reuid=${uid} --regid=${gid} --init-groups ${quote(binary)} "$@"\n`,
        { mode: 0o755 },
      );
    }
    const env = {
      PATH: process.env.PATH,
      LANG: 'C.UTF-8',
      HOME: home,
      DISPLAY: `:${displayNumber}`,
      XAUTHORITY: auth,
      XDG_CACHE_HOME: join(home, '.cache'),
      XDG_CONFIG_HOME: join(home, '.config'),
    };
    return {
      dir,
      profile,
      extension: copiedExtension,
      executablePath,
      env,
      uid,
      version,
      async close() {
        if (display.exitCode === null) {
          display.kill('SIGTERM');
          await bounded(
            new Promise((r) => display.once('exit', r)),
            'Xvfb close',
            5000,
          );
        }
        await log.close();
        await fs.rm(dir, { recursive: true, force: true });
      },
    };
  } catch (error) {
    display?.kill('SIGTERM');
    await log.close();
    await fs.rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function freePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}

export async function launchDriver(name, runtime, output, phase) {
  const options = {
    executablePath: runtime.executablePath,
    env: runtime.env,
    headless: false,
    viewport: { width: 1440, height: 900 },
    timeout: 25_000,
  };
  let context, remote;
  try {
    let evaluate, newTab, reload, screenshot, source, evidence, click, fill;
    const errors = [];
    if (name === 'chromium') {
      context = await chromium.launchPersistentContext(runtime.profile, {
        ...options,
        chromiumSandbox: true,
        channel: 'chromium',
        args: [
          `--disable-extensions-except=${runtime.extension}`,
          `--load-extension=${runtime.extension}`,
        ],
      });
      await context.tracing.start({
        screenshots: true,
        snapshots: true,
        sources: true,
      });
      const worker =
        context.serviceWorkers()[0] ||
        (await context.waitForEvent('serviceworker', { timeout: 15_000 }));
      assert.match(
        worker.url(),
        /^chrome-extension:\/\/[^/]+\/background\.js$/,
      );
      const identity = await worker.evaluate(() => ({
        id: globalThis.chrome.runtime.id,
        manifest: globalThis.chrome.runtime.getManifest(),
        url: globalThis.chrome.runtime.getURL('newtab.html'),
      }));
      assert.equal(identity.manifest.manifest_version, 3);
      assert.ok(identity.manifest.background.service_worker);
      source = identity.url;
      evidence = {
        ...identity,
        worker: worker.url(),
        driver: 'Playwright persistent context',
      };
      let page;
      context.on('page', (p) =>
        p.on('pageerror', (e) => errors.push(String(e))),
      );
      newTab = async () => {
        page = await context.newPage();
        // Ask the browser for its new-tab page, never navigate directly to source.
        await page.goto('chrome://newtab/');
      };
      evaluate = (expression) => page.evaluate(expression);
      click = (label, role) =>
        page.getByRole(role, { name: label, exact: true }).click();
      fill = (selector, value) => page.locator(selector).fill(value);
      reload = () => page.reload();
      screenshot = (path) => page.screenshot({ path });
      // Deny all external traffic from pages; model response is installed later.
      await context.route(/^https?:\/\//, (route) =>
        route.abort('blockedbyclient'),
      );
    } else {
      const port = await freePort();
      context = await firefox.launchPersistentContext(runtime.profile, {
        ...options,
        args: ['-start-debugger-server', String(port)],
        firefoxUserPrefs: {
          'devtools.debugger.remote-enabled': true,
          'devtools.debugger.prompt-connection': false,
          'devtools.debugger.force-local': true,
          'devtools.chrome.enabled': true,
          'extensions.webextensions.keepStorageOnUninstall': true,
          'extensions.webextensions.keepUuidOnUninstall': true,
        },
      });
      const req = createRequire(resolve('apps/extension/package.json'));
      const module = await import(
        pathToFileURL(
          resolve(dirname(req.resolve('web-ext')), 'lib/firefox/remote.js'),
        ).href
      );
      remote = await module.connectWithMaxRetries({ port, maxRetries: 10 });
      const request = async (message) => {
        try {
          return await bounded(
            remote.client.request(message),
            `Firefox RDP ${message.type || message}`,
          );
        } catch (error) {
          throw Error(
            `Firefox RDP ${message.type || message}: ${error instanceof Error ? error.message : JSON.stringify(error)}`,
            { cause: error },
          );
        }
      };
      await request('listTabs');
      await bounded(
        remote.installTemporaryAddon(runtime.extension, false),
        'temporary addon install',
      );
      const addon = await remote.getInstalledAddon('fff-start@local.invalid');
      const chrome = await chromeInspector(remote, request, {
        bounded,
        delay,
        until,
      });
      let consentHandled = false;
      assert.equal(addon.temporarilyInstalled, true);
      assert.equal(addon.name, 'FFF Start');
      source = new URL('newtab.html', addon.manifestURL).href;
      evidence = {
        ...addon,
        driver: 'Playwright launch + existing Mozilla web-ext RDP',
      };
      const { tabs } = await request('listTabs');
      let descriptor = tabs[0].actor;
      const consoles = new Set();
      remote.client.on('e2e-page-error', (error) => {
        if (!error.warning && !error.info) errors.push(JSON.stringify(error));
      });
      const target = async () => {
        const frame = (await request({ to: descriptor, type: 'getTarget' }))
          .frame;
        if (!consoles.has(frame.consoleActor)) {
          await request({
            to: frame.consoleActor,
            type: 'startListeners',
            listeners: ['PageError'],
          });
          consoles.add(frame.consoleActor);
        }
        return frame;
      };
      evaluate = async (expression) => {
        const frame = await target();
        const { evalResult } = await request({
          to: frame.webExtensionInspectedWindowActor,
          type: 'eval',
          webExtensionCallerInfo: { addonId: addon.id, url: addon.manifestURL },
          expression,
          options: {},
        });
        if (evalResult.exceptionInfo)
          throw Error(JSON.stringify(evalResult.exceptionInfo));
        return evalResult.value;
      };
      click = async (label) => {
        const point = await evaluate(
          `(${((label) => {
            const buttons = [...document.querySelectorAll('button')].filter(
              (b) =>
                (b.getAttribute('aria-label') || b.textContent.trim()) ===
                  label &&
                b.getClientRects().length &&
                !b.closest('[inert]'),
            );
            if (buttons.length !== 1 || buttons[0].disabled)
              throw Error(`Expected one enabled control: ${label}`);
            buttons[0].scrollIntoView({ block: 'nearest' });
            const rect = buttons[0].getBoundingClientRect();
            return {
              x: Math.round(window.mozInnerScreenX + rect.x + rect.width / 2),
              y: Math.round(window.mozInnerScreenY + rect.y + rect.height / 2),
            };
          }).toString()})(${JSON.stringify(label)})`,
        );
        execFileSync(
          'xdotool',
          ['mousemove', String(point.x), String(point.y), 'click', '1'],
          { env: runtime.env, timeout: 5000 },
        );
        if (label === '发送请求' && !consentHandled) {
          await chrome.approveAuthentication(output, runtime.env);
          consentHandled = true;
          evidence.authenticationConsent =
            'native prompt accepted via X11 click with fake key and simulated fetch';
        }
      };
      newTab = async () => {
        // Firefox's about:newtab is its built-in document. Bootstrap the addon
        // only to invoke tabs.create without a URL, then inspect the new tab.
        await request({
          to: descriptor,
          type: 'navigateTo',
          url: source,
          waitForLoad: false,
        });
        await until(async () => {
          const { tabs } = await request('listTabs');
          return tabs.some(
            (tab) => tab.actor === descriptor && tab.url === source,
          );
        }, 'Firefox addon bootstrap');
        await evaluate('browser.tabs.create({active:true}); true');
        const bootstrap = descriptor;
        await until(async () => {
          const { tabs } = await request('listTabs');
          const created = tabs.find(
            (tab) =>
              tab.actor !== bootstrap && tab.selected && tab.url === source,
          );
          if (!created) return false;
          descriptor = created.actor;
          return true;
        }, 'Firefox native tabs.create() new-tab override');
        evidence.newTabEntry =
          'native tabs.create({active:true}) without URL, from addon bootstrap';
      };
      reload = async () => {
        await evaluate(
          'window.__e2eReloading=true; setTimeout(()=>location.reload(), 0); true',
        );
        await until(
          () =>
            evaluate(
              '!window.__e2eReloading && document.readyState === "complete"',
            ),
          'Firefox fresh document',
        );
      };
      screenshot = async (path) => {
        const { screenshotActor } = await request({
          to: 'root',
          type: 'getRoot',
        });
        const frame = await target();
        const { value } = await request({
          to: screenshotActor,
          type: 'capture',
          args: {
            browsingContextID: frame.browsingContextID,
            fullpage: false,
            clipboard: false,
            file: false,
            dpr: '1',
            snapshotScale: 1,
            disableFlash: true,
          },
        });
        assert.ok(
          value.data?.startsWith('data:image/png;base64,'),
          `Firefox screenshot must contain PNG data: ${JSON.stringify(value).slice(0, 500)}`,
        );
        await fs.writeFile(
          path,
          Buffer.from(value.data.split(',')[1], 'base64'),
        );
      };
      // Startup errors are collected from Firefox's actual console, including
      // errors before test-side listeners are installed.
      evidence.collectErrors = async () => {
        const frame = await target();
        const response = await request({
          to: frame.consoleActor,
          type: 'getCachedMessages',
          messageTypes: ['PageError'],
        });
        assert.ok(
          Array.isArray(response.messages),
          'Firefox cached console messages must be available',
        );
        errors.push(
          ...response.messages
            .map((m) => m.pageError)
            .filter((m) => m && !m.warning && !m.info)
            .map((m) => JSON.stringify(m)),
        );
      };
    }
    return {
      context,
      click,
      fill,
      evaluate,
      newTab,
      reload,
      screenshot,
      source,
      evidence,
      errors,
      async close() {
        try {
          if (name === 'chromium')
            await context.tracing.stop({
              path: join(output, `${phase}-trace.zip`),
            });
        } finally {
          remote?.disconnect();
          await bounded(context.close(), 'browser close', 15_000);
        }
      },
    };
  } catch (error) {
    remote?.disconnect();
    await context?.close();
    throw error;
  }
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const VALID_PROFILES = ['flash-off', 'pro-off', 'flash-plan-thinking'];

function expandHome(target) {
  if (target === '~') return os.homedir();
  if (target.startsWith('~/')) return path.join(os.homedir(), target.slice(2));
  return target;
}

function splitList(items) {
  if (!items?.length) return undefined;
  const values = items
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean);
  return values.length ? values : undefined;
}

const { values } = parseArgs({
  options: {
    replay: { type: 'string' },
    requests: { type: 'boolean' },
    live: { type: 'boolean' },
    'key-file': { type: 'string' },
    profile: { type: 'string', multiple: true },
    'all-profiles': { type: 'boolean' },
    case: { type: 'string', multiple: true },
  },
});

if (values.live && values.replay) {
  process.stderr.write('Cannot combine --live with --replay.\n');
  process.exit(1);
}

let apiKey = '';
if (values.live) {
  const keyFile = expandHome(
    values['key-file'] ||
      process.env.ORIPEL_DEV_DEEPSEEK_KEY_FILE ||
      '~/.config/oripel/dev-deepseek.key',
  );
  try {
    apiKey = (await readFile(keyFile, 'utf8')).trim();
  } catch {
    process.stderr.write(`Failed to read DeepSeek key file: ${keyFile}\n`);
    process.exit(1);
  }
  if (!apiKey) {
    process.stderr.write(`DeepSeek key file is empty: ${keyFile}\n`);
    process.exit(1);
  }
}

const requestedProfiles = values['all-profiles']
  ? VALID_PROFILES
  : splitList(values.profile);
if (requestedProfiles?.some((p) => !VALID_PROFILES.includes(p))) {
  process.stderr.write(
    `Unknown profile. Valid profiles: ${VALID_PROFILES.join(', ')}\n`,
  );
  process.exit(1);
}
const caseIds = splitList(values.case);

const replay = values.replay
  ? JSON.parse(await readFile(values.replay, 'utf8'))
  : undefined;
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
});
try {
  const { evaluate } = await server.ssrLoadModule(
    '/tooling/ai-evaluation/evaluate.ts',
  );
  const report = await evaluate(
    replay,
    values.requests,
    values.live
      ? {
          live: { apiKey },
          ...(requestedProfiles ? { profiles: requestedProfiles } : {}),
          ...(caseIds ? { caseIds } : {}),
        }
      : {
          ...(requestedProfiles ? { profiles: requestedProfiles } : {}),
          ...(caseIds ? { caseIds } : {}),
        },
  );
  if (values.live) {
    const { captures, ...cleanReport } = report;
    const stamp = new Date().toISOString().replaceAll(':', '-');
    const outDir = path.join(process.cwd(), '.output', 'ai-eval', stamp);
    await mkdir(outDir, { recursive: true });
    const capturesPath = path.join(outDir, 'captures.json');
    const reportPath = path.join(outDir, 'report.json');
    const capturesText = JSON.stringify(captures ?? {}, null, 2) + '\n';
    const reportText = JSON.stringify(cleanReport, null, 2) + '\n';
    if (capturesText.includes(apiKey) || reportText.includes(apiKey)) {
      throw new Error('Refusing to write output containing API key');
    }
    await writeFile(capturesPath, capturesText, 'utf8');
    await writeFile(reportPath, reportText, 'utf8');
    const passed = cleanReport.results.filter((r) => r.pass).length;
    const failed = cleanReport.results.filter((r) => !r.pass);
    const totalMs = cleanReport.results.reduce(
      (sum, r) => sum + (r.elapsedMs ?? 0),
      0,
    );
    const totalUsd = cleanReport.results.reduce(
      (sum, r) => sum + (r.estimatedUsd ?? 0),
      0,
    );
    process.stdout.write(
      [
        `Live DeepSeek evaluation complete: ${passed}/${cleanReport.results.length} passed, ${failed.length} failed`,
        ...(failed.length
          ? [
              `Failed: ${failed.map((r) => `${r.id} (${r.outcome})`).join(', ')}`,
            ]
          : []),
        `Elapsed: ${totalMs} ms | Estimated cost: $${totalUsd.toFixed(6)}`,
        `Captures: ${capturesPath}`,
        `Report:   ${reportPath}`,
      ].join('\n') + '\n',
    );
    if (failed.length) process.exitCode = 1;
  } else {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    if (!replay) {
      const cases = report.results.filter(({ id }) => !id.includes('/probe-'));
      const guards = report.results.filter(({ id }) => id.includes('/probe-'));
      if (
        !cases.every(({ pass }) => pass) ||
        !guards.every(
          ({ pass, id, outcome }) =>
            !pass &&
            outcome ===
              (id.includes('guessed-')
                ? 'clarify'
                : id.includes('timeout')
                  ? 'timeout'
                  : id.includes('tool-less')
                    ? 'transport-or-schema'
                    : 'plan'),
        )
      )
        process.exitCode = 1;
    }
  }
} finally {
  await server.close();
}

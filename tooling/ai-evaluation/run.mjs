import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const { values } = parseArgs({
  options: { replay: { type: 'string' }, requests: { type: 'boolean' } },
});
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
  const report = await evaluate(replay, values.requests);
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
} finally {
  await server.close();
}

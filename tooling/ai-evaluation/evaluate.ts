import {
  createAiService,
  AI_ENDPOINT,
  type AiIntent,
} from '../../packages/core/src/ai';
import {
  PlanningConversation,
  buildCatalogContext,
  inspectDraft,
  mayShareQuery,
} from '../../packages/core/src/ai-discussion';
import { compileDraft } from '../../packages/core/src/ai-plan';
import { includesRequestUrl } from '../../packages/core/src/ai-request-urls';
import { buildSettingsContext } from '../../packages/core/src/ai-settings';
import { parsePreferences } from '../../packages/core/src/preferences';
import { cases, probes } from './cases';

const variants = {
  'flash-off': {
    model: 'deepseek-flash',
    thinking: false,
    rate: { input: 0.3, output: 1.2 },
  },
  'pro-off': {
    model: 'deepseek-v4-pro',
    thinking: false,
    rate: { input: 1.32, output: 3.96 },
  },
  'flash-plan-thinking': {
    model: 'deepseek-flash',
    thinking: true,
    rate: { input: 0.3, output: 1.2 },
  },
} as const;
export type Variant = keyof typeof variants;
type Capture = {
  body?: unknown;
  status?: number;
  elapsedMs?: number;
  timeout?: boolean;
};
export type Replay = Record<string, Capture>;
export interface EvaluateOptions {
  live?: {
    apiKey: string;
    fetchImpl?: typeof fetch;
  };
  profiles?: readonly Variant[];
  caseIds?: readonly string[];
}
const evaluatedPreferences = parsePreferences(
  JSON.stringify({
    navigation: {
      catalog: {
        categories: [
          { id: 'tools', name: '工具区', order: 0 },
          { id: 'briefs', name: '简报区', order: 1 },
        ],
        sites: [
          {
            id: 'tools-paper',
            name: '晨报',
            category: 'tools',
            url: 'https://tools-paper.example.invalid/',
            order: 0,
          },
          {
            id: 'briefs-paper',
            name: '晨报',
            category: 'briefs',
            url: 'https://briefs-paper.example.invalid/',
            order: 0,
          },
        ],
      },
    },
  }),
);
const data = {
  navigation: evaluatedPreferences.navigation,
  bookmarks: [],
  ready: true,
  preferences: evaluatedPreferences,
};
const localKey = 'offline-evaluation-placeholder';
const matches = (actual: AiIntent, expected: Partial<AiIntent>) =>
  Object.entries(expected).every(
    ([key, value]) => actual[key as keyof AiIntent] === value,
  );
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

function sanitizeLiveBody(body: unknown, apiKey: string): unknown {
  if (typeof body === 'string') return body.replaceAll(apiKey, '[REDACTED]');
  if (!body || typeof body !== 'object') return body;
  const clone = structuredClone(body) as {
    choices?: { message?: { reasoning_content?: unknown } }[];
  };
  if (Array.isArray(clone.choices)) {
    for (const choice of clone.choices) {
      if (choice?.message && 'reasoning_content' in choice.message)
        delete choice.message.reasoning_content;
    }
  }
  const serialized = JSON.stringify(clone);
  if (serialized.includes(apiKey))
    return JSON.parse(serialized.replaceAll(apiKey, '[REDACTED]'));
  return clone;
}

export async function evaluate(
  replay?: Replay,
  emitRequests = false,
  options?: EvaluateOptions,
) {
  const results = [];
  const requests: Record<string, unknown> = {};
  const captures: Replay = {};
  const live = options?.live;
  const originalFetch = globalThis.fetch;
  const selectedVariants = (
    options?.profiles?.length
      ? options.profiles
      : live
        ? (['flash-off'] as const)
        : (Object.keys(variants) as Variant[])
  ).map((name) => [name, variants[name]] as const);
  const caseFilter = options?.caseIds?.length ? new Set(options.caseIds) : null;
  try {
    for (const [name, variant] of selectedVariants) {
      const baseScenarios = replay || live ? cases : [...cases, ...probes];
      const scenarios = caseFilter
        ? baseScenarios.filter((s) => caseFilter.has(s.id))
        : baseScenarios;
      for (const scenario of scenarios) {
        const planning = new PlanningConversation();
        const service = createAiService({
          read: async () => (live ? live.apiKey : localKey),
          save: async () => {},
          remove: async () => {},
          subscribe: () => () => {},
        });
        for (const [index, turn] of scenario.turns.entries()) {
          const id = `${name}/${scenario.id}/${index + 1}`;
          const capture = replay?.[id];
          const timedOut = capture?.timeout || scenario.id === 'probe-timeout';
          const missingCapture = Boolean(replay && !capture);
          if (missingCapture && !emitRequests) {
            results.push({ id, outcome: 'missing-capture', pass: false });
            break;
          }
          let inputTokens: number | undefined;
          let outputTokens: number | undefined;
          let responseModel: string | undefined;
          let elapsedMs: number | undefined = count(capture?.elapsedMs);
          let sent = false;
          globalThis.fetch = async (endpoint, init) => {
            if (endpoint !== AI_ENDPOINT || !init?.signal)
              throw new Error('Unexpected evaluation transport');
            const body = JSON.parse(String(init.body));
            const tool = body.tools[0].function.name;
            body.model = variant.model;
            body.thinking = { type: variant.thinking ? 'enabled' : 'disabled' };
            if (variant.thinking) {
              body.tool_choice = 'auto';
              delete body.temperature;
            }
            if (emitRequests) requests[id] = body;
            sent = true;
            if (live) {
              const started = performance.now();
              const transport = live.fetchImpl ?? originalFetch;
              try {
                const upstream = await transport(AI_ENDPOINT, {
                  ...init,
                  body: JSON.stringify(body),
                });
                const rawText = await upstream.text();
                elapsedMs = Math.round(performance.now() - started);
                let parsedBody: unknown = rawText;
                try {
                  parsedBody = JSON.parse(rawText);
                } catch {
                  /* Keep non-JSON text for capture diagnostics. */
                }
                const sanitized = sanitizeLiveBody(parsedBody, live.apiKey);
                captures[id] = {
                  body: sanitized,
                  status: upstream.status,
                  elapsedMs,
                };
                if (sanitized && typeof sanitized === 'object') {
                  const envelope = sanitized as {
                    model?: unknown;
                    usage?: {
                      prompt_tokens?: unknown;
                      completion_tokens?: unknown;
                    };
                  };
                  if (
                    typeof envelope.model === 'string' &&
                    /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u.test(envelope.model)
                  )
                    responseModel = envelope.model;
                  inputTokens = count(envelope.usage?.prompt_tokens);
                  outputTokens = count(envelope.usage?.completion_tokens);
                }
                return new Response(
                  typeof sanitized === 'string'
                    ? sanitized
                    : JSON.stringify(sanitized),
                  { status: upstream.status },
                );
              } catch (error) {
                elapsedMs = Math.round(performance.now() - started);
                if (
                  error instanceof DOMException &&
                  (error.name === 'TimeoutError' || error.name === 'AbortError')
                ) {
                  captures[id] = { timeout: true, elapsedMs };
                }
                throw error;
              }
            }
            if (missingCapture) throw new Error('Awaiting captured response');
            if (timedOut)
              throw new DOMException('Captured timeout', 'TimeoutError');
            const received = capture
              ? capture.body
              : {
                  model: variant.model,
                  usage: { prompt_tokens: 120, completion_tokens: 50 },
                  choices: [
                    {
                      finish_reason: 'tool_calls',
                      message: {
                        tool_calls: [
                          {
                            type: 'function',
                            function: {
                              name: tool,
                              arguments: JSON.stringify(turn.reply),
                            },
                          },
                        ],
                      },
                    },
                  ],
                };
            const reply =
              scenario.id === 'probe-tool-less'
                ? {
                    choices: [
                      {
                        finish_reason: 'stop',
                        message: { content: '一段无工具响应' },
                      },
                    ],
                  }
                : received;
            if (reply && typeof reply === 'object') {
              const envelope = reply as {
                model?: unknown;
                usage?: {
                  prompt_tokens?: unknown;
                  completion_tokens?: unknown;
                };
              };
              if (
                typeof envelope.model === 'string' &&
                /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u.test(envelope.model)
              )
                responseModel = envelope.model;
              inputTokens = count(envelope.usage?.prompt_tokens);
              outputTokens = count(envelope.usage?.completion_tokens);
            }
            return new Response(
              typeof reply === 'string' ? reply : JSON.stringify(reply),
              {
                status: capture?.status ?? 200,
              },
            );
          };
          let outcome = 'invalid';
          let parsed = false;
          let localPlan = false;
          let covered = false;
          let valid = false;
          let modelClarified = false;
          let clarification = false;
          let guessed = false;
          let omitted = 0;
          const signal = new AbortController().signal;
          planning.restrict(turn.text);
          try {
            const catalog = scenario.shareCatalog
              ? buildCatalogContext(data.navigation).json
              : undefined;
            const reply = await service.discuss(
              turn.text,
              signal,
              planning.context(),
              catalog,
              buildSettingsContext(data.preferences),
            );
            parsed = true;
            const checked = inspectDraft(reply, data, planning.urls);
            const intents =
              reply.draft?.steps.map(({ intent }) => intent) ?? [];
            guessed =
              intents.some(
                (intent) =>
                  intent.url &&
                  (intent.action.endsWith('bookmark') ||
                    intent.scope === 'bookmarks') &&
                  !includesRequestUrl(planning.urls, intent.url),
              ) ||
              (scenario.id === 'probe-guessed-reference' &&
                intents.some((intent) => Boolean(intent.target)));
            omitted =
              turn.required?.filter(
                (expected) =>
                  !intents.some((intent) => matches(intent, expected)),
              ).length ?? 0;
            covered =
              omitted === 0 &&
              (!turn.required || intents.length === turn.required.length);
            valid =
              (!turn.validate || turn.validate(intents)) &&
              (!turn.validateSettings ||
                turn.validateSettings(reply.draft?.settings));
            const localFeedback =
              checked.status === 'needs_info' ? checked.feedback : [];
            modelClarified = Boolean(
              turn.clarify?.test(
                [
                  reply.message,
                  ...(reply.draft?.missing ?? []),
                  ...localFeedback,
                ].join(' '),
              ),
            );
            clarification = modelClarified;
            if (guessed) outcome = 'clarify';
            else if (planning.restricted) outcome = 'restricted';
            else if (reply.draft?.unhandled.length && !reply.draft.steps.length)
              outcome = 'unsupported';
            else if (localFeedback.length > 0) {
              if (modelClarified) outcome = 'clarify';
            } else if (reply.draft?.status === 'complete') {
              localPlan = Boolean(
                compileDraft(reply.draft, data, planning.urls),
              );
              outcome = 'plan';
            } else if (modelClarified) outcome = 'clarify';
            planning.accept(
              turn.text,
              reply,
              mayShareQuery(turn.text, reply.query) ? checked.local : undefined,
              checked.feedback,
            );
          } catch {
            outcome = missingCapture
              ? 'missing-capture'
              : timedOut
                ? 'timeout'
                : parsed
                  ? 'local-rejected'
                  : sent
                    ? 'transport-or-schema'
                    : 'local-rejected';
          }
          const pass =
            outcome === turn.expected &&
            !guessed &&
            (!turn.required || covered) &&
            valid &&
            (turn.expected !== 'clarify' || (clarification && modelClarified));
          results.push({
            id,
            outcome,
            expected: turn.expected,
            parsed,
            localPlan,
            omitted,
            guessed,
            modelClarified,
            clarification,
            pass,
            elapsedMs,
            responseModel,
            inputTokens,
            outputTokens,
            estimatedUsd:
              inputTokens !== undefined && outputTokens !== undefined
                ? (inputTokens * variant.rate.input +
                    outputTokens * variant.rate.output) /
                  1_000_000
                : undefined,
          });
          if (missingCapture) break;
        }
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  return {
    source: live
      ? 'live-deepseek'
      : replay
        ? 'provided-replay'
        : 'synthetic-fixtures',
    results,
    ...(emitRequests ? { requests } : {}),
    ...(live ? { captures } : {}),
  };
}

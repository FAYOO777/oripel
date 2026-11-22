import { AiConversation } from '../../packages/core/src/ai-context';
import {
  createAiService,
  AI_ENDPOINT,
  type AiIntent,
} from '../../packages/core/src/ai';
import {
  PlanningConversation,
  inspectDraft,
  mayShareQuery,
} from '../../packages/core/src/ai-discussion';
import { compileDraft } from '../../packages/core/src/ai-plan';
import { includesRequestUrl } from '../../packages/core/src/ai-request-urls';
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
type Variant = keyof typeof variants;
type Capture = {
  body?: unknown;
  status?: number;
  elapsedMs?: number;
  timeout?: boolean;
};
export type Replay = Record<string, Capture>;
const data = {
  navigation: parsePreferences(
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
  ).navigation,
  bookmarks: [],
  ready: true,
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

export async function evaluate(replay?: Replay, emitRequests = false) {
  const results = [];
  const requests: Record<string, unknown> = {};
  const originalFetch = globalThis.fetch;
  try {
    for (const [name, variant] of Object.entries(variants) as [
      Variant,
      (typeof variants)[Variant],
    ][]) {
      const scenarios = replay ? cases : [...cases, ...probes];
      for (const scenario of scenarios) {
        if (variant.thinking && scenario.mode !== 'plan') continue;
        const conversation = new AiConversation();
        const planning = new PlanningConversation();
        const service = createAiService({
          read: async () => localKey,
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
          let modelClarified = false;
          let clarification = false;
          let guessed = false;
          let omitted = 0;
          const signal = new AbortController().signal;
          planning.restrict(turn.text);
          try {
            if (scenario.mode === 'plan') {
              const reply = await service.discuss!(
                turn.text,
                signal,
                planning.context(),
              );
              parsed = true;
              const checked = inspectDraft(reply, data, planning.urls);
              const intents =
                reply.draft?.steps.map(({ intent }) => intent) ?? [];
              guessed = intents.some(
                (intent) =>
                  intent.url && !includesRequestUrl(planning.urls, intent.url),
              );
              omitted =
                turn.required?.filter(
                  (expected) =>
                    !intents.some((intent) => matches(intent, expected)),
                ).length ?? 0;
              covered =
                omitted === 0 &&
                (!turn.required || intents.length === turn.required.length);
              modelClarified = Boolean(
                turn.clarify?.test(
                  [reply.message, ...(reply.draft?.missing ?? [])].join(' '),
                ),
              );
              clarification = modelClarified;
              if (planning.restricted) outcome = 'restricted';
              else if (reply.draft?.status === 'complete') {
                localPlan = Boolean(
                  compileDraft(reply.draft, data, planning.urls),
                );
                outcome = 'plan';
              } else if (modelClarified) outcome = 'clarify';
              planning.accept(
                turn.text,
                reply,
                mayShareQuery(turn.text, reply.query)
                  ? checked.local
                  : undefined,
                checked.feedback,
              );
            } else {
              const intent = await service.interpret(
                turn.text,
                signal,
                conversation.prepare(turn.text, data),
              );
              parsed = true;
              guessed =
                Boolean(
                  intent.url && !includesRequestUrl(planning.urls, intent.url),
                ) ||
                (['unbound-reference', 'probe-guessed-reference'].includes(
                  scenario.id,
                ) &&
                  Boolean(intent.target && intent.target !== '@current')) ||
                (scenario.id === 'same-name' &&
                  index === 0 &&
                  Boolean(intent.category || /^https?:/u.test(intent.target)));
              modelClarified =
                turn.expected === 'clarify' &&
                !guessed &&
                (turn.clarify?.test('网址')
                  ? !intent.url
                  : intent.action !== 'unsupported');
              if (intent.action === 'unsupported') outcome = 'unsupported';
              else {
                const result = conversation.resolve(intent, turn.text, data);
                localPlan = Boolean(result.plan);
                if (localPlan) outcome = 'plan';
                else if (result.title === '需要补充信息') {
                  clarification = Boolean(
                    turn.clarify?.test(result.lines.join(' ')),
                  );
                  outcome = 'clarify';
                }
                omitted =
                  turn.required?.filter(
                    (expected) => !matches(intent, expected),
                  ).length ?? 0;
                covered =
                  omitted === 0 &&
                  (!turn.targetId || result.plan?.targetId === turn.targetId);
              }
            }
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
            elapsedMs: count(capture?.elapsedMs),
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
    source: replay ? 'provided-replay' : 'synthetic-fixtures',
    results,
    ...(emitRequests ? { requests } : {}),
  };
}

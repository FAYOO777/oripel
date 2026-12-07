import { AI_PROMPT_MAX_LENGTH } from './ai-limits';
export const AI_OVERVIEW_MAX_METRICS = 3;

export interface AiOverview {
  metrics: { label: string; value: string }[];
  groups?: {
    title: string;
    items: { name: string; url?: string; badge?: string }[];
  }[];
}

export interface AiDiscussionOption {
  title: string;
  summary: string;
  prompt: string;
  recommended?: boolean;
}

export interface AiSuggestion {
  label: string;
  prompt: string;
}

const text = { type: 'string' };
const prompt = { type: 'string', maxLength: AI_PROMPT_MAX_LENGTH };
const list = (items: object, maxItems?: number) => ({
  type: 'array',
  items,
  ...(maxItems === undefined ? {} : { maxItems }),
});
const shape = (required: string[], properties: object) => ({
  type: 'object',
  additionalProperties: false,
  required,
  properties,
});

export const discussionDisplaySchema = {
  overview: shape(['metrics'], {
    metrics: list(
      shape(['label', 'value'], { label: text, value: text }),
      AI_OVERVIEW_MAX_METRICS,
    ),
    groups: list(
      shape(['title', 'items'], {
        title: text,
        items: list(shape(['name'], { name: text, url: text, badge: text })),
      }),
    ),
  }),
  options: list(
    shape(['title', 'summary', 'prompt'], {
      title: text,
      summary: text,
      prompt,
      recommended: { type: 'boolean' },
    }),
    3,
  ),
  suggestions: list(shape(['label', 'prompt'], { label: text, prompt }), 3),
};

const object = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const entries = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(object) : [];
const displayText = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';
const requestText = (value: unknown) => {
  const prompt = displayText(value);
  return prompt.length <= AI_PROMPT_MAX_LENGTH ? prompt : '';
};

export function parseAiOverview(value: unknown): AiOverview | undefined {
  const raw = object(value);
  const metrics = entries(raw.metrics)
    .flatMap(({ label, value }) => {
      const name = displayText(label);
      const amount = displayText(value);
      return name && amount ? [{ label: name, value: amount }] : [];
    })
    .slice(0, AI_OVERVIEW_MAX_METRICS);
  const groups = entries(raw.groups).flatMap(({ title, items }) => {
    const name = displayText(title);
    const rows = entries(items).flatMap(({ name, url, badge }) => {
      const label = displayText(name);
      if (!label) return [];
      const address = displayText(url);
      const tag = displayText(badge);
      return [
        {
          name: label,
          ...(/^https?:\/\//iu.test(address) && URL.canParse(address)
            ? { url: address }
            : {}),
          ...(tag ? { badge: tag } : {}),
        },
      ];
    });
    return name && rows.length ? [{ title: name, items: rows }] : [];
  });
  if (metrics.length || groups.length)
    return { metrics, ...(groups.length ? { groups } : {}) };
}

export function mapAiOverviewText(
  overview: AiOverview,
  format: (text: string) => string,
): AiOverview {
  return {
    metrics: overview.metrics.map(({ label, value }) => ({
      label: format(label),
      value: format(value),
    })),
    ...(overview.groups
      ? {
          groups: overview.groups.map(({ title, items }) => ({
            title: format(title),
            items: items.map(({ name, url, badge }) => ({
              name: format(name),
              ...(url === undefined ? {} : { url: format(url) }),
              ...(badge === undefined ? {} : { badge: format(badge) }),
            })),
          })),
        }
      : {}),
  };
}

export function parseQuickReplies(raw: Record<string, unknown>): {
  options?: AiDiscussionOption[];
  suggestions?: AiSuggestion[];
} {
  const options: AiDiscussionOption[] = entries(raw.options)
    .flatMap((item) => {
      const title = displayText(item.title);
      const summary = displayText(item.summary);
      const prompt = requestText(item.prompt);
      return title && summary && prompt
        ? [
            {
              title,
              summary,
              prompt,
              ...(item.recommended === true ? { recommended: true } : {}),
            },
          ]
        : [];
    })
    .slice(0, 3);
  if (options.length) return { options };
  const suggestions: AiSuggestion[] = entries(raw.suggestions)
    .flatMap((item) => {
      const label = displayText(item.label);
      const prompt = requestText(item.prompt);
      return label && prompt ? [{ label, prompt }] : [];
    })
    .slice(0, 3);
  return suggestions.length ? { suggestions } : {};
}

export function parseDiscussionDisplay(raw: Record<string, unknown>) {
  const overview = parseAiOverview(raw.overview);
  return {
    ...(overview ? { overview } : {}),
    ...parseQuickReplies(raw),
  };
}

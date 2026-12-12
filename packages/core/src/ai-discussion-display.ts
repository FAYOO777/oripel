import { translate, type MessageKey } from './i18n';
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

const ACTION_LABEL_KEYS: Readonly<Record<string, MessageKey>> = {
  match_site_icons: 'sites.matchDialogTitle',
  reorder_category: 'ai.action.reorder_category',
  reorder_site: 'ai.action.reorder_site',
  reorder_bookmark_folder: 'ai.action.reorder_bookmark_folder',
  create_category: 'ai.action.create_category',
  rename_category: 'ai.action.rename_category',
  delete_category: 'ai.action.delete_category',
  create_site: 'ai.action.create_site',
  edit_site: 'ai.action.edit_site',
  move_site: 'ai.action.move_site',
  delete_site: 'ai.action.delete_site',
  create_bookmark: 'ai.action.create_bookmark',
  edit_bookmark: 'ai.action.edit_bookmark',
  move_bookmark: 'ai.action.move_bookmark',
  delete_bookmark: 'ai.action.delete_bookmark',
  create_bookmark_folder: 'ai.action.create_bookmark_folder',
  rename_bookmark_folder: 'ai.action.rename_bookmark_folder',
  move_bookmark_folder: 'ai.action.move_bookmark_folder',
  delete_bookmark_folder: 'ai.action.delete_bookmark_folder',
};

const ACTION_TITLE_KEYS: MessageKey[] = [
  ...Object.values(ACTION_LABEL_KEYS),
  'ai.action.settings',
  'ai.multi.target',
  'ai.preview.mixedBookmarks',
  'ai.preview.mixedNavigation',
];

export function localizedActionTitle(
  title: string,
  t: (key: MessageKey) => string,
): string {
  const normalized = title.replace(
    /^(新增|编辑|删除|移动)原生书签$/u,
    '$1书签',
  );
  const key = ACTION_TITLE_KEYS.find(
    (candidate) => translate('zh-CN', candidate) === normalized,
  );
  return key ? t(key) : title;
}

export function aiActionLabel(
  action: string | undefined,
  t: (key: MessageKey) => string,
  fallback: string,
): string {
  const key =
    action && Object.hasOwn(ACTION_LABEL_KEYS, action)
      ? ACTION_LABEL_KEYS[action]
      : undefined;
  return key ? t(key) : fallback;
}

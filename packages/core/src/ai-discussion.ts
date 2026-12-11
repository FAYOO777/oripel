import { AI_PROMPT_MAX_LENGTH } from './ai-limits';
import { parseLearnedHabit } from './ai-habits';
import { stripAiInlineImages } from './ai-image';
import {
  discussionDisplaySchema,
  parseDiscussionDisplay,
  type AiOverview,
  type AiDiscussionOption,
  type AiSuggestion,
} from './ai-discussion-display';
import type { AiReplyMetrics } from './ai-usage';
export { AI_OVERVIEW_MAX_METRICS } from './ai-discussion-display';
export type {
  AiOverview,
  AiDiscussionOption,
  AiSuggestion,
} from './ai-discussion-display';
import {
  includesRequestUrl,
  trustedLocalUrls,
  userRequestUrls,
} from './ai-request-urls';
import {
  AI_MULTI_MAX_STEPS,
  AiNoChangeError,
  AI_SCHEMA,
  AiUnchangedOrderError,
  AI_CATALOG_CONTEXT_BYTES,
  AiResponseParseError,
  isAiAuthorityField,
  parseAiIntent,
  previewAiIntent,
  applyAiPlan,
  type AiIntent,
  type AiPreview,
  type AiPreviewOptions,
} from './ai';
import {
  AI_SETTINGS_SCHEMA,
  assertAiSettingsKeys,
  previewAiSettingsPlan,
  type AiSettingsPatch,
} from './ai-settings';
import { favoriteCatalog } from './favorite-catalog';
import {
  applyBookmarkCommand,
  bookmarkEntries,
  bookmarkWorkspaceEntries,
  type BookmarkNode,
} from './bookmarks';
import {
  categorySites,
  orderedCategories,
  type NavigationPreferences,
} from './navigation';
import type { AiContextData } from './ai-context';
import type { HistoryEntry } from './ai-history';
import type { AppLanguage } from './i18n';
export const DISCUSSION_BYTES = 64 * 1024;
export const AI_EXPLORATION_MAX_HOPS = 2;
export interface AiExplorationStep {
  label: string;
  summary: string;
}
export interface Draft {
  status: 'suggestion' | 'incomplete' | 'needs_info' | 'complete';
  missing: string[];
  unhandled: string[];
  steps: { key: string; dependsOn: string[]; intent: AiIntent }[];
  settings?: AiSettingsPatch;
}
export interface Discussion {
  message: string;
  title?: string;
  draft: Draft | null;
  query: AiIntent | null;
  continueAfterQuery?: boolean;
  overview?: AiOverview;
  options?: AiDiscussionOption[];
  suggestions?: AiSuggestion[];
  metrics?: AiReplyMetrics;
  learnedHabit?: string;
}
export function discussionSchema(language: AppLanguage, learnHabits: boolean) {
  const strings = { type: 'array', items: { type: 'string' } };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['message'],
    properties: {
      message: { type: 'string' },
      ...(learnHabits
        ? {
            learnedHabit: {
              type: 'string',
              maxLength: 40,
              description:
                language === 'en'
                  ? 'Only include a high-confidence long-term preference about naming, categorization, replies or appearance. Never record URLs, one-off tasks, credentials or personal details.'
                  : '仅记录高置信度的命名、归类、回复或外观长期偏好。不得记录具体网址、一次性任务、密钥或个人隐私。',
            },
          }
        : {}),
      ...discussionDisplaySchema,
      title: {
        type: 'string',
        description:
          '可选，新会话首轮用 6–14 字简洁概括本次会话标题，后续轮次省略',
      },
      query: { anyOf: [{ type: 'null' }, AI_SCHEMA] },
      continueAfterQuery: {
        type: 'boolean',
        description:
          language === 'en'
            ? 'Set to true ONLY when you returned a read-only query and need its local results before producing your final reply or draft. Leave false/omitted for plain Q&A queries.'
            : '仅在返回了只读 query、且需要拿到该本地查询结果后再继续生成最终答复或草案时设为 true；纯查询问答请保持 false 或省略。',
      },
      draft: {
        anyOf: [
          { type: 'null' },
          {
            type: 'object',
            additionalProperties: false,
            required: ['status', 'missing', 'unhandled'],
            properties: {
              status: {
                type: 'string',
                enum: ['suggestion', 'incomplete', 'needs_info', 'complete'],
              },
              missing: strings,
              unhandled: strings,
              steps: {
                type: 'array',
                maxItems: AI_MULTI_MAX_STEPS,
                description:
                  language === 'en'
                    ? 'Website, category, and bookmark operations. For a settings-only draft, omit steps or use [].'
                    : '网站、分类与书签操作。纯设置草案可省略 steps 或传空数组 []。',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['key', 'dependsOn', 'intent'],
                  properties: {
                    key: { type: 'string' },
                    dependsOn: strings,
                    intent: AI_SCHEMA,
                  },
                },
              },
              settings: {
                ...AI_SETTINGS_SCHEMA,
                description:
                  language === 'en'
                    ? 'Use for theme, background, pattern, layout, language, wordmark, custom search engines, and greeting changes. Settings can be used without steps.'
                    : '主题、背景、底纹、布局、语言、字标、自定义搜索引擎与问候语等变更填在此处，可单独使用而无需 steps。',
              },
            },
          },
        ],
      },
    },
  };
}
const object = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new AiResponseParseError(
      'discussion_object',
      '对话结构不符合要求，原草案未更新。',
    );
  return value as Record<string, unknown>;
};
const string = (v: unknown) => {
  if (typeof v !== 'string' || v.length > 4000)
    throw new AiResponseParseError('discussion_text', '对话字段无效或过长。');
  return v;
};
const strings = (v: unknown, parse = string) => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 100)
    throw new AiResponseParseError('discussion_list', '对话列表无效或过长。');
  return v.map((item) => parse(item).trim());
};
const hasControlChars = (value: string) =>
  Array.from(value).some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
const parseTitle = (v: unknown): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw Error('对话字段无效或过长。');
  const trimmed = v.replace(/^[\s\r\n]+|[\s\r\n]+$/gu, '');
  if (!trimmed) return undefined;
  if (hasControlChars(trimmed)) throw Error('会话标题包含无效控制字符。');
  return Array.from(trimmed).slice(0, 40).join('');
};
function parseDraftSteps(raw: unknown): Draft['steps'] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 100)
    throw new AiResponseParseError('draft_steps', '草案步骤无效或过长。');

  const stepKey = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : string(value);
  const aliases = new Map<string, string | null>();
  const steps = raw.map((value, index) => {
    const step = object(value);
    if (
      Object.keys(step).some((key) => key !== 'key' && isAiAuthorityField(key))
    )
      throw new AiResponseParseError(
        'authority_field',
        '对话结构不符合要求，原草案未更新。',
      );
    const key = `s${index + 1}`;
    const original =
      typeof step.key === 'string' || typeof step.key === 'number'
        ? stepKey(step.key)
        : '';
    if (hasControlChars(original))
      throw new AiResponseParseError('draft_key', '草案步骤编号无效。');
    const alias = original.trim();
    if (alias) aliases.set(alias, aliases.has(alias) ? null : key);
    return {
      key,
      dependsOn: strings(step.dependsOn, stepKey),
      intent: parseAiIntent(step.intent),
    };
  });
  const resolveKey = (key: string) => {
    const mapped = aliases.get(key);
    if (mapped === null)
      throw new AiResponseParseError('draft_reference', '草案步骤引用不明确。');
    return mapped ?? key;
  };
  const resolveSelector = (selector: string) =>
    selector.startsWith('@step:')
      ? `@step:${resolveKey(selector.slice(6).trim())}`
      : selector;
  return steps.map(({ key, dependsOn, intent }) => ({
    key,
    dependsOn: dependsOn.map(resolveKey),
    intent: {
      ...intent,
      target: resolveSelector(intent.target),
      category: resolveSelector(intent.category),
    },
  }));
}
export function parseDiscussion(v: unknown, fallbackMessage = ''): Discussion {
  const r = object(v);
  const title = parseTitle(r.title);
  const learnedHabit = parseLearnedHabit(r.learnedHabit);
  let draft: Draft | null = null;
  if (r.draft !== null && r.draft !== undefined) {
    const d = object(r.draft);
    const steps = parseDraftSteps(d.steps);
    const missing = strings(d.missing);
    const unhandled = strings(d.unhandled);
    const rawSettings = d.settings;
    const hasSettingsObject =
      rawSettings !== undefined &&
      rawSettings !== null &&
      typeof rawSettings === 'object' &&
      !Array.isArray(rawSettings) &&
      Object.keys(rawSettings).length > 0;
    const settings =
      rawSettings === undefined ||
      rawSettings === null ||
      (typeof rawSettings === 'object' &&
        !Array.isArray(rawSettings) &&
        !hasSettingsObject)
        ? undefined
        : assertAiSettingsKeys(rawSettings);
    const defaultStatus =
      (steps.length > 0 || settings) && !missing.length && !unhandled.length
        ? 'complete'
        : 'needs_info';
    const status =
      d.status == null
        ? defaultStatus
        : typeof d.status === 'string'
          ? d.status.trim().toLowerCase()
          : '';
    if (
      status !== 'suggestion' &&
      status !== 'incomplete' &&
      status !== 'needs_info' &&
      status !== 'complete'
    )
      throw new AiResponseParseError('draft_status', '草案状态无效。');
    draft = {
      status,
      missing,
      unhandled,
      steps,
      ...(settings ? { settings } : {}),
    };
  }
  const query =
    r.query === null || r.query === undefined ? null : parseAiIntent(r.query);
  if (query && query.action !== 'query')
    throw new AiResponseParseError('query_write', '对话查询不能包含写入指令。');
  const continueAfterQuery = Boolean(query && r.continueAfterQuery === true);
  const display = parseDiscussionDisplay(r);
  const supplied = r.message == null ? '' : string(r.message);
  const message = supplied.trim()
    ? supplied
    : fallbackMessage.trim().slice(0, 4000);
  if (
    r.message == null &&
    !message &&
    !draft &&
    !query &&
    !Object.keys(display).length
  )
    throw Error('对话字段无效或过长。');
  return {
    message,
    ...display,
    ...(title ? { title } : {}),
    ...(learnedHabit ? { learnedHabit } : {}),
    draft,
    query,
    ...(continueAfterQuery ? { continueAfterQuery: true } : {}),
  };
}
export const draftLabels = {
  suggestion: '讨论中的建议',
  incomplete: '尚未完成的草案',
  needs_info: '待补充信息',
  complete: '已整理的完整草案',
  validated: '已通过本地静态校验',
};
const actionLabels: Record<string, string> = {
  create_category: '新建分类',
  rename_category: '重命名分类',
  delete_category: '删除分类',
  create_site: '新增网站',
  edit_site: '编辑网站',
  move_site: '移动网站',
  delete_site: '删除网站',
  match_site_icons: '匹配品牌图标',
  create_bookmark: '新增书签',
  edit_bookmark: '编辑书签',
  move_bookmark: '移动书签',
  delete_bookmark: '删除书签',
  create_bookmark_folder: '新建书签文件夹',
  rename_bookmark_folder: '重命名书签文件夹',
  move_bookmark_folder: '移动书签文件夹',
  delete_bookmark_folder: '删除书签文件夹',
  reorder_category: '重排分类',
  reorder_site: '重排网站',
  reorder_bookmark_folder: '重排书签与文件夹',
  unsupported: '待明确的要求',
  query: '查询',
};
export function queryFingerprint(query: AiIntent): string {
  return JSON.stringify({
    scope: query.scope,
    target: (query.target ?? '').trim().toLowerCase(),
    category: (query.category ?? '').trim().toLowerCase(),
    sourceFolder: (query.sourceFolder ?? '').trim().toLowerCase(),
    emptyOnly: Boolean(query.emptyOnly),
  });
}

export function boundExplorationLines(
  lines: readonly string[],
  maxItems = 40,
  maxBytes = 4096,
): string[] {
  const encoder = new TextEncoder();
  const result: string[] = [];
  let totalBytes = 0;
  for (const raw of lines) {
    if (result.length >= maxItems) break;
    const clean = stripAiInlineImages(raw).slice(0, 240);
    const size = encoder.encode(clean).length + 4;
    if (totalBytes + size > maxBytes) break;
    result.push(clean);
    totalBytes += size;
  }
  return result;
}

/** Pure projection only. Never creates an execution approval or retains AiPlan. */
export function inspectDraft(
  reply: Discussion,
  data: AiContextData,
  userUrls?: ReadonlySet<string>,
  options: AiPreviewOptions = {},
): {
  preview: AiPreview;
  status: keyof typeof draftLabels;
  local: string[];
  feedback: string[];
  queryInfo?: {
    label: string;
    total: number;
    failed: boolean;
    lines: string[];
  };
} {
  const language = options.language ?? data.language ?? 'zh-CN';
  const lines = [reply.message];
  const local: string[] = [];
  const feedback: string[] = [];
  let status: keyof typeof draftLabels = reply.draft?.status ?? 'suggestion';
  let queryInfo:
    | { label: string; total: number; failed: boolean; lines: string[] }
    | undefined;
  if (reply.query) {
    try {
      const q = previewAiIntent(
        reply.query,
        data.navigation,
        data.bookmarks,
        data.ready,
        {},
        { bookmarkWorkspaceId: data.bookmarkWorkspaceId, language },
      );
      const queryTitle = q.title.replace(/^本地查询：/u, '');
      local.push(...q.lines.slice(0, 10));
      queryInfo = {
        label: queryTitle,
        total: q.total,
        failed: false,
        lines: boundExplorationLines(q.lines),
      };
      lines.push(
        [
          `本地查询：${queryTitle}，共 ${q.total} 项（最多展示100项）`,
          ...q.lines,
        ].join('\n'),
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : '目标信息不足。';
      queryInfo = {
        label: reply.query.target || reply.query.category || reply.query.scope,
        total: 0,
        failed: true,
        lines: [msg],
      };
      lines.push(`本地查询需要补充：${msg}`);
    }
  }
  if (reply.draft) {
    const d = reply.draft;
    let nav = structuredClone(data.navigation);
    let bm = structuredClone(data.bookmarks);
    const allowedUrls = userUrls
      ? new Set([
          ...userUrls,
          ...trustedLocalUrls(
            data.navigation,
            data.bookmarks,
            data.ready,
            data.bookmarkWorkspaceId,
          ),
        ])
      : undefined;
    const outputs = new Map<string, { id: string; scope: string }>();
    const errors: string[] = [];
    const projectedSteps = d.steps.map((step, i) => {
      const intent = { ...step.intent };
      const details: string[] = [];
      let sitePreview: AiPreview['sitePreview'];
      let orderPreview: AiPreview['orderPreview'];
      try {
        if (
          step.dependsOn.some(
            (k) => !d.steps.slice(0, i).some((s) => s.key === k),
          )
        )
          throw Error('依赖存在循环、向后引用或未知步骤。');
        if (
          intent.url &&
          allowedUrls &&
          (intent.action.endsWith('bookmark') ||
            intent.scope === 'bookmarks') &&
          !includesRequestUrl(allowedUrls, intent.url)
        )
          throw Error(
            '新书签网址未在当前任务的用户输入或本地目录中提供，请补充或确认网址。',
          );
        const bindings: { targetId?: string; categoryId?: string } = {};
        const isBookmarkAction =
          intent.action.endsWith('bookmark') ||
          intent.action.endsWith('bookmark_folder');
        for (const field of ['target', 'category'] as const) {
          const value = intent[field];
          if (value.startsWith('@step:')) {
            const key = value.slice(6),
              out = outputs.get(key);
            const expectedScope =
              field === 'category'
                ? isBookmarkAction
                  ? 'folders'
                  : 'categories'
                : intent.action.endsWith('bookmark_folder')
                  ? 'folders'
                  : intent.scope;
            if (
              !out ||
              out.scope !== expectedScope ||
              !step.dependsOn.includes(key)
            )
              throw Error('临时引用不存在、类型不符或缺少依赖。');
            if (field === 'target') {
              bindings.targetId = out.id;
              if (
                expectedScope === 'folders' ||
                expectedScope === 'bookmarks'
              ) {
                const entry = bookmarkEntries(bm, language).find(
                  (e) => e.node.id === out.id,
                );
                if (!entry) throw Error('临时目标未找到。');
                intent.target =
                  entry.node.kind === 'folder'
                    ? entry.path
                    : entry.node.kind === 'bookmark'
                      ? entry.node.url
                      : entry.node.name;
              } else {
                const n =
                  expectedScope === 'categories'
                    ? nav.catalog?.categories.find((n) => n.id === out.id)
                    : nav.catalog?.sites.find((n) => n.id === out.id);
                if (!n) throw Error('临时目标未找到。');
                intent.target = 'url' in n ? String(n.url) : n.name;
              }
            } else {
              bindings.categoryId = out.id;
              if (expectedScope === 'folders') {
                const entry = bookmarkEntries(bm, language).find(
                  (e) => e.node.id === out.id,
                );
                if (!entry) throw Error('临时目标文件夹未找到。');
                intent.category = entry.path;
              } else {
                intent.category = nav.catalog!.categories.find(
                  (n) => n.id === out.id,
                )!.name;
              }
            }
          } else if (value.startsWith('@'))
            throw Error('请明确当前草案中的对象名称或步骤引用。');
        }
        if (intent.action === 'query' || intent.action === 'unsupported')
          throw Error('此项仅供讨论，尚非已验证修改。');
        const p = previewAiIntent(intent, nav, bm, data.ready, bindings, {
          ...options,
          language,
          bookmarkWorkspaceId: data.bookmarkWorkspaceId,
          ...(allowedUrls ? { userUrls: allowedUrls } : {}),
        });
        details.push(...p.lines);
        sitePreview = p.sitePreview;
        orderPreview = p.orderPreview;
        if (!p.plan) throw Error('此项尚无可验证的业务修改。');
        if (
          (intent.action === 'create_site' || intent.action === 'edit_site') &&
          intent.icon &&
          p.plan.logo === null
        ) {
          feedback.push(
            `步骤 ${i + 1}：本地图标库未收录 "${intent.icon}"，已回退为默认首字徽章`,
          );
        }
        if (
          intent.action === 'create_site' &&
          !intent.category &&
          p.plan.categoryId
        ) {
          const fallbackCategory = nav.catalog?.categories.find(
            (c) => c.id === p.plan?.categoryId,
          )?.name;
          if (fallbackCategory) intent.category = fallbackCategory;
        }
        if (p.plan.bookmark) {
          bm = applyBookmarkCommand(
            bm,
            p.plan.bookmark.command,
            p.plan.createdId,
          );
          if (p.plan.createdId) {
            outputs.set(step.key, {
              id: p.plan.createdId,
              scope:
                intent.action === 'create_bookmark_folder'
                  ? 'folders'
                  : 'bookmarks',
            });
          }
        } else {
          nav = applyAiPlan(p.plan, nav);
          if (p.plan.createdId)
            outputs.set(step.key, {
              id: p.plan.createdId,
              scope: intent.scope,
            });
        }
      } catch (error) {
        if (
          error instanceof AiUnchangedOrderError ||
          error instanceof AiNoChangeError
        )
          return null;
        const note = error instanceof Error ? error.message : '需要补充信息。';
        details.push(`待核对：${note}`);
        errors.push(`步骤 ${i + 1}：${note}`);
        feedback.push(`步骤 ${i + 1}：${note}`);
      }
      const displaySelector = (value: string) =>
        value.replace(/@step:s(\d+)/gu, '步骤 $1');
      const title = displaySelector(
        intent.name ||
          intent.target ||
          (intent.action === 'match_site_icons'
            ? intent.category
              ? `分类「${intent.category}」`
              : '全部未设图标网站'
            : '待补充目标'),
      );
      const destination =
        intent.category ||
        (data.bookmarkWorkspaceId &&
        (intent.action === 'create_bookmark' ||
          intent.action === 'create_bookmark_folder')
          ? 'Oripel'
          : '');
      const hasDestination =
        destination ||
        [
          'create_site',
          'move_site',
          'create_bookmark',
          'move_bookmark',
          'create_bookmark_folder',
          'move_bookmark_folder',
        ].includes(intent.action);
      return {
        key: step.key,
        action: intent.action,
        title,
        dependsOn: step.dependsOn,
        lines: [
          `操作：${actionLabels[intent.action]}`,
          `目标：${title}`,
          ...(hasDestination
            ? [`分类／文件夹：${displaySelector(destination) || '待补充'}`]
            : []),
          ...details,
        ],
        ...(sitePreview ? { sitePreview } : {}),
        ...(orderPreview ? { orderPreview } : {}),
      };
    });
    const steps = projectedSteps.filter((step) => step !== null);
    const settingsLines: string[] = [];
    if (d.settings && data.preferences) {
      try {
        const sp = previewAiSettingsPlan(
          d.settings,
          data.preferences,
          options.language,
        );
        settingsLines.push(...sp.lines);
      } catch (error) {
        if (!(error instanceof AiNoChangeError)) {
          const note =
            error instanceof Error ? error.message : '设置参数需要补充或核对。';
          errors.push(note);
          feedback.push(note);
          settingsLines.push(`待核对：${note}`);
        }
      }
    }
    if (errors.length) status = 'needs_info';
    else if (
      d.status === 'complete' &&
      (steps.length || d.settings) &&
      !d.missing.length &&
      !d.unhandled.length
    )
      status = 'validated';
    if (d.unhandled.length || d.missing.length) status = 'needs_info';
    lines.push(
      draftLabels[status],
      `草案操作数量：${steps.length + settingsLines.length}`,
      '草案预览 · 尚未执行；执行条件与界面确认另行检查',
      ...(d.steps.length > AI_MULTI_MAX_STEPS
        ? [
            `超过现有执行器 ${AI_MULTI_MAX_STEPS} 步能力，请通过对话拆分；不会执行部分步骤。`,
          ]
        : []),
      ...(d.missing.length
        ? [d.missing.map((s) => `待补充：${s}`).join('\n')]
        : []),
      ...(d.unhandled.length
        ? [d.unhandled.map((s) => `未处理要求：${s}`).join('\n')]
        : []),
      ...(settingsLines.length
        ? steps.length
          ? ['设置变更：', ...settingsLines]
          : settingsLines
        : []),
      ...(steps.length && settingsLines.length ? ['导航／书签步骤：'] : []),
      ...steps.map((s, i) =>
        [`步骤 ${i + 1}：${s.title}`, ...s.lines].join('\n'),
      ),
    );
    return {
      preview: {
        kind: 'query',
        title:
          d.settings && steps.length
            ? '组合草案 · 只读'
            : d.settings
              ? '设置草案 · 只读'
              : '操作草案 · 只读',
        lines,
        total: steps.length + settingsLines.length,
        steps,
      },
      status,
      local,
      feedback,
      ...(queryInfo ? { queryInfo } : {}),
    };
  }
  return {
    preview: { kind: 'query', title: '管理讨论', lines, total: 0 },
    status,
    local,
    feedback,
    ...(queryInfo ? { queryInfo } : {}),
  };
}
export class PlanningConversation {
  draft: Draft | null = null;
  restricted = false;
  version = 0;
  urls = new Set<string>();
  feedback: string[] = [];
  recent: { user: string; assistant: string; local?: string[] }[] = [];
  restore(entries: readonly HistoryEntry[]) {
    this.clear(true);
    // Recovered summaries are discussion context only. No draft, target binding,
    // baseline or execution authorization is restored from history.
    for (const entry of entries) this.restrict(entry.text);
    this.recent = entries.slice(-2).map((entry) => ({
      user: stripAiInlineImages(entry.text).slice(0, 600),
      assistant: stripAiInlineImages(
        entry.operation
          ? [
              `历史操作记录，状态：${entry.state}。`,
              entry.title,
              entry.message,
              entry.note,
              entry.error,
              entry.lines.join('；'),
            ]
              .filter(Boolean)
              .join(' ')
          : (entry.message ??
              `${entry.title}。${entry.lines.join('；')}。${entry.error}`),
      ).slice(0, 600),
    }));
    // Only URLs explicitly present in the retained user messages are eligible.
    this.urls.clear();
    for (const entry of entries.slice(-2)) this.restrict(entry.text);
  }
  clear(resetRestriction = false) {
    this.draft = null;
    this.urls.clear();
    this.feedback = [];
    if (resetRestriction) this.restricted = false;
    this.version = 0;
    this.recent = [];
  }
  restrict(text: string) {
    for (const url of userRequestUrls(text)) this.urls.add(url);
    if (/只规划|只生成|不要执行|不执行|先看看|仅规划|先别执行/u.test(text))
      this.restricted = true;
  }
  allowConfirmation() {
    this.restricted = false;
  }
  settle(version: number, summary: string) {
    if (this.version !== version) return;
    this.draft = null;
    this.feedback = [];
    // Verified outcomes, never the executable plan, become the next task summary.
    this.recent = [
      ...this.recent.slice(-1),
      {
        user: '上一计划的实际处理结果',
        assistant: stripAiInlineImages(summary).slice(0, 1500),
      },
    ];
    try {
      this.context();
    } catch {
      this.recent = this.recent.slice(-1);
    }
  }
  context() {
    const s = JSON.stringify({
      draft: this.draft,
      restriction: this.restricted
        ? '用户要求只规划；仅用户界面可撤销此限制'
        : '只有用户点击界面确认按钮才能执行，聊天无执行权限',
      recent: this.recent,
      validation: this.feedback,
    });
    if (new TextEncoder().encode(s).length > DISCUSSION_BYTES)
      throw Error(
        '当前任务摘要超过 64 KiB，请新建会话拆分讨论；不会静默截断草案。',
      );
    return s;
  }
  accept(
    text: string,
    r: Discussion,
    local?: string[],
    feedback: string[] = [],
  ) {
    const prior = this.draft;
    const priorFeedback = this.feedback;
    this.feedback = r.draft ? feedback : [...this.feedback, ...feedback];
    const priorRecent = this.recent;
    this.draft = r.draft ?? this.draft;
    this.recent = [
      ...this.recent,
      {
        user: stripAiInlineImages(text).slice(0, AI_PROMPT_MAX_LENGTH),
        assistant: stripAiInlineImages(r.message).slice(0, 500),
        ...(local ? { local: boundExplorationLines(local) } : {}),
      },
    ].slice(-2);
    try {
      this.context();
    } catch (e) {
      this.draft = prior;
      this.feedback = priorFeedback;
      this.recent = priorRecent;
      throw e;
    }
    if (r.draft) this.version++;
  }
}

/** A model-requested lookup alone is not permission to upload its local rows. */
export function mayShareQuery(text: string, query: AiIntent | null): boolean {
  if (!query) return false;
  const scope =
    query.scope === 'bookmarks'
      ? /书签|文件夹/u
      : query.scope === 'categories'
        ? /分类/u
        : /网站|站点/u;
  if (!scope.test(text)) return false;
  return Boolean(
    (query.target &&
      text.toLocaleLowerCase().includes(query.target.toLocaleLowerCase())) ||
    (query.category && text.includes(query.category)) ||
    (!query.target && !query.category && /所有|全部|有哪些|列出/u.test(text)),
  );
}

const CATALOG_MAX_SITES = 500;

export function buildCatalogContext(navigation: NavigationPreferences): {
  json: string;
  truncated: boolean;
  totalSites: number;
  includedSites: number;
} {
  const catalog = favoriteCatalog(navigation);
  const categories = orderedCategories(
    navigation.categoryOrder,
    catalog.categories,
  );
  const categoryNames = categories.map((c) => c.name);
  const allSites = categories.flatMap((c) =>
    categorySites(c.id, navigation.siteOrder[c.id], catalog.sites).map((s) => ({
      name: s.name,
      url: s.url,
      category: c.name,
      icon: s.logo?.type && s.logo.type !== 'default' ? s.logo.type : 'none',
    })),
  );
  const encoder = new TextEncoder();
  const serialize = (
    cats: string[],
    sites: { name: string; url: string; category: string; icon: string }[],
    truncated: boolean,
  ) =>
    JSON.stringify({
      categories: cats,
      sites,
      ...(truncated
        ? {
            truncated: true,
            totalSites: allSites.length,
            includedSites: sites.length,
          }
        : {}),
    });

  const baseCats = categoryNames.slice(0, 100);
  if (allSites.length <= CATALOG_MAX_SITES && categoryNames.length <= 100) {
    const full = serialize(baseCats, allSites, false);
    if (encoder.encode(full).length <= AI_CATALOG_CONTEXT_BYTES)
      return {
        json: full,
        truncated: false,
        totalSites: allSites.length,
        includedSites: allSites.length,
      };
  }

  const included: {
    name: string;
    url: string;
    category: string;
    icon: string;
  }[] = [];
  const cap = Math.min(allSites.length, CATALOG_MAX_SITES);
  for (let i = 0; i < cap; i++) {
    const candidate = [...included, allSites[i]!];
    if (
      encoder.encode(serialize(baseCats, candidate, true)).length >
      AI_CATALOG_CONTEXT_BYTES
    )
      break;
    included.push(allSites[i]!);
  }
  const catsToUse =
    encoder.encode(serialize(baseCats, included, true)).length <=
    AI_CATALOG_CONTEXT_BYTES
      ? baseCats
      : [];
  if (!catsToUse.length) {
    const fittingCats: string[] = [];
    for (const c of baseCats) {
      const next = [...fittingCats, c];
      if (
        encoder.encode(serialize(next, [], true)).length >
        AI_CATALOG_CONTEXT_BYTES
      )
        break;
      fittingCats.push(c);
    }
    return {
      json: serialize(fittingCats, [], true),
      truncated: true,
      totalSites: allSites.length,
      includedSites: 0,
    };
  }
  return {
    json: serialize(catsToUse, included, true),
    truncated: true,
    totalSites: allSites.length,
    includedSites: included.length,
  };
}

const BOOKMARK_CONTEXT_MAX_ITEMS = 600;
const BOOKMARK_CONTEXT_MAX_FOLDERS = 150;

export function buildBookmarkContext(
  nodes: readonly BookmarkNode[],
  workspaceId?: string,
  language: AppLanguage = 'zh-CN',
): {
  json: string;
  truncated: boolean;
  totalBookmarks: number;
  includedBookmarks: number;
} {
  const entries = bookmarkWorkspaceEntries(nodes, workspaceId, language);
  const pathById = new Map<string, string>();
  type FolderItem = {
    path: string;
    editable: boolean;
    canAdd: boolean;
    order?: number;
  };
  type BookmarkItem = {
    name: string;
    url: string;
    folder: string;
    order?: number;
  };
  const folders: FolderItem[] = [];
  const positions = new Map<string, number>();
  for (const entry of entries) {
    if (entry.node.kind === 'folder') {
      pathById.set(entry.node.id, entry.path);
      entry.node.children.forEach((node, index) =>
        positions.set(node.id, index),
      );
      if (entry.canAdd || entry.editable) {
        folders.push({
          path: entry.path,
          editable: entry.editable,
          canAdd: entry.canAdd,
          ...(positions.has(entry.node.id)
            ? { order: positions.get(entry.node.id)! }
            : {}),
        });
      }
    }
  }
  const allBookmarks = entries.flatMap((entry) =>
    entry.node.kind === 'bookmark'
      ? [
          {
            name: entry.node.name,
            url: entry.node.url,
            folder:
              (entry.node.parentId && pathById.get(entry.node.parentId)) || '',
            ...(positions.has(entry.node.id)
              ? { order: positions.get(entry.node.id)! }
              : {}),
          },
        ]
      : [],
  );
  const encoder = new TextEncoder();
  const serialize = (
    folderItems: FolderItem[],
    bookmarkItems: BookmarkItem[],
    truncated: boolean,
  ) =>
    JSON.stringify({
      ...(workspaceId ? { workspace: 'Oripel' } : {}),
      folders: folderItems,
      bookmarks: bookmarkItems,
      ...(truncated
        ? {
            truncated: true,
            totalBookmarks: allBookmarks.length,
            includedBookmarks: bookmarkItems.length,
          }
        : {}),
    });

  const baseFolders = folders.slice(0, BOOKMARK_CONTEXT_MAX_FOLDERS);
  if (
    allBookmarks.length <= BOOKMARK_CONTEXT_MAX_ITEMS &&
    folders.length <= BOOKMARK_CONTEXT_MAX_FOLDERS
  ) {
    const full = serialize(baseFolders, allBookmarks, false);
    if (encoder.encode(full).length <= AI_CATALOG_CONTEXT_BYTES) {
      return {
        json: full,
        truncated: false,
        totalBookmarks: allBookmarks.length,
        includedBookmarks: allBookmarks.length,
      };
    }
  }

  const included: BookmarkItem[] = [];
  const cap = Math.min(allBookmarks.length, BOOKMARK_CONTEXT_MAX_ITEMS);
  for (let i = 0; i < cap; i++) {
    const candidate = [...included, allBookmarks[i]!];
    if (
      encoder.encode(serialize(baseFolders, candidate, true)).length >
      AI_CATALOG_CONTEXT_BYTES
    )
      break;
    included.push(allBookmarks[i]!);
  }
  if (
    encoder.encode(serialize(baseFolders, included, true)).length <=
    AI_CATALOG_CONTEXT_BYTES
  ) {
    return {
      json: serialize(baseFolders, included, true),
      truncated: true,
      totalBookmarks: allBookmarks.length,
      includedBookmarks: included.length,
    };
  }
  const fittingFolders: FolderItem[] = [];
  for (const folder of baseFolders) {
    const next = [...fittingFolders, folder];
    if (
      encoder.encode(serialize(next, [], true)).length >
      AI_CATALOG_CONTEXT_BYTES
    )
      break;
    fittingFolders.push(folder);
  }
  return {
    json: serialize(fittingFolders, [], true),
    truncated: true,
    totalBookmarks: allBookmarks.length,
    includedBookmarks: 0,
  };
}

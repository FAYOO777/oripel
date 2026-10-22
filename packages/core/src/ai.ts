import type { BookmarkNode } from './bookmarks';
import { bookmarkEntries } from './bookmarks';
import {
  addCategory,
  renameCategory,
  deleteCategory,
  addWebsite,
  editWebsite,
  deleteWebsite,
  favoriteCatalog,
  validateWebsiteUrl,
} from './favorite-catalog';
import type { NavigationPreferences } from './navigation';

export const AI_ENDPOINT = 'https://api.deepseek.com/chat/completions';
export const AI_MODEL = 'deepseek-flash';
const actions = [
  'query',
  'create_category',
  'rename_category',
  'delete_category',
  'create_site',
  'edit_site',
  'delete_site',
  'move_site',
  'unsupported',
] as const;
const scopes = ['sites', 'categories', 'bookmarks'] as const;
export interface AiIntent {
  action: (typeof actions)[number];
  scope: (typeof scopes)[number];
  target: string;
  category: string;
  name: string;
  url: string;
  emptyOnly: boolean;
}
export const AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    action: { type: 'string', enum: actions },
    scope: { type: 'string', enum: scopes },
    target: {
      type: 'string',
      description:
        '查询关键词或现有目标的原名/完整URL，不猜测ID；查询全部时留空',
    },
    category: {
      type: 'string',
      description:
        'query/edit_site/delete_site为来源分类筛选，create_site/move_site为目标分类原名；未指定留空',
    },
    name: { type: 'string', description: '新名称；未指定留空' },
    url: {
      type: 'string',
      description: '用户提供的新网址；未指定留空，禁止编造',
    },
    emptyOnly: { type: 'boolean', description: '只查询空分类' },
  },
  required: [
    'action',
    'scope',
    'target',
    'category',
    'name',
    'url',
    'emptyOnly',
  ],
};
const invalid = () => new Error('AI 返回的结构不符合要求，请重新描述请求。');
export function parseAiIntent(value: unknown): AiIntent {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw invalid();
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).length !== AI_SCHEMA.required.length ||
    AI_SCHEMA.required.some((k) => !Object.hasOwn(v, k)) ||
    !actions.includes(v.action as AiIntent['action']) ||
    !scopes.includes(v.scope as AiIntent['scope']) ||
    typeof v.emptyOnly !== 'boolean'
  )
    throw invalid();
  for (const field of ['target', 'category', 'name', 'url']) {
    if (
      typeof v[field] !== 'string' ||
      v[field].length > (field === 'url' ? 2048 : 200) ||
      Array.from(v[field]).some((char) => char.charCodeAt(0) < 32)
    )
      throw invalid();
  }
  const intent = {
    ...v,
    target: (v.target as string).trim(),
    category: (v.category as string).trim(),
    name: (v.name as string).trim(),
    url: (v.url as string).trim(),
  } as unknown as AiIntent;
  if (intent.action !== 'query' && intent.emptyOnly) throw invalid();
  if (
    intent.action !== 'query' &&
    intent.action !== 'unsupported' &&
    intent.scope !==
      (intent.action.endsWith('category') ? 'categories' : 'sites')
  )
    throw invalid();
  const unused: Partial<Record<AiIntent['action'], (keyof AiIntent)[]>> = {
    query: ['name', 'url'],
    create_category: ['target', 'category', 'url'],
    rename_category: ['category', 'url'],
    delete_category: ['category', 'name', 'url'],
    create_site: ['target'],
    move_site: ['name', 'url'],
    delete_site: ['name', 'url'],
  };
  if (unused[intent.action]?.some((field) => intent[field] !== ''))
    throw invalid();
  if (intent.action === 'query' && intent.scope !== 'sites' && intent.category)
    throw invalid();
  return intent;
}
export interface AiKeyStore {
  authorize?(): Promise<boolean>;
  read(): Promise<string>;
  save(key: string): Promise<void>;
  remove(): Promise<void>;
  subscribe(listener: () => void): () => void;
}
export interface AiService {
  configured(): Promise<boolean>;
  saveKey(key: string): Promise<void>;
  deleteKey(): Promise<void>;
  subscribe(listener: () => void): () => void;
  test(signal: AbortSignal): Promise<void>;
  interpret(text: string, signal: AbortSignal): Promise<AiIntent>;
}
export function createAiService(store: AiKeyStore): AiService {
  async function request(text: string, signal: AbortSignal) {
    signal.throwIfAborted();
    if (store.authorize) {
      let allowed = false;
      try {
        allowed = await store.authorize();
      } catch {
        /* Report consent failure without browser internals. */
      }
      if (!allowed)
        throw new Error('未允许向 DeepSeek 发送认证信息，连接已取消。');
    }
    const key = await store.read();
    signal.throwIfAborted();
    if (!key) throw new Error('请先保存 DeepSeek API Key。');
    if (text.includes(key)) throw new Error('请勿在管理请求中包含 API Key。');
    let response: Response;
    try {
      response = await fetch(AI_ENDPOINT, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: AI_MODEL,
          thinking: { type: 'disabled' },
          stream: false,
          max_tokens: 1200,
          temperature: 0,
          messages: [
            {
              role: 'system',
              content:
                '你是FFF Start导航管理意图解析器。只生成一个interpret_navigation工具调用，不执行操作，不生成代码。仅支持网站/分类单步操作预览、网站/分类/书签查询。不能处理的请求返回unsupported。所有无关字段留空，emptyOnly默认false。只支持删除空分类。edit_site只修改名称或网址，category仅筛选来源分类；跨分类必须使用move_site。查询分类下网站时scope=sites且category为分类名；查空分类scope=categories且emptyOnly=true。关键词使用用户指定的核心词，可用空格分隔同义词；禁止编造目标。书签写操作、多步或无关聊天返回unsupported。',
            },
            { role: 'user', content: text },
          ],
          tools: [
            {
              type: 'function',
              function: {
                name: 'interpret_navigation',
                description: '解析只读查询或单步变更计划；无执行权限',
                parameters: AI_SCHEMA,
              },
            },
          ],
          tool_choice: {
            type: 'function',
            function: { name: 'interpret_navigation' },
          },
        }),
      });
    } catch {
      if (signal.aborted) throw new Error('请求已取消。');
      throw new Error('网络连接失败或请求超时，请检查网络后重试。');
    }
    if (!response.ok) {
      const messages: Record<number, string> = {
        401: '认证失败，请检查 API Key。',
        403: '访问被拒绝，请检查 API 权限。',
        402: 'DeepSeek 余额不足，请检查账户额度。',
        429: '请求过于频繁或额度受限，请稍后重试。',
        400: 'API 请求参数不被接受，请检查模型配置。',
        422: 'API 请求参数不被接受，请检查模型配置。',
      };
      throw new Error(
        messages[response.status] ?? 'DeepSeek 服务异常，请稍后重试。',
      );
    }
    let body: string;
    try {
      body = await response.text();
    } catch {
      throw new Error(
        signal.aborted ? '请求已取消。' : '网络连接中断或请求超时，请重试。',
      );
    }
    try {
      if (body.length > 64_000) throw invalid();
      const raw: unknown = JSON.parse(body);
      const data = raw as {
        choices?: {
          finish_reason?: string;
          message?: {
            tool_calls?: {
              type?: string;
              function?: { name?: string; arguments?: string };
            }[];
          };
        }[];
      };
      const choices = data?.choices;
      const calls = choices?.[0]?.message?.tool_calls;
      if (
        !Array.isArray(choices) ||
        choices.length !== 1 ||
        choices[0]?.finish_reason !== 'tool_calls' ||
        !Array.isArray(calls) ||
        calls.length !== 1 ||
        calls[0]?.type !== 'function' ||
        calls[0].function?.name !== 'interpret_navigation' ||
        typeof calls[0].function.arguments !== 'string' ||
        calls[0].function.arguments.length > 12_000
      )
        throw invalid();
      const intent = parseAiIntent(JSON.parse(calls[0].function.arguments));
      if (
        Object.values(intent).some(
          (value) => typeof value === 'string' && value.includes(key),
        )
      )
        throw invalid();
      return intent;
    } catch {
      throw invalid();
    }
  }
  return {
    configured: async () => Boolean(await store.read()),
    async saveKey(input) {
      const key = input.trim();
      if (!/^[\x21-\x7e]{8,256}$/u.test(key))
        throw new Error('请输入有效的 API Key（8–256 个非空白字符）。');
      try {
        await store.save(key);
      } catch {
        throw new Error('API Key 保存失败，请重试。');
      }
    },
    async deleteKey() {
      try {
        await store.remove();
      } catch {
        throw new Error('API Key 删除失败，请重试。');
      }
    },
    subscribe: store.subscribe,
    async test(signal) {
      await request('查询所有分类', signal);
    },
    async interpret(text, signal) {
      if (!text.trim() || text.length > 1000)
        throw new Error('请输入 1–1000 个字符的管理请求。');
      return request(text.trim(), signal);
    },
  };
}

export interface AiPlan {
  intent: AiIntent;
  baseNavigation: string;
  targetId?: string;
  categoryId?: string;
  createdId?: string;
}

// Includes effective legacy data as well as ordering and unknown navigation fields.
export function aiNavigationVersion(navigation: NavigationPreferences): string {
  return JSON.stringify({
    ...navigation,
    catalog: favoriteCatalog(navigation),
  });
}

export interface AiPreview {
  kind: 'query' | 'plan';
  title: string;
  lines: string[];
  total: number;
  // IDs and baseline are resolved locally, never accepted from the model.
  plan?: AiPlan;
}
const fold = (s: string) => s.toLocaleLowerCase();
function unique<T>(items: T[], label: string): T {
  if (!items.length) throw new Error(`${label}不存在，请提供准确名称或网址。`);
  if (items.length > 1)
    throw new Error(`${label}不唯一，请提供完整网址或先在管理界面区分重名。`);
  return items[0]!;
}
export function previewAiIntent(
  raw: AiIntent,
  navigation: NavigationPreferences,
  bookmarks: readonly BookmarkNode[],
  bookmarksReady: boolean,
): AiPreview {
  const i = parseAiIntent(raw);
  const { categories, sites } = favoriteCatalog(navigation);
  const category = (name: string) =>
    unique(
      categories.filter((c) => fold(c.name) === fold(name)),
      '分类',
    );
  const site = () =>
    unique(
      sites.filter(
        (s) =>
          (fold(s.name) === fold(i.target) || s.url === i.target) &&
          (!i.category ||
            i.action === 'move_site' ||
            s.category === category(i.category).id),
      ),
      '网站',
    );
  if (i.action === 'unsupported')
    throw new Error(
      '本轮仅支持导航查询及网站、分类的单步计划预览；书签写入和多步操作尚未开放。',
    );
  if (i.action === 'query') {
    if (i.emptyOnly && i.scope !== 'categories') throw invalid();
    const terms = fold(i.target).split(/\s+/u).filter(Boolean);
    const matches = (s: string) =>
      !terms.length || terms.some((t) => fold(s).includes(t));
    let lines: string[];
    if (i.scope === 'bookmarks') {
      if (!bookmarksReady)
        throw new Error('原生书签尚不可用，请先在书签页面授权并完成加载。');
      lines = bookmarkEntries(bookmarks)
        .filter(
          (e) =>
            e.node.kind === 'bookmark' &&
            matches(`${e.node.name} ${e.node.url}`),
        )
        .map((e) => `${e.node.name} · ${e.path}`);
    } else if (i.scope === 'categories') {
      lines = categories
        .filter(
          (c) =>
            matches(c.name) &&
            (!i.emptyOnly || !sites.some((s) => s.category === c.id)),
        )
        .map(
          (c) =>
            `${c.name} · ${sites.filter((s) => s.category === c.id).length} 个网站`,
        );
    } else {
      const categoryId = i.category ? category(i.category).id : undefined;
      lines = sites
        .filter(
          (s) =>
            (!categoryId || s.category === categoryId) &&
            matches(
              `${s.name} ${s.url} ${categories.find((c) => c.id === s.category)?.name ?? ''}`,
            ),
        )
        .map(
          (s) =>
            `${s.name} · ${categories.find((c) => c.id === s.category)?.name ?? '未知分类'}`,
        );
    }
    return {
      kind: 'query',
      title: lines.length
        ? `本地查询：${lines.length} 项`
        : '本地查询：未找到匹配项',
      lines: lines.slice(0, 100),
      total: lines.length,
    };
  }
  const lines: string[] = [];
  const plan: AiPlan = {
    intent: i,
    baseNavigation: aiNavigationVersion(navigation),
    ...(i.action.startsWith('create_')
      ? { createdId: crypto.randomUUID() }
      : {}),
  };
  const name = (limit: number) => {
    if (!i.name || i.name.length > limit)
      throw new Error(`新名称需要为 1–${limit} 个字符。`);
  };
  if (i.action.endsWith('category')) {
    if (i.action !== 'delete_category') {
      name(80);
      if (
        i.name === '全部' ||
        categories.some((c) => fold(c.name) === fold(i.name))
      )
        throw new Error('分类名称已存在或不可用。');
    }
    if (i.action === 'create_category') {
      lines.push(`分类名称：${i.name}`, '预计影响：新增 1 个分类');
    } else {
      const target = category(i.target);
      plan.targetId = target.id;
      if (i.action === 'rename_category')
        lines.push(
          `分类：${target.name} → ${i.name}`,
          '预计影响：重命名 1 个分类',
        );
      else {
        if (sites.some((s) => s.category === target.id))
          throw new Error(
            '该分类仍有网站，请先在管理界面移动网站，再预览删除。',
          );
        lines.push(`删除分类：${target.name}`, '预计影响：删除 1 个空分类');
      }
    }
  } else {
    const target = i.action === 'create_site' ? undefined : site();
    if (target) {
      plan.targetId = target.id;
      lines.push(
        `目标网站：${target.name}`,
        `原网址：${target.url}`,
        `来源分类：${categories.find((c) => c.id === target.category)?.name ?? '未知分类'}`,
      );
    }
    if (i.action === 'create_site' || i.action === 'edit_site') {
      if (i.action === 'create_site' || i.name) name(120);
      if (i.action === 'edit_site' && !i.name && !i.url)
        throw new Error('请说明要修改的网站名称或网址；移动请单独描述。');
      lines.push(
        `网站名称：${target && i.name && target.name !== i.name ? `${target.name} → ${i.name}` : i.name || target!.name}`,
        `网址：${i.url ? validateWebsiteUrl(i.url) : target ? target.url : validateWebsiteUrl('')}`,
      );
    }
    if (i.action !== 'delete_site') {
      const destination =
        i.action === 'edit_site'
          ? categories.find((c) => c.id === target!.category)
          : i.category
            ? category(i.category)
            : undefined;
      if (!destination) throw new Error('请提供一个现有目标分类。');
      if (i.action === 'move_site' && target?.category === destination.id)
        throw new Error('网站已在该分类中。');
      plan.categoryId = destination.id;
      lines.push(`目标分类：${destination.name}`);
    }
    lines.push(
      `预计影响：${i.action === 'create_site' ? '新增' : i.action === 'delete_site' ? '删除' : i.action === 'move_site' ? '移动' : '编辑'} 1 个网站`,
    );
  }
  // Project through the existing business validators before offering confirmation.
  applyAiPlan(plan, navigation);
  return {
    kind: 'plan',
    title: (
      {
        create_category: '新建分类',
        rename_category: '重命名分类',
        delete_category: '删除分类',
        create_site: '新增网站',
        edit_site: '编辑网站',
        delete_site: '删除网站',
        move_site: '移动网站',
      } as const
    )[i.action],
    lines,
    total: 1,
    plan,
  };
}

/** Pure projection only: persistence and explicit user confirmation belong to UI. */
export function applyAiPlan(
  plan: AiPlan,
  navigation: NavigationPreferences,
): NavigationPreferences {
  const i = parseAiIntent(plan.intent);
  if (plan.baseNavigation !== aiNavigationVersion(navigation))
    throw new Error('数据已变化，此操作计划已过期，请重新生成并确认。');
  const catalog = favoriteCatalog(navigation);
  const target = catalog.sites.find((site) => site.id === plan.targetId);
  const targetCategory = catalog.categories.find(
    (category) => category.id === plan.targetId,
  );
  const destination = catalog.categories.find(
    (category) => category.id === plan.categoryId,
  );
  const requireSite = () => {
    if (
      !target ||
      !(fold(target.name) === fold(i.target) || target.url === i.target) ||
      ((i.action === 'edit_site' || i.action === 'delete_site') &&
        i.category &&
        fold(
          catalog.categories.find((category) => category.id === target.category)
            ?.name ?? '',
        ) !== fold(i.category))
    )
      throw new Error('目标网站已失效，请重新生成计划。');
    return target;
  };
  const requireCategory = () => {
    if (!targetCategory || fold(targetCategory.name) !== fold(i.target))
      throw new Error('目标分类已失效，请重新生成计划。');
    return targetCategory;
  };
  const requireDestination = () => {
    if (
      !destination ||
      (i.category
        ? fold(destination.name) !== fold(i.category)
        : i.action !== 'edit_site' || destination.id !== target?.category)
    )
      throw new Error('目标分类已失效，请重新生成计划。');
    return destination.id;
  };
  switch (i.action) {
    case 'create_category':
      if (!plan.createdId) throw invalid();
      return addCategory(navigation, plan.createdId, i.name);
    case 'rename_category':
      return renameCategory(navigation, requireCategory().id, i.name);
    case 'delete_category':
      return deleteCategory(navigation, requireCategory().id);
    case 'create_site':
      if (!plan.createdId) throw invalid();
      return addWebsite(navigation, plan.createdId, {
        name: i.name,
        url: i.url,
        category: requireDestination(),
      });
    case 'edit_site': {
      const site = requireSite();
      if (requireDestination() !== site.category) throw invalid();
      const fields = {
        name: i.name || site.name,
        url: i.url || site.url,
        category: site.category,
      };
      if (
        fields.name === site.name &&
        fields.url === site.url &&
        fields.category === site.category
      )
        throw new Error('修改内容与当前值相同。');
      return editWebsite(navigation, site.id, fields);
    }
    case 'move_site': {
      const site = requireSite();
      return editWebsite(navigation, site.id, {
        name: site.name,
        url: site.url,
        category: requireDestination(),
      });
    }
    case 'delete_site':
      return deleteWebsite(navigation, requireSite().id);
    default:
      throw invalid();
  }
}

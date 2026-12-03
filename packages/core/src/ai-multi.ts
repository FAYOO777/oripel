import { includesRequestUrl, userRequestUrls } from './ai-request-urls';
import {
  AI_MULTI_MAX_STEPS,
  applyAiPlan,
  aiNavigationVersion,
  parseAiIntent,
  type AiPlan,
  parseAiMultiIntent,
  parseAiExecutionSteps,
  previewAiIntent,
  type AiBindings,
  type AiIntent,
  type AiMultiIntent,
  type AiPreview,
  type AiPreviewOptions,
} from './ai';
import { favoriteCatalog } from './favorite-catalog';
import type { AiContextData, AiConversation } from './ai-context';

// Storage parsing preserves data but may reorder object properties. Array order
// remains significant; compare all effective/unknown fields without key order.
export function multiNavigationVersion(
  navigation: AiContextData['navigation'],
): string {
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, item]) => [key, sort(item)]),
      );
    return value;
  };
  return JSON.stringify(sort(JSON.parse(aiNavigationVersion(navigation))));
}
export type MultiStepState =
  'waiting' | 'running' | 'completed' | 'failed' | 'not_run' | 'unknown';
export interface MultiStepOutcome {
  state: MultiStepState;
  at: number | null;
  message: string;
}
export interface AiMultiExecutionPlan {
  readonly baseline: string;
  readonly steps: readonly AiPlan[];
}
export const multiStepLabel = (state: MultiStepState) =>
  ({
    waiting: '待执行',
    running: '执行中 · 结果未确认',
    completed: '已完成（已核验保存）',
    failed: '执行失败',
    not_run: '未执行',
    unknown: '结果未确认，请核查',
  })[state];
export function multiHistoryLines(
  preview: AiPreview,
  outcomes: MultiStepOutcome[] | undefined,
  state: string,
) {
  if (preview.kind !== 'multi') return preview.lines;
  return [
    `总操作数量：${preview.total}`,
    ...preview.steps!.flatMap((step, index) => {
      const outcome = outcomes?.[index];
      return [
        `步骤 ${index + 1}：${step.title}`,
        `状态：${multiStepLabel(outcome?.state ?? (state === 'running' ? 'unknown' : 'not_run'))}`,
        ...(outcome?.at
          ? [`操作时间：${new Date(outcome.at).toISOString()}`]
          : []),
        ...(outcome?.message ? [outcome.message] : []),
        `依赖：${step.dependsOn.join('、') || '无'}`,
        ...step.lines,
      ];
    }),
  ];
}
const approvals = new WeakMap<AiPreview, AiMultiExecutionPlan>();
const approved = new WeakSet<AiMultiExecutionPlan>();
export const getAiMultiPlan = (preview: AiPreview) => approvals.get(preview);
export function validateAiMultiPlan(
  plan: AiMultiExecutionPlan,
  navigation: AiContextData['navigation'],
) {
  if (
    !approved.has(plan) ||
    plan.steps.length < 2 ||
    plan.steps.length > AI_MULTI_MAX_STEPS
  )
    throw new Error('计划未经过本地完整校验，请重新生成。');
  if (plan.baseline !== multiNavigationVersion(navigation))
    throw new Error('数据已变化，多步骤计划已过期；未执行任何步骤。');
  let projected = navigation;
  for (const step of plan.steps) {
    const intent = parseAiIntent(step.intent);
    if (
      ![
        'create_category',
        'rename_category',
        'delete_category',
        'create_site',
        'edit_site',
        'move_site',
        'delete_site',
      ].includes(intent.action) ||
      step.bookmark
    )
      throw new Error('多步骤计划包含不允许的操作。');
    if (
      multiNavigationVersion(JSON.parse(step.baseNavigation)) !==
      multiNavigationVersion(projected)
    )
      throw new Error('步骤基线与完整计划不一致，请重新生成。');
    projected = applyAiPlan(
      { ...step, baseNavigation: aiNavigationVersion(projected) },
      projected,
    );
  }
}
/** Bind only outputs verified persisted by the caller, never virtual IDs. */
export function materializeAiMultiStep(
  template: AiPlan,
  navigation: AiContextData['navigation'],
  outputs: ReadonlyMap<string, string>,
): AiPlan {
  const id = (value: string) => outputs.get(value) ?? value;
  return {
    intent: { ...template.intent },
    baseNavigation: aiNavigationVersion(navigation),
    ...(template.targetId ? { targetId: id(template.targetId) } : {}),
    ...(template.categoryId ? { categoryId: id(template.categoryId) } : {}),
    ...(template.createdId ? { createdId: crypto.randomUUID() } : {}),
    ...(template.logo ? { logo: template.logo } : {}),
  };
}

const fold = (s: string) => s.toLocaleLowerCase();
const clean = (s: string) => s.replace(/[\s，,；;。！!：:]/gu, '');
const label = (s: string) =>
  s
    .trim()
    .replace(/^(?:请|帮我|把|将)+/u, '')
    .replace(/(?:网站|分别|都)$/u, '')
    .trim();
export function validateMultiSource(text: string, multi: AiMultiIntent) {
  if (/书签|文件夹|自动分类|自动整理|排序|去重/u.test(text))
    throw new Error(
      '指令包含本轮多步骤不支持的操作，整份计划已拒绝；请明确本地网站与分类操作。',
    );
  const clauses = text
    .split(/然后|接着|随后|之后|并且|并将|并把|[，,；;。\n]/u)
    .map(clean)
    .filter(Boolean)
    .reduce<string[]>((all, clause) => {
      if (
        /^(?:网址|地址|URL|名称|名字)(?:改成|改为|修改为)/iu.test(clause) &&
        all.length
      )
        all[all.length - 1] += clause;
      else all.push(clause);
      return all;
    }, []);
  const covered = multi.steps.map((s) => clean(s.source));
  if (
    covered.some((s) => !clauses.includes(s)) ||
    clauses.some((c) => !covered.includes(c))
  )
    throw new Error(
      '步骤来源未覆盖全部分句，无法确认计划范围；请分句明确全部操作。',
    );
  const positions = covered.map((s) => clauses.indexOf(s));
  if (
    positions.some(
      (position, index) => index > 0 && position < positions[index - 1]!,
    )
  )
    throw new Error('步骤顺序与原指令分句顺序不一致，请重新生成。');
  // Shared move clauses must cover every explicitly coordinated target, including
  // unknown names. A model cannot hide a missing target with complete=true.
  for (const clause of text.split(/然后|接着|随后|之后|[，,；;。\n]/u)) {
    const group =
      clause.match(
        /(?:把|将)(.+?)(?:分别|都)?(?:移动|移到|移进|移入|移至)/u,
      )?.[1] ?? clause.match(/(?:移动|修改|编辑)(.+?)(?:到|至|为|$)/u)?.[1];
    if (!group || !/和|与|、|以及/u.test(group)) continue;
    const names = group
      .split(/以及|和|与|、/u)
      .map(label)
      .filter(Boolean);
    if (
      names.some(
        (name) =>
          !multi.steps.some(
            (s) => fold(clean(s.intent.target)) === fold(clean(name)),
          ),
      )
    )
      throw new Error(
        '移动目标未全部包含在计划中，请明确每个目标；不会展示部分计划。',
      );
  }
}
/** Pure projection; a nonserializable local approval is required by the separate executor. */
export function previewAiMulti(
  raw: AiMultiIntent,
  text: string,
  data: AiContextData,
  context: AiConversation,
): AiPreview {
  const multi = parseAiMultiIntent(raw);
  validateMultiSource(text, multi);
  const urls = userRequestUrls(text);
  if (
    multi.steps.some(
      ({ intent }) => intent.url && !includesRequestUrl(urls, intent.url),
    )
  )
    throw new Error('请补充本次修改所用的准确网址，暂不生成多步骤计划。');
  return compileSteps(multi.steps, data, context, text);
}
/** Same local compiler and approvals; Plan drafts have no natural-language source contract. */
export function previewAiStructuredSteps(
  raw: unknown,
  data: AiContextData,
  options: AiPreviewOptions = {},
): AiPreview {
  return compileSteps(
    parseAiExecutionSteps(raw),
    data,
    undefined,
    undefined,
    options,
  );
}
function compileSteps(
  steps: Omit<AiMultiIntent['steps'][number], 'source'>[],
  data: AiContextData,
  context?: AiConversation,
  text?: string,
  options: AiPreviewOptions = {},
): AiPreview {
  let virtual = structuredClone(data.navigation);
  const outputs = new Map<
    string,
    { kind: 'sites' | 'categories'; id: string }
  >();
  const written = new Map<string, { step: string; created: boolean }>();
  const categoryRemovals = new Map<string, Set<string>>();
  const touchedSites = new Set<string>();
  const createdUrls = new Set<string>();
  const compiled: AiPlan[] = [];
  const summaries: NonNullable<AiPreview['steps']> = [];
  for (const [index, step] of steps.entries()) {
    const deps = new Set(step.dependsOn);
    if (
      [...deps].some((key) => !steps.slice(0, index).some((s) => s.key === key))
    )
      throw new Error(
        `步骤 ${index + 1} 存在循环、向后或未知依赖，整份计划已拒绝。`,
      );
    const catalog = favoriteCatalog(virtual);
    let i: AiIntent = { ...step.intent };
    const bindings: AiBindings = {};
    const resolve = (
      kind: 'sites' | 'categories',
      selector: string,
      filter?: string,
    ) => {
      const items = kind === 'sites' ? catalog.sites : catalog.categories;
      let id: string | undefined;
      if (selector.startsWith('@step:')) {
        const key = selector.slice(6),
          output = outputs.get(key);
        if (!output || output.kind !== kind)
          throw new Error(
            `步骤 ${index + 1} 的临时引用不存在、类型不符或尚未创建。`,
          );
        if (!deps.has(key))
          throw new Error(`步骤 ${index + 1} 未声明临时引用 ${key} 的依赖。`);
        id = output.id;
      } else if (selector.startsWith('@')) {
        if (!context) throw Error('草案引用尚未明确，请指定对象名称或步骤。');
        id = context.referenceForPreview(selector, kind, data);
      }
      const matches = items.filter(
        (n) =>
          (id
            ? n.id === id
            : fold(n.name) === fold(selector) ||
              ('url' in n && n.url === selector)) &&
          (!filter || ('category' in n && n.category === filter)),
      );
      if (matches.length !== 1)
        throw new Error(
          `步骤 ${index + 1} 的${kind === 'sites' ? '网站' : '分类'}${matches.length ? '有重名，请补充来源分类或完整网址' : '不存在或未指定，请补充准确目标'}；整份计划未生成。`,
        );
      const n = matches[0]!;
      const previous = written.get(`${kind}:${n.id}`);
      if (previous?.created && !selector.startsWith('@step:'))
        throw new Error('尚未创建的对象必须使用显式 @step:sN 临时引用。');
      if (previous) deps.add(previous.step);
      return n;
    };
    if (i.category) {
      const destination = resolve('categories', i.category);
      bindings.categoryId = destination.id;
      i = { ...i, category: destination.name };
    }
    let targetKey: string | undefined;
    if (!i.action.startsWith('create_')) {
      const kind = i.scope as 'sites' | 'categories';
      const n = resolve(
        kind,
        i.target,
        i.action === 'edit_site' ? bindings.categoryId : undefined,
      );
      bindings.targetId = n.id;
      i = { ...i, target: 'url' in n ? String(n.url) : n.name };
      targetKey = `${kind}:${n.id}`;
      const previous = written.get(targetKey);
      if (
        previous &&
        !(previous.created && step.intent.target === `@step:${previous.step}`)
      )
        throw new Error(
          `步骤 ${index + 1} 重复或冲突修改同一目标，请合并为一步。`,
        );
      if (kind === 'sites') touchedSites.add(n.id);
    }
    const preview = previewAiIntent(i, virtual, [], false, bindings, options);
    const plan = preview.plan;
    if (!plan || plan.bookmark) throw new Error('多步骤计划包含不支持的操作。');
    compiled.push(
      Object.freeze({ ...plan, intent: Object.freeze({ ...plan.intent }) }),
    );
    const next = applyAiPlan(plan, virtual);
    if (JSON.stringify(next) === JSON.stringify(virtual))
      throw new Error(`步骤 ${index + 1} 没有实际变更，请核对指令。`);
    if (
      (i.action === 'delete_site' || i.action === 'move_site') &&
      bindings.targetId
    ) {
      const sourceCategoryId = catalog.sites.find(
        (site) => site.id === bindings.targetId,
      )?.category;
      if (
        sourceCategoryId &&
        (i.action === 'delete_site' || sourceCategoryId !== bindings.categoryId)
      ) {
        let removals = categoryRemovals.get(sourceCategoryId);
        if (!removals) {
          removals = new Set<string>();
          categoryRemovals.set(sourceCategoryId, removals);
        }
        removals.add(step.key);
      }
    }
    if (i.action === 'delete_category' && bindings.targetId) {
      const removals = categoryRemovals.get(bindings.targetId);
      if (removals) {
        for (const removalStep of removals) deps.add(removalStep);
      }
    }
    virtual = next;
    if (i.action.startsWith('create_')) {
      const kind = i.scope as 'sites' | 'categories';
      outputs.set(step.key, { kind, id: plan.createdId! });
      targetKey = `${kind}:${plan.createdId!}`;
      if (kind === 'sites') {
        const url = favoriteCatalog(virtual).sites.find(
          (n) => n.id === plan.createdId,
        )!.url;
        if (createdUrls.has(url))
          throw new Error('多步骤计划重复新增相同网址，请明确不同操作。');
        createdUrls.add(url);
      }
    }
    written.set(targetKey!, {
      step: step.key,
      created: i.action.startsWith('create_'),
    });
    summaries.push({
      key: step.key,
      action: i.action,
      title: preview.title,
      lines: preview.lines,
      dependsOn: [...deps].sort(
        (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
      ),
      ...(preview.sitePreview ? { sitePreview: preview.sitePreview } : {}),
    });
  }
  // Known explicit website mentions must not be silently omitted by the model.
  for (const site of favoriteCatalog(data.navigation).sites) {
    if (
      text !== undefined &&
      (text.includes(site.name) || text.includes(site.url)) &&
      !touchedSites.has(site.id)
    ) {
      // Duplicate names are dealt with by local matching, not a guessed choice.
      if (
        favoriteCatalog(data.navigation).sites.filter(
          (n) => fold(n.name) === fold(site.name),
        ).length === 1
      )
        throw new Error(
          '指令中提及的网站未被全部纳入计划，请明确每一步；不会展示部分计划。',
        );
    }
  }
  const lines = [
    `总操作数量：${summaries.length}`,
    '计划待确认 · 尚未执行；确认整体计划后按序执行。',
    ...summaries.flatMap((s, index) => [
      `步骤 ${index + 1}：${s.title}`,
      ...(s.dependsOn.length
        ? [
            `依赖：${s.dependsOn.map((key) => `步骤 ${key.slice(1)}`).join('、')}`,
          ]
        : []),
      ...s.lines,
    ]),
  ];
  const result: AiPreview = {
    kind: 'multi',
    title: `多步骤计划 · ${summaries.length} 项`,
    total: summaries.length,
    lines,
    steps: summaries,
  };
  const approval = Object.freeze({
    baseline: multiNavigationVersion(data.navigation),
    steps: Object.freeze(compiled),
  });
  approved.add(approval);
  approvals.set(result, approval);
  return result;
}

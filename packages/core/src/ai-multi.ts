import {
  applyAiPlan,
  parseAiMultiIntent,
  previewAiIntent,
  type AiBindings,
  type AiIntent,
  type AiMultiIntent,
  type AiPreview,
} from './ai';
import { favoriteCatalog } from './favorite-catalog';
import type { AiContextData, AiConversation } from './ai-context';

const fold = (s: string) => s.toLocaleLowerCase();
const clean = (s: string) => s.replace(/[\s，,；;。！!：:]/gu, '');
const label = (s: string) =>
  s
    .trim()
    .replace(/^(?:请|帮我|把|将)+/u, '')
    .replace(/(?:网站|分别|都)$/u, '')
    .trim();
export function validateMultiSource(text: string, multi: AiMultiIntent) {
  if (
    /删(?:除|掉)?|移除|清空|书签|文件夹|自动分类|自动整理|排序|去重/u.test(text)
  )
    throw new Error(
      '指令包含本轮多步骤不支持的操作，整份计划已拒绝；请明确网站与分类的非删除操作。',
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
/** Pure virtual projection. No writer, persistence service or executable result. */
export function previewAiMulti(
  raw: AiMultiIntent,
  text: string,
  data: AiContextData,
  context: AiConversation,
): AiPreview {
  const multi = parseAiMultiIntent(raw);
  validateMultiSource(text, multi);
  let virtual = structuredClone(data.navigation);
  const outputs = new Map<
    string,
    { kind: 'sites' | 'categories'; id: string }
  >();
  const written = new Map<string, { step: string; created: boolean }>();
  const touchedSites = new Set<string>();
  const createdUrls = new Set<string>();
  const summaries: NonNullable<AiPreview['steps']> = [];
  for (const [index, step] of multi.steps.entries()) {
    const deps = new Set(step.dependsOn);
    if (
      [...deps].some(
        (key) => !multi.steps.slice(0, index).some((s) => s.key === key),
      )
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
      } else if (selector.startsWith('@'))
        id = context.referenceForPreview(selector, kind, data);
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
    const preview = previewAiIntent(i, virtual, [], false, bindings);
    const plan = preview.plan;
    if (!plan || plan.bookmark) throw new Error('多步骤计划包含不支持的操作。');
    const next = applyAiPlan(plan, virtual);
    if (JSON.stringify(next) === JSON.stringify(virtual))
      throw new Error(`步骤 ${index + 1} 没有实际变更，请核对指令。`);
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
      title: preview.title,
      lines: [
        ...preview.lines,
        ...(i.action.startsWith('create_')
          ? [`临时对象：@step:${step.key}（仅计划内，尚未创建）`]
          : []),
        ...[step.intent.target, step.intent.category]
          .filter((s) => s.startsWith('@step:'))
          .map((s) => `临时引用：${s}（尚未创建，仅计划内可用）`),
      ],
      dependsOn: [...deps].sort(),
    });
  }
  // Known explicit website mentions must not be silently omitted by the model.
  for (const site of favoriteCatalog(data.navigation).sites) {
    if (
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
    '计划预览 · 尚未执行；本轮不提供多步骤执行。',
    ...summaries.flatMap((s, index) => [
      `步骤 ${index + 1}：${s.title}`,
      `依赖：${s.dependsOn.length ? s.dependsOn.map((key) => `步骤 ${key.slice(1)}`).join('、') : '无'}`,
      ...s.lines,
    ]),
  ];
  return {
    kind: 'multi',
    title: `多步骤计划 · ${summaries.length} 项`,
    total: summaries.length,
    lines,
    steps: summaries,
  };
}

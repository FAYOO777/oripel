import {
  includesRequestUrl,
  trustedLocalUrls,
  userRequestUrls,
} from './ai-request-urls';
import {
  AI_MULTI_MAX_STEPS,
  applyAiPlan,
  aiNavigationVersion,
  AiUnchangedOrderError,
  parseAiIntent,
  isAiReorder,
  matchingAiBookmarkFolders,
  matchingAiSites,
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
import {
  applyBookmarkCommand,
  bookmarkWorkspaceEntries,
  bookmarkPlanVersion,
  bookmarkEntries,
  isHttpBookmark,
  type BookmarkNode,
  type BookmarkPlanCommand,
} from './bookmarks';
import { categorySites, orderedCategories } from './navigation';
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
export {
  multiHistoryLines,
  multiStepLabel,
  type MultiStepOutcome,
  type MultiStepState,
} from './ai-history';

export interface AiMultiExecutionPlan {
  readonly baseline: string;
  readonly steps: readonly AiPlan[];
}
const singleStepKeys = new WeakMap<AiPreview, string>();
export const getAiSingleStepKey = (preview: AiPreview) =>
  singleStepKeys.get(preview);

const approvals = new WeakMap<AiPreview, AiMultiExecutionPlan>();
const approved = new WeakSet<AiMultiExecutionPlan>();
export const getAiMultiPlan = (preview: AiPreview) => approvals.get(preview);
export function validateAiMultiPlan(
  plan: AiMultiExecutionPlan,
  navigation: AiContextData['navigation'],
  bookmarks?: readonly BookmarkNode[],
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
  let projectedBookmarks = bookmarks ? [...bookmarks] : undefined;
  const bookmarkOutputs = new Map<string, string>();
  for (const step of plan.steps) {
    const intent = parseAiIntent(step.intent);
    if (
      ![
        'create_category',
        'rename_category',
        'delete_category',
        'reorder_category',
        'create_site',
        'edit_site',
        'move_site',
        'reorder_site',
        'delete_site',
        'create_bookmark',
        'edit_bookmark',
        'move_bookmark',
        'delete_bookmark',
        'create_bookmark_folder',
        'rename_bookmark_folder',
        'move_bookmark_folder',
        'delete_bookmark_folder',
        'reorder_bookmark_folder',
      ].includes(intent.action)
    )
      throw new Error('多步骤计划包含不允许的操作。');
    if (step.bookmark) {
      if (projectedBookmarks) {
        const resolved = materializeBookmarkCommand(
          step.bookmark.command,
          bookmarkOutputs,
        );
        if (!step.createdId) {
          if (
            bookmarkPlanVersion(projectedBookmarks, resolved) !==
            step.bookmark.baseline
          )
            throw new Error(
              '书签数据已变化，多步骤计划已过期；未执行任何步骤。',
            );
        }
        const nextId = step.createdId ?? `virtual-${crypto.randomUUID()}`;
        if (step.createdId) bookmarkOutputs.set(step.createdId, nextId);
        projectedBookmarks = applyBookmarkCommand(
          projectedBookmarks,
          resolved,
          nextId,
        );
      }
      continue;
    }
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
function materializeBookmarkCommand(
  command: BookmarkPlanCommand,
  outputs: ReadonlyMap<string, string>,
): BookmarkPlanCommand {
  const id = (value: string) => outputs.get(value) ?? value;
  switch (command.type) {
    case 'create':
      return { ...command, parentId: id(command.parentId) };
    case 'update':
      return { ...command, id: id(command.id) };
    case 'move':
      return {
        ...command,
        id: id(command.id),
        parentId: id(command.parentId),
        fromParentId: id(command.fromParentId),
      };
    case 'delete':
      return { ...command, id: id(command.id) };
    case 'sort':
      return {
        ...command,
        parentId: id(command.parentId),
        before: command.before.map(id),
        order: command.order.map(id),
      };
  }
}
/** Bind only outputs verified persisted by the caller, never virtual IDs. */
export function materializeAiMultiStep(
  template: AiPlan,
  navigation: AiContextData['navigation'],
  outputs: ReadonlyMap<string, string>,
  bookmarks?: readonly BookmarkNode[],
): AiPlan {
  const id = (value: string) => outputs.get(value) ?? value;
  if (template.bookmark) {
    const command = materializeBookmarkCommand(
      template.bookmark.command,
      outputs,
    );
    const baseline = bookmarks
      ? bookmarkPlanVersion(bookmarks, command)
      : template.bookmark.baseline;
    // Rebase the projected fingerprint using only verified IDs. A live tree
    // read must not silently approve changes since the order was previewed.
    if (command.type === 'sort' && bookmarks) {
      const expected = JSON.stringify(
        (
          JSON.parse(template.bookmark.baseline) as {
            id: string;
            parentId?: string;
          }[]
        ).map((node) => ({
          ...node,
          id: id(node.id),
          ...(node.parentId === undefined
            ? {}
            : { parentId: id(node.parentId) }),
        })),
      );
      if (baseline !== expected)
        throw new Error('同级书签已变化，请重新生成排序计划。');
    }
    return {
      intent: { ...template.intent },
      baseNavigation: '',
      ...(template.createdId ? { createdId: template.createdId } : {}),
      bookmark: { command, baseline },
    };
  }
  return {
    intent: { ...template.intent },
    baseNavigation: aiNavigationVersion(navigation),
    ...(template.targetId ? { targetId: id(template.targetId) } : {}),
    ...(template.categoryId ? { categoryId: id(template.categoryId) } : {}),
    ...(template.createdId ? { createdId: crypto.randomUUID() } : {}),
    ...(template.logo !== undefined ? { logo: template.logo } : {}),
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
  if (/自动分类|自动整理/u.test(text))
    throw new Error(
      '指令包含本轮多步骤不支持的操作，整份计划已拒绝；请明确本地网站、分类或书签操作。',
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
  const urls = new Set([
    ...userRequestUrls(text),
    ...trustedLocalUrls(
      data.navigation,
      data.bookmarks,
      data.ready,
      data.bookmarkWorkspaceId,
    ),
  ]);
  if (
    multi.steps.some(
      ({ intent }) => intent.url && !includesRequestUrl(urls, intent.url),
    )
  )
    throw new Error('请补充本次修改所用的准确网址，暂不生成多步骤计划。');
  return compileSteps(multi.steps, data, context, text, { userUrls: urls });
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
  let virtualBookmarks = structuredClone(data.bookmarks);
  const outputs = new Map<
    string,
    { kind: 'sites' | 'categories' | 'bookmarks' | 'folders'; id: string }
  >();
  const written = new Map<string, { step: string; created: boolean }>();
  const categoryRemovals = new Map<string, Set<string>>();
  const folderRemovals = new Map<string, Set<string>>();
  const touchedSites = new Set<string>();
  const createdUrls = new Set<string>();
  const compiled: AiPlan[] = [];
  const skippedReorders = new Set<string>();
  let lastPreview: AiPreview | undefined;
  const summaries: NonNullable<AiPreview['steps']> = [];
  const timeline: Pick<AiContextData, 'navigation' | 'bookmarks'>[] = [];
  for (const [index, step] of steps.entries()) {
    timeline.push({ navigation: virtual, bookmarks: virtualBookmarks });
    const deps = new Set(step.dependsOn);
    if (
      [...deps].some((key) => !steps.slice(0, index).some((s) => s.key === key))
    )
      throw new Error(
        `步骤 ${index + 1} 存在循环、向后或未知依赖，整份计划已拒绝。`,
      );
    for (const key of skippedReorders) deps.delete(key);
    const catalog = favoriteCatalog(virtual);
    const bmEntries = data.ready
      ? bookmarkWorkspaceEntries(
          virtualBookmarks,
          data.bookmarkWorkspaceId,
          options.language ?? data.language ?? 'zh-CN',
        )
      : [];
    let i: AiIntent = { ...step.intent };
    const bindings: AiBindings = {};
    const isBookmarkStep =
      i.action.endsWith('bookmark') || i.action.endsWith('bookmark_folder');
    const resolve = (
      kind: 'sites' | 'categories' | 'bookmarks' | 'folders',
      selector: string,
      filter?: string,
    ): { id: string; name: string; url?: string; parentId?: string } => {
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
        if (!context || (kind !== 'sites' && kind !== 'categories'))
          throw Error('草案引用尚未明确，请指定对象名称或步骤。');
        id = context.referenceForPreview(selector, kind, data);
      }
      if (kind === 'bookmarks' || kind === 'folders') {
        if (!data.ready)
          throw new Error('原生书签尚不可用，请先在书签页面授权并完成加载。');
        if (kind === 'folders') {
          const matches = matchingAiBookmarkFolders(
            bmEntries,
            selector,
            data.bookmarkWorkspaceId,
            id,
          );
          if (matches.length !== 1)
            throw new Error(
              `步骤 ${index + 1} 的书签文件夹${matches.length ? '不唯一，请提供完整路径' : '不存在或未指定，请补充准确文件夹'}；整份计划未生成。`,
            );
          const n = matches[0]!;
          const previous = written.get(`folders:${n.node.id}`);
          if (previous) deps.add(previous.step);
          return {
            id: n.node.id,
            name: n.path,
            ...(n.node.parentId ? { parentId: n.node.parentId } : {}),
          };
        }
        const canonicalUrl = isHttpBookmark(selector)
          ? new URL(selector).href
          : undefined;
        const matches = bmEntries.filter(
          (e) =>
            e.node.kind === 'bookmark' &&
            (id
              ? e.node.id === id
              : canonicalUrl
                ? e.node.url === canonicalUrl
                : fold(e.node.name) === fold(selector) ||
                  e.node.url === selector) &&
            (!filter || e.node.parentId === filter),
        );
        if (matches.length !== 1)
          throw new Error(
            `步骤 ${index + 1} 的书签${matches.length ? '有重名，请补充来源文件夹或完整网址' : '不存在或未指定，请补充准确目标'}；整份计划未生成。`,
          );
        const n = matches[0]!;
        const bm = n.node as Extract<BookmarkNode, { kind: 'bookmark' }>;
        const previous = written.get(`bookmarks:${bm.id}`);
        if (previous?.created && !selector.startsWith('@step:'))
          throw new Error('尚未创建的书签须引用其创建步骤。');
        if (previous) deps.add(previous.step);
        return {
          id: bm.id,
          name: bm.name,
          url: bm.url,
          ...(bm.parentId ? { parentId: bm.parentId } : {}),
        };
      }
      const matches =
        kind === 'sites'
          ? matchingAiSites(catalog.sites, selector, {
              id,
              categoryId: filter,
              intent: i,
            })
          : catalog.categories.filter((category) =>
              id
                ? category.id === id
                : category.id === selector ||
                  fold(category.name) === fold(selector),
            );
      if (matches.length !== 1)
        throw new Error(
          `步骤 ${index + 1} 的${kind === 'sites' ? '网站' : '分类'}${matches.length ? '有重名，请补充来源分类或完整网址' : '不存在或未指定，请补充准确目标'}；整份计划未生成。`,
        );
      const n = matches[0]!;
      const previous = written.get(`${kind}:${n.id}`);
      if (
        kind === 'sites' &&
        previous?.created &&
        !selector.startsWith('@step:')
      )
        throw new Error('尚未创建的网站须引用其创建步骤。');
      if (previous) deps.add(previous.step);
      return {
        id: n.id,
        name: n.name,
        ...('url' in n ? { url: String(n.url) } : {}),
      };
    };
    if (isAiReorder(i.action)) {
      if (
        i.category &&
        !(isBookmarkStep && data.bookmarkWorkspaceId && i.category === 'Oripel')
      ) {
        const container = resolve(
          isBookmarkStep ? 'folders' : 'categories',
          i.category,
        );
        bindings.categoryId = container.id;
        i = { ...i, category: container.name };
      }
      // Sorting covers the category's members even when the projected order already matches.
      if (i.action === 'reorder_site' && bindings.categoryId)
        for (const site of catalog.sites)
          if (site.category === bindings.categoryId) touchedSites.add(site.id);
      let preview: AiPreview;
      try {
        preview = previewAiIntent(
          i,
          virtual,
          virtualBookmarks,
          data.ready,
          bindings,
          {
            ...options,
            language: options.language ?? data.language ?? 'zh-CN',
            bookmarkWorkspaceId: data.bookmarkWorkspaceId,
          },
        );
      } catch (error) {
        if (!(error instanceof AiUnchangedOrderError)) throw error;
        skippedReorders.add(step.key);
        continue;
      }
      const plan = preview.plan!;
      const command = plan.bookmark?.command;
      // A selected sort must keep every earlier step that changed its scope,
      // including removals and order changes that left no current item to bind to.
      const fingerprint = (state: (typeof timeline)[number]) => {
        if (command?.type === 'sort') {
          const parent = bookmarkEntries(state.bookmarks).find(
            (entry) => entry.node.id === command.parentId,
          );
          return parent?.node.kind === 'folder'
            ? JSON.stringify([
                parent.path,
                parent.node.children.map((child) => [
                  child.id,
                  child.name,
                  child.kind === 'bookmark' ? child.url : null,
                ]),
              ])
            : '';
        }
        const catalog = favoriteCatalog(state.navigation);
        if (i.action === 'reorder_category')
          return JSON.stringify(
            orderedCategories(
              state.navigation.categoryOrder,
              catalog.categories,
            ),
          );
        const categoryId = plan.categoryId!;
        return JSON.stringify([
          catalog.categories.find((category) => category.id === categoryId),
          categorySites(
            categoryId,
            state.navigation.siteOrder[categoryId],
            catalog.sites,
          ),
        ]);
      };
      let previous = fingerprint(timeline[0]!);
      for (let earlier = 1; earlier <= index; earlier++) {
        const current = fingerprint(timeline[earlier]!);
        if (current !== previous) deps.add(steps[earlier - 1]!.key);
        previous = current;
      }
      if (command)
        virtualBookmarks = applyBookmarkCommand(virtualBookmarks, command);
      else virtual = applyAiPlan(plan, virtual);
      lastPreview = preview;
      compiled.push(
        Object.freeze({ ...plan, intent: Object.freeze({ ...plan.intent }) }),
      );
      summaries.push({
        key: step.key,
        action: i.action,
        title: preview.title,
        lines: preview.lines,
        dependsOn: [...deps].sort(
          (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
        ),
        ...(preview.orderPreview ? { orderPreview: preview.orderPreview } : {}),
      });
      continue;
    }
    if (isBookmarkStep) {
      if (i.sourceFolder) {
        const src = resolve('folders', i.sourceFolder);
        bindings.sourceFolderId = src.id;
        i = { ...i, sourceFolder: src.name };
      }
      if (
        i.category &&
        !(data.bookmarkWorkspaceId && i.category === 'Oripel')
      ) {
        const dest = resolve('folders', i.category);
        bindings.categoryId = dest.id;
        i = { ...i, category: dest.name };
      }
      let targetKey: string | undefined;
      let sourceFolderId: string | undefined;
      if (!i.action.startsWith('create_')) {
        const targetKind = i.action.endsWith('bookmark_folder')
          ? 'folders'
          : 'bookmarks';
        const resolved = resolve(
          targetKind,
          i.target,
          targetKind === 'bookmarks' ? bindings.sourceFolderId : undefined,
        );
        bindings.targetId = resolved.id;
        sourceFolderId = resolved.parentId;
        i = {
          ...i,
          target: resolved.url ?? resolved.name,
        };
        targetKey = `${targetKind}:${resolved.id}`;
        const previous = written.get(targetKey);
        // resolve() already requires an explicit reference for a newly created bookmark.
        if (previous && !previous.created)
          throw new Error(
            `步骤 ${index + 1} 重复或冲突修改同一目标，请合并为一步。`,
          );
      }
      const preview = previewAiIntent(
        i,
        virtual,
        virtualBookmarks,
        data.ready,
        bindings,
        { ...options, bookmarkWorkspaceId: data.bookmarkWorkspaceId },
      );
      const plan = preview.plan;
      if (!plan?.bookmark) throw new Error('多步骤计划包含不支持的操作。');
      lastPreview = preview;
      compiled.push(
        Object.freeze({ ...plan, intent: Object.freeze({ ...plan.intent }) }),
      );
      if (
        (i.action === 'delete_bookmark' ||
          i.action === 'move_bookmark' ||
          i.action === 'delete_bookmark_folder' ||
          i.action === 'move_bookmark_folder') &&
        sourceFolderId &&
        (i.action.startsWith('delete_') ||
          sourceFolderId !== bindings.categoryId)
      ) {
        let removals = folderRemovals.get(sourceFolderId);
        if (!removals) {
          removals = new Set<string>();
          folderRemovals.set(sourceFolderId, removals);
        }
        removals.add(step.key);
      }
      if (i.action === 'delete_bookmark_folder' && bindings.targetId) {
        const removals = folderRemovals.get(bindings.targetId);
        if (removals) {
          for (const removalStep of removals) deps.add(removalStep);
        }
      }
      virtualBookmarks = applyBookmarkCommand(
        virtualBookmarks,
        plan.bookmark.command,
        plan.createdId,
      );
      if (i.action.startsWith('create_')) {
        const kind =
          i.action === 'create_bookmark_folder' ? 'folders' : 'bookmarks';
        outputs.set(step.key, { kind, id: plan.createdId! });
        targetKey = `${kind}:${plan.createdId!}`;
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
      });
      continue;
    }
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
        i.action === 'edit_site' || i.action === 'delete_site'
          ? bindings.categoryId
          : undefined,
      );
      bindings.targetId = n.id;
      i = { ...i, target: n.url ?? n.name };
      targetKey = `${kind}:${n.id}`;
      const previous = written.get(targetKey);
      // resolve() already requires an explicit reference for a newly created site.
      if (previous && !previous.created)
        throw new Error(
          `步骤 ${index + 1} 重复或冲突修改同一目标，请合并为一步。`,
        );
      if (kind === 'sites') touchedSites.add(n.id);
    }
    const preview = previewAiIntent(
      i,
      virtual,
      virtualBookmarks,
      data.ready,
      bindings,
      options,
    );
    const plan = preview.plan;
    if (!plan || plan.bookmark) throw new Error('多步骤计划包含不支持的操作。');
    lastPreview = preview;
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
  if (!lastPreview) throw new AiUnchangedOrderError();
  if (compiled.length === 1) {
    singleStepKeys.set(lastPreview, summaries[0]!.key);
    return lastPreview;
  }
  const stepNumbers = new Map(
    summaries.map(({ key }, index) => [key, index + 1]),
  );
  const lines = [
    `总操作数量：${summaries.length}`,
    '计划待确认 · 尚未执行；确认整体计划后按序执行。',
    ...summaries.flatMap((s, index) => [
      `步骤 ${index + 1}：${s.title}`,
      ...(s.dependsOn.length
        ? [
            `依赖：${s.dependsOn.map((key) => `步骤 ${stepNumbers.get(key)}`).join('、')}`,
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

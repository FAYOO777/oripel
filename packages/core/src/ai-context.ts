import { includesRequestUrl, userRequestUrls } from './ai-request-urls';
import {
  parseAiIntent,
  applyAiPlan,
  aiNavigationVersion,
  previewAiIntent,
  type AiIntent,
  type AiPlan,
  type AiPreview,
  type AiRequestContext,
  type AiBindings,
} from './ai';
import { favoriteCatalog } from './favorite-catalog';
import { bookmarkWorkspaceEntries, type BookmarkNode } from './bookmarks';
import type { NavigationPreferences } from './navigation';
import type { AppLanguage } from './i18n';
import type { Preferences } from './preferences';

type Kind = 'sites' | 'categories' | 'bookmarks' | 'folders';
interface Reference {
  kind: Kind;
  id: string;
  version: string;
}
export interface AiContextData {
  navigation: NavigationPreferences;
  bookmarks: readonly BookmarkNode[];
  ready: boolean;
  language?: AppLanguage;
  preferences?: Preferences;
  bookmarkWorkspaceId?: string | undefined;
}
type Candidate = {
  kind: Kind;
  id: string;
  name: string;
  url: string;
  parent: string;
  path: string;
  version: string;
};
const fold = (s: string) => s.toLocaleLowerCase();
const refers = /它|这个|那个|这些|那些|刚才|里面|其中|过去|改成|改为|再改/u;
const replay =
  /^(?:请)?(?:继续|再来一次|再做一次|重复执行|重试操作)[。！!\s]*$/u;
const newInstruction =
  /^(?:请|帮我|请帮我)?\s*(?:查找|找到|查询|列出|查|找|新增|新建|创建|删除|收藏|把|将)/u;
const alias = (s: string) => /^@(?:current|destination)$/u.test(s);
function candidates(data: AiContextData): Candidate[] {
  const c = favoriteCatalog(data.navigation);
  return [
    ...c.categories.map((n) => ({
      kind: 'categories' as const,
      id: n.id,
      name: n.name,
      url: '',
      parent: '',
      path: n.name,
      version: JSON.stringify(n),
    })),
    ...c.sites.map((n) => ({
      kind: 'sites' as const,
      id: n.id,
      name: n.name,
      url: n.url,
      parent: n.category,
      path: c.categories.find((p) => p.id === n.category)?.name ?? '',
      version: JSON.stringify(n),
    })),
    ...(data.ready
      ? bookmarkWorkspaceEntries(
          data.bookmarks,
          data.bookmarkWorkspaceId,
          data.language ?? 'zh-CN',
        )
          .filter((e) => e.node.kind !== 'separator')
          .map((e) => ({
            kind:
              e.node.kind === 'folder'
                ? ('folders' as const)
                : ('bookmarks' as const),
            id: e.node.id,
            name: e.name,
            url: e.node.kind === 'bookmark' ? e.node.url : '',
            parent: e.node.parentId ?? '',
            path: e.path,
            version: JSON.stringify([
              e.node.name,
              e.node.kind === 'bookmark' ? e.node.url : '',
              e.node.parentId,
              e.path,
              e.editable,
              e.canAdd,
            ]),
          }))
      : []),
  ];
}
const reference = (n: Candidate): Reference => ({
  kind: n.kind,
  id: n.id,
  version: n.version,
});
class Clarification extends Error {}
/** Runtime-only references. No records, executable plans or full catalogs retained. */
export class AiConversation {
  get awaitingClarification() {
    return Boolean(this.pending);
  }
  private afterNative: { id: string; version: string } | undefined;
  private contextSent = false;
  private target: Reference | undefined;
  private destination: Reference | undefined;
  private pending:
    | { intent: AiIntent; target?: Reference; destination?: Reference }
    | undefined;
  /** A read-only planning request must not advance the live single-step context. */
  forPreview() {
    const copy = new AiConversation();
    copy.target = this.target;
    copy.destination = this.destination;
    copy.afterNative = this.afterNative;
    return copy;
  }
  referenceForPreview(
    selector: string,
    kind: 'sites' | 'categories',
    data: AiContextData,
  ): string {
    const ref =
      selector === '@current'
        ? this.target
        : selector === '@destination'
          ? this.destination
          : undefined;
    if (!this.contextSent || !ref || ref.kind !== kind)
      throw new Error('计划中的指代对象不明确或类型不符，请补充准确目标。');
    return this.check(ref, candidates(data))!.id;
  }
  clear() {
    this.contextSent = false;
    this.afterNative = undefined;
    this.target = undefined;
    this.destination = undefined;
    this.pending = undefined;
  }
  private check(ref: Reference | undefined, all: Candidate[]) {
    if (!ref) return undefined;
    const found = all.find((n) => n.kind === ref.kind && n.id === ref.id);
    if (!found || found.version !== ref.version) {
      this.clear();
      throw new Error('刚才引用的对象已变化或不存在，请重新指定目标。');
    }
    return found;
  }
  prepare(text: string, data: AiContextData): AiRequestContext | undefined {
    if (replay.test(text)) {
      this.pending = undefined;
      throw new Error('不会重放之前的操作，请明确说明本次目标和单步修改内容。');
    }
    if (
      this.pending &&
      newInstruction.test(text) &&
      !/它|这个|那个|刚才|里面|其中|过去/u.test(text)
    )
      this.pending = undefined;
    this.contextSent = false;
    if (!this.pending && !refers.test(text)) return undefined;
    this.contextSent = true;
    const all = candidates(data);
    if (this.afterNative) {
      const expected = this.afterNative;
      const found = all.find(
        (n) => n.kind === 'bookmarks' && n.id === expected.id,
      );
      if (!found || found.version !== expected.version) {
        this.clear();
        throw new Error('书签结果尚未同步或已变化，请重新查询目标后再引用。');
      }
      this.target = reference(found);
      this.afterNative = undefined;
    }
    const t = this.check(this.target, all),
      d =
        /过去|那里|那个分类|那个文件夹/u.test(text) ||
        (this.pending &&
          Object.values(this.pending.intent).includes('@destination'))
          ? this.check(this.destination, all)
          : undefined;
    const context: AiRequestContext = {
      ...(t
        ? { target: { scope: t.kind, selector: '@current' as const } }
        : {}),
      ...(d && (d.kind === 'categories' || d.kind === 'folders')
        ? { destination: { scope: d.kind, selector: '@destination' as const } }
        : {}),
      ...(this.pending ? { pending: this.pending.intent } : {}),
    };
    return context;
  }
  resolve(raw: AiIntent, text: string, data: AiContextData): AiPreview {
    let i = parseAiIntent(raw);
    const all = candidates(data);
    const bindings: AiBindings = {};
    const previous = this.pending;
    const urls = userRequestUrls(text);
    if (previous?.intent.url)
      for (const url of userRequestUrls(previous.intent.url)) urls.add(url);
    const guessedUrl = Boolean(i.url && !includesRequestUrl(urls, i.url));
    if (guessedUrl) i = { ...i, url: '' };
    // A supplement may fill fields, but cannot change the outstanding operation.
    if (previous) {
      this.check(previous.target, all);
      this.check(previous.destination, all);
      if (
        i.action !== previous.intent.action ||
        i.scope !== previous.intent.scope
      )
        throw new Error('补充信息未能对应原请求，请明确重新描述本次单步操作。');
      for (const field of [
        'target',
        'name',
        'url',
        'category',
        'sourceFolder',
      ] as const) {
        const old = previous.intent[field];
        if (old && !alias(old) && i[field] && i[field] !== old) {
          const selectorKind: Kind | undefined =
            field === 'target'
              ? i.scope
              : field === 'sourceFolder' ||
                  (field === 'category' && i.scope === 'bookmarks')
                ? 'folders'
                : field === 'category'
                  ? 'categories'
                  : undefined;
          const selects = (n: Candidate, value: string) =>
            fold(n.name) === fold(value) ||
            n.url === value ||
            (selectorKind === 'folders' && fold(n.path) === fold(value));
          // A full path/URL may refine an ambiguous selector, but must still
          // describe a candidate allowed by the original request.
          if (
            !selectorKind ||
            !all.some(
              (n) =>
                n.kind === selectorKind &&
                selects(n, old) &&
                selects(n, i[field]!),
            )
          )
            throw new Error(
              '补充信息改变了原请求的目标或修改内容，请重新描述完整指令。',
            );
        }
        if (!i[field] && old) i = { ...i, [field]: old };
      }
    }
    const pendingIntent = i;
    let matched: Candidate | undefined, destination: Candidate | undefined;
    const choose = (
      kind: Kind,
      selector: string,
      label: string,
      filter?: (n: Candidate) => boolean,
    ): Candidate => {
      if (!selector)
        throw new Clarification(
          `请补充${label}的准确名称${kind === 'bookmarks' || kind === 'folders' ? '及所在文件夹或完整路径' : ''}。`,
        );
      const ref =
        selector === '@current'
          ? this.target
          : selector === '@destination'
            ? this.destination
            : undefined;
      if (alias(selector)) {
        if (!this.contextSent)
          throw new Clarification('本条指令未提供引用上下文，请明确目标。');
        if (!ref || ref.kind !== kind)
          throw new Clarification(
            `无法确定所指的${label}，请明确名称及对象类型。`,
          );
        const found = this.check(ref, all)!;
        if (filter && !filter(found))
          throw new Clarification('引用对象与指定来源不一致，请重新明确目标。');
        return found;
      }
      const url = /^https?:\/\//iu.test(selector)
        ? (() => {
            try {
              return new URL(selector).href;
            } catch {
              return selector;
            }
          })()
        : '';
      const list = all.filter(
        (n) =>
          n.kind === kind &&
          (url && kind === 'bookmarks'
            ? n.url === url
            : fold(n.name) === fold(selector) ||
              n.url === selector ||
              (kind === 'folders' && fold(n.path) === fold(selector))) &&
          (!filter || filter(n)),
      );
      if (list.length !== 1)
        throw new Clarification(
          list.length
            ? `${label}有重名，请补充${kind === 'sites' ? '来源分类或完整网址' : kind === 'bookmarks' ? '所在文件夹的名称或完整路径' : '完整路径或先在管理界面区分重名'}。`
            : `${label}不存在，请补充准确名称或网址。`,
        );
      return list[0]!;
    };
    try {
      if (i.scope === 'bookmarks' && !data.ready)
        throw new Error('原生书签尚不可用，请先授权并完成加载。');
      if (i.action !== 'query' && /这些|那些|它们|批量/u.test(text))
        throw new Error('仅支持一次一项修改，请明确单个目标。');
      const noun = text.match(
        /^(?:请|帮我)?(?:把|将|删除|找到|查找|查询|查看)?\s*(?:这个|那个|刚才那个)(网站|分类|书签)/u,
      )?.[1];
      const statedKind =
        noun === '网站'
          ? 'sites'
          : noun === '分类'
            ? 'categories'
            : noun === '书签'
              ? 'bookmarks'
              : undefined;
      if (
        statedKind &&
        !/里面|其中/u.test(text) &&
        (statedKind !== i.scope || this.target?.kind !== statedKind)
      )
        throw new Clarification(
          '引用的对象类型不符，请明确网站、分类或书签的名称。',
        );
      // Pronouns cannot bypass local reference/type checks even if a model
      // returns a guessed name instead of the agreed placeholder.
      if (
        !previous &&
        /它|刚才那个|这个(?:网站|书签|分类)|那个(?:网站|书签|分类)/u.test(
          text,
        ) &&
        !i.action.startsWith('create_') &&
        !/里面|其中/u.test(text)
      ) {
        if (!this.target || this.target.kind !== i.scope)
          throw new Clarification(
            '无法确定所指对象，请明确网站、分类或书签的名称。',
          );
        i = { ...i, target: '@current' };
      }
      if (!previous && /里面|其中/u.test(text) && i.action === 'query') {
        if (this.target?.kind !== 'categories')
          throw new Clarification('无法确定所指分类，请明确分类名称。');
        i = { ...i, scope: 'sites', target: '', category: '@current' };
      }
      if (
        /过去/u.test(text) &&
        (i.action === 'move_site' || i.action === 'move_bookmark')
      )
        i = { ...i, category: '@destination' };
      const folderQuery =
        i.action === 'query' &&
        i.scope === 'bookmarks' &&
        !i.sourceFolder &&
        !previous &&
        /(?:找到|查找|查询|查看|找|查).*?(?:文件夹|目录)/u.test(text);
      if (folderQuery) {
        destination = choose('folders', i.target, '书签文件夹');
        this.destination = reference(destination);
        this.pending = undefined;
        return {
          kind: 'query',
          title: '本地查询：书签文件夹',
          lines: [destination.path],
          total: 1,
        };
      }
      // Normalize aliases/explicit selections to current values, retaining local IDs.
      if (i.category) {
        destination = choose(
          i.scope === 'bookmarks' ? 'folders' : 'categories',
          i.category,
          i.scope === 'bookmarks' ? '目标文件夹' : '分类',
        );
        bindings.categoryId = destination.id;
        i = {
          ...i,
          category:
            i.scope === 'bookmarks' ? destination.path : destination.name,
        };
      }
      if (i.sourceFolder) {
        const source = choose('folders', i.sourceFolder, '来源文件夹');
        bindings.sourceFolderId = source.id;
        i = { ...i, sourceFolder: source.path };
      }
      if (
        i.action !== 'query' &&
        !i.action.startsWith('create_') &&
        i.action !== 'unsupported'
      ) {
        const source = bindings.sourceFolderId;
        matched = choose(
          i.scope,
          i.target,
          i.scope === 'sites'
            ? '网站'
            : i.scope === 'categories'
              ? '分类'
              : '书签',
          (n) =>
            (!source || n.parent === source) &&
            (!(i.scope === 'sites' && i.category && i.action !== 'move_site') ||
              n.parent === bindings.categoryId),
        );
        if (previous?.target && matched.id !== previous.target.id)
          throw new Error('补充信息改变了已定位目标，请重新描述完整指令。');
        bindings.targetId = matched.id;
        i = { ...i, target: matched.url || matched.name };
      } else if (i.action === 'query' && alias(i.target)) {
        matched = choose(i.scope, i.target, '查询对象');
        bindings.targetId = matched.id;
        i = { ...i, target: matched.url || matched.name };
      }
      if (guessedUrl)
        throw new Clarification('请提供本次修改所用的 HTTP / HTTPS 完整网址。');
      if (i.action.startsWith('create_') && !i.name)
        throw new Clarification('请补充新名称。');
      if (
        (i.action === 'create_site' || i.action === 'create_bookmark') &&
        !i.url
      )
        throw new Clarification('请补充有效的 HTTP / HTTPS 完整网址。');
      if (
        ((i.action === 'edit_site' || i.action === 'edit_bookmark') &&
          !i.name &&
          !i.url) ||
        (i.action === 'rename_category' && !i.name)
      )
        throw new Clarification('请补充要修改的新名称或网址。');
      if (
        [
          'create_site',
          'move_site',
          'create_bookmark',
          'move_bookmark',
        ].includes(i.action) &&
        !i.category &&
        !(data.bookmarkWorkspaceId && i.action === 'create_bookmark')
      )
        throw new Clarification('请补充现有目标分类或书签文件夹。');
      const result = previewAiIntent(
        i,
        data.navigation,
        data.bookmarks,
        data.ready,
        bindings,
        {
          bookmarkWorkspaceId: data.bookmarkWorkspaceId,
          language: data.language ?? 'zh-CN',
        },
      );
      if (i.action === 'query' && !matched && i.target) {
        const terms = fold(i.target).split(/\s+/u).filter(Boolean);
        const list = all.filter(
          (n) =>
            n.kind === i.scope &&
            (!bindings.categoryId || n.parent === bindings.categoryId) &&
            (!bindings.sourceFolderId ||
              n.parent === bindings.sourceFolderId) &&
            terms.some((term) =>
              fold(
                n.kind === 'categories'
                  ? n.name
                  : n.kind === 'bookmarks'
                    ? `${n.name} ${n.url}`
                    : `${n.name} ${n.url} ${n.path}`,
              ).includes(term),
            ),
        );
        if (result.total === 1 && list.length === 1) matched = list[0];
        else if (
          list.length > 1 &&
          list.filter((n) => fold(n.name) === fold(i.target)).length > 1
        )
          throw new Clarification(
            '查询对象有重名，请补充来源分类、完整网址或书签所在文件夹。',
          );
      }
      // Only one clearly resolved object becomes the reference, never a list.
      this.afterNative = undefined;
      this.target = matched ? reference(matched) : undefined;
      if (matched?.kind === 'categories' || matched?.kind === 'folders')
        this.destination = reference(matched);
      else if (destination) this.destination = reference(destination);
      this.pending = undefined;
      return result;
    } catch (error) {
      if (!(error instanceof Clarification)) {
        this.pending = undefined;
        throw error;
      }
      // Keep validated IDs, not executable plans. Clear ambiguous old references.
      this.target = matched ? reference(matched) : previous?.target;
      if (destination) this.destination = reference(destination);
      this.pending = {
        intent: pendingIntent,
        ...(this.target ? { target: this.target } : {}),
        ...(this.destination ? { destination: this.destination } : {}),
      };
      return {
        kind: 'query',
        title: '需要补充信息',
        lines: [error.message],
        total: 0,
      };
    }
  }
  committed(plan: AiPlan, data: AiContextData) {
    if (
      !plan.bookmark &&
      aiNavigationVersion(data.navigation) === plan.baseNavigation
    )
      data = { ...data, navigation: applyAiPlan(plan, data.navigation) };
    const all = candidates(data);
    const command = plan.bookmark?.command;
    const kind: Kind = command ? 'bookmarks' : plan.intent.scope;
    const id =
      command && 'id' in command
        ? command.id
        : (plan.targetId ?? plan.createdId);
    // The native writer intentionally returns no created ID. Do not infer it
    // from a title/URL: a later explicit query can establish that reference.
    const found = all.find((n) => n.kind === kind && n.id === id);
    this.afterNative = undefined;
    if (
      found &&
      command &&
      (command.type === 'update' || command.type === 'move')
    ) {
      // Native verification can finish before the onChanged tree render. Retain
      // only the expected fields and stable ID, then bind the fresh snapshot on
      // the next reference. Never pin the pre-write render as the new baseline.
      const name =
        command.type === 'update'
          ? command.title || command.url || found.url
          : found.name;
      const url =
        command.type === 'update' ? (command.url ?? found.url) : found.url;
      const parent = command.type === 'move' ? command.parentId : found.parent;
      const folder = all.find((n) => n.kind === 'folders' && n.id === parent);
      if (!folder) {
        this.clear();
        return;
      }
      const path = folder.path ? `${folder.path} / ${name}` : name;
      this.afterNative = {
        id: found.id,
        version: JSON.stringify([name, url, parent, path, true, false]),
      };
    }
    this.target = found ? reference(found) : undefined;
    if (found?.kind === 'categories') this.destination = reference(found);
    this.pending = undefined;
  }
}

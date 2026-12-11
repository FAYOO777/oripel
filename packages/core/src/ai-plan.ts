import { includesRequestUrl, trustedLocalUrls } from './ai-request-urls';
import { parseDiscussion, type Draft } from './ai-discussion';
import { previewAiSettingsPlan } from './ai-settings';
import {
  AI_MULTI_MAX_STEPS,
  AiNoChangeError,
  AiUnchangedOrderError,
  previewAiIntent,
  type AiPreview,
  type AiPreviewOptions,
} from './ai';
import { getAiMultiPlan, previewAiStructuredSteps } from './ai-multi';
import { translate } from './i18n';
import type { AiContextData } from './ai-context';

/** Compile every structured step, never a subset or model-provided business ID.
 * The returned local approval is still not user authorization to execute. */
export function compileDraft(
  raw: Draft,
  data: AiContextData,
  urls: ReadonlySet<string>,
  options: AiPreviewOptions = {},
): AiPreview {
  const language = options.language ?? data.language ?? 'zh-CN';
  let draft: Draft;
  try {
    draft = parseDiscussion({ message: '', query: null, draft: raw }).draft!;
  } catch {
    throw Error('草案中的步骤或参数不明确，请继续补充。');
  }
  if (
    draft.status !== 'complete' ||
    draft.missing.length ||
    draft.unhandled.length
  )
    throw Error('草案尚未完整，请先补充缺失信息或未处理要求。');
  if (
    (!draft.steps.length && !draft.settings) ||
    draft.steps.length > AI_MULTI_MAX_STEPS
  )
    throw Error(
      `当前执行能力为单步或 2–${AI_MULTI_MAX_STEPS} 步，请通过对话拆分整份草案；不会只执行其中一部分。`,
    );
  const allowedUrls = new Set([
    ...urls,
    ...trustedLocalUrls(
      data.navigation,
      data.bookmarks,
      data.ready,
      data.bookmarkWorkspaceId,
    ),
  ]);
  for (const step of draft.steps) {
    if (
      step.intent.url &&
      (step.intent.action.endsWith('bookmark') ||
        step.intent.scope === 'bookmarks') &&
      !includesRequestUrl(allowedUrls, step.intent.url)
    )
      throw Error('请在对话中提供或确认准确的书签网址，再生成最终计划。');
  }
  const settingsPreview = draft.settings
    ? (() => {
        if (!data.preferences) {
          throw Error('当前无法读取设置上下文，请重试。');
        }
        try {
          return previewAiSettingsPlan(
            draft.settings,
            data.preferences,
            language,
          );
        } catch (error) {
          if (error instanceof AiNoChangeError && draft.steps.length)
            return null;
          throw error;
        }
      })()
    : null;
  const previewOptions: AiPreviewOptions = {
    ...options,
    language,
    userUrls: allowedUrls,
    bookmarkWorkspaceId: data.bookmarkWorkspaceId,
  };
  function settingsOnly(): AiPreview {
    const sp = settingsPreview!;
    return {
      kind: 'plan',
      title: sp.title,
      lines: sp.lines,
      total: sp.plan.changes.length,
      settingsPlan: sp.plan,
    };
  }
  let navPreview: AiPreview;
  try {
    if (!draft.steps.length) return settingsOnly();
    if (draft.steps.length > 1) {
      navPreview = previewAiStructuredSteps(draft.steps, data, previewOptions);
    } else {
      const step = draft.steps[0]!;
      if (
        step.dependsOn.length ||
        [step.intent.target, step.intent.category].some((s) =>
          s.startsWith('@'),
        )
      )
        throw Error('单步目标或依赖未明确，请补充准确对象。');
      navPreview = previewAiIntent(
        step.intent,
        data.navigation,
        data.bookmarks,
        data.ready,
        {},
        previewOptions,
      );
      if (navPreview.kind !== 'plan' || !navPreview.plan)
        throw Error('此草案尚无可执行的业务修改，请继续讨论。');
    }
  } catch (error) {
    if (
      settingsPreview &&
      (error instanceof AiUnchangedOrderError ||
        (draft.steps.length === 1 && error instanceof AiNoChangeError))
    )
      return settingsOnly();
    throw error;
  }
  if (!settingsPreview) return navPreview;
  const hasBookmark = Boolean(
    navPreview.plan?.bookmark ||
    getAiMultiPlan(navPreview)?.steps.some((step) => step.bookmark),
  );
  // Mutate in-place so WeakMap-keyed multi-step approvals remain associated with navPreview.
  navPreview.settingsPlan = settingsPreview.plan;
  navPreview.title = translate(
    language,
    hasBookmark ? 'ai.preview.mixedBookmarks' : 'ai.preview.mixedNavigation',
  );
  navPreview.lines = [
    translate('zh-CN', 'ai.message.settingsSection'),
    ...settingsPreview.lines,
    translate(
      'zh-CN',
      hasBookmark
        ? 'ai.message.bookmarksSection'
        : 'ai.message.navigationSection',
    ),
    ...navPreview.lines,
  ];
  navPreview.total =
    settingsPreview.plan.changes.length + (navPreview.steps?.length ?? 1);
  return navPreview;
}

import { includesRequestUrl } from './ai-request-urls';
import { parseDiscussion, type Draft } from './ai-discussion';
import { previewAiSettingsPlan } from './ai-settings';
import { previewAiIntent, type AiPreview, type AiPreviewOptions } from './ai';
import { previewAiStructuredSteps } from './ai-multi';
import type { AiContextData } from './ai-context';

/** Compile every structured step, never a subset or model-provided business ID.
 * The returned local approval is still not user authorization to execute. */
export function compileDraft(
  raw: Draft,
  data: AiContextData,
  urls: ReadonlySet<string>,
  options: AiPreviewOptions = {},
): AiPreview {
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
  if (draft.settings) {
    if (draft.steps.length) {
      throw Error('同一草案同时包含设置调整和导航管理步骤，请先分步确认。');
    }
    if (!data.preferences) {
      throw Error('当前无法读取设置上下文，请重试。');
    }
    const sp = previewAiSettingsPlan(draft.settings, data.preferences);
    return {
      kind: 'plan',
      title: sp.title,
      lines: sp.lines,
      total: sp.plan.changes.length,
      settingsPlan: sp.plan,
    };
  }
  if (!draft.steps.length || draft.steps.length > 5)
    throw Error(
      '当前执行能力为单步或 2–5 步，请通过对话拆分整份草案；不会只执行其中一部分。',
    );
  for (const step of draft.steps) {
    if (
      step.intent.url &&
      (step.intent.action.endsWith('bookmark') ||
        step.intent.scope === 'bookmarks') &&
      !includesRequestUrl(urls, step.intent.url)
    )
      throw Error('请在对话中提供或确认准确的书签网址，再生成最终计划。');
  }
  const previewOptions: AiPreviewOptions = { ...options, userUrls: urls };
  if (draft.steps.length > 1)
    return previewAiStructuredSteps(draft.steps, data, previewOptions);
  const step = draft.steps[0]!;
  if (
    step.dependsOn.length ||
    [step.intent.target, step.intent.category].some((s) => s.startsWith('@'))
  )
    throw Error('单步目标或依赖未明确，请补充准确对象。');
  const preview = previewAiIntent(
    step.intent,
    data.navigation,
    data.bookmarks,
    data.ready,
    {},
    previewOptions,
  );
  if (preview.kind !== 'plan' || !preview.plan)
    throw Error('此草案尚无可执行的业务修改，请继续讨论。');
  return preview;
}

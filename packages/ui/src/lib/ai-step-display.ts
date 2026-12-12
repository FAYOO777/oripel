import { translate, type AppLanguage } from '@oripel/core/i18n';
import type { HistoryStepItem } from '@oripel/core/ai-history';

const findFieldValue = (lines: readonly string[], prefix: RegExp) => {
  return (
    lines
      .find((line) => prefix.test(line) && !/@step:s\d+/iu.test(line))
      ?.replace(prefix, '')
      .trim() ?? ''
  );
};

export function describeAiStep(
  {
    title,
    action,
    lines,
  }: {
    title: string;
    action?: string | undefined;
    lines: readonly string[];
  },
  language: AppLanguage = 'zh-CN',
) {
  const renameLine =
    findFieldValue(lines, /^书签名称：/u) ||
    findFieldValue(lines, /^网站名称：/u) ||
    findFieldValue(lines, /^分类：/u) ||
    findFieldValue(lines, /^文件夹：/u);
  const renameParts = renameLine.split(' → ');
  const primaryName =
    findFieldValue(lines, /^目标网站：/u) ||
    findFieldValue(lines, /^目标书签：/u) ||
    findFieldValue(lines, /^删除分类：/u) ||
    findFieldValue(lines, /^删除文件夹：/u) ||
    findFieldValue(lines, /^文件夹名称：/u) ||
    findFieldValue(lines, /^文件夹：/u) ||
    findFieldValue(lines, /^分类：/u) ||
    findFieldValue(lines, /^分类名称：/u) ||
    findFieldValue(lines, /^书签名称：/u) ||
    findFieldValue(lines, /^网站名称：/u) ||
    findFieldValue(lines, /^目标：/u) ||
    (title.startsWith('@step:')
      ? translate(language, 'ai.multi.target')
      : title);
  const sourceCategory =
    findFieldValue(lines, /^来源分类：/u) ||
    findFieldValue(lines, /^所在文件夹：/u) ||
    findFieldValue(lines, /^来源路径：/u);
  const targetCategory =
    findFieldValue(lines, /^目标分类：/u) ||
    findFieldValue(lines, /^目标文件夹：/u) ||
    findFieldValue(lines, /^所属分类：/u) ||
    findFieldValue(lines, /^分类／文件夹：/u) ||
    findFieldValue(lines, /^所在路径：/u);
  const categoryText =
    sourceCategory && targetCategory && sourceCategory !== targetCategory
      ? `${sourceCategory} → ${targetCategory}`
      : targetCategory || sourceCategory;
  const rawUrl =
    findFieldValue(lines, /^网址：/u) || findFieldValue(lines, /^原网址：/u);
  const url = rawUrl.includes(' → ') ? rawUrl.split(' → ')[1] : rawUrl;
  const step: HistoryStepItem = {
    title: primaryName,
    ...(action ? { action } : {}),
    ...(categoryText && categoryText !== '待补充'
      ? { category: categoryText }
      : {}),
    ...(url ? { url } : {}),
    ...(renameParts.length === 2
      ? { renameFrom: renameParts[0]!, renameTo: renameParts[1]! }
      : {}),
  };
  return {
    step,
    actionLabel: findFieldValue(lines, /^操作：/u),
    checkNote: findFieldValue(lines, /^待核对：/u),
  };
}

export function cleanAiDisplayText(text: string, language = 'zh-CN') {
  return text
    .split('\n')
    .filter(
      (line) =>
        !/^\s*(?:[-*]\s+)?(?:\*\*)?(?:依赖|dependsOn|dependencies|预计影响|expected impact)(?:\*\*)?\s*[:：]/iu.test(
          line,
        ),
    )
    .join('\n')
    .replace(/\x60?@step:s(\d+)\x60?/giu, (_, index: string) =>
      language === 'en' ? 'Step ' + index : '步骤 ' + index,
    );
}

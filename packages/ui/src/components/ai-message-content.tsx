import { previewCategoryName } from '../lib/category-display';
import { localizedActionTitle } from '@oripel/core/ai-discussion';
import {
  historyExecutionMessage,
  historyStepStatus,
} from '@oripel/core/ai-history';
import { cleanAiDisplayText } from '../lib/ai-step-display';
import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AiSitePreview } from '@oripel/core/ai';
import type { AiExplorationStep } from '@oripel/core/ai-discussion';
import { Button } from './button';
import { WebsiteIcon } from './website-icon';
import { useI18n } from '../lib/use-i18n';
import { translate, type MessageKey } from '@oripel/core/i18n';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /\x60([^\x60\n]+)\x60|\*\*([^\n]+?)\*\*|\[([^\]\n]+)\]\((\S+?)\)/gu;
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const { index } = match;
    nodes.push(text.slice(end, index));
    end = index + match[0].length;
    const [, code, bold, label, href] = match;
    if (code !== undefined) {
      nodes.push(
        <code
          key={index}
          className="rounded bg-muted/70 px-1 font-mono text-[0.9em]"
        >
          {code}
        </code>,
      );
    } else if (bold !== undefined) {
      nodes.push(
        <strong key={index} className="font-semibold">
          {bold}
        </strong>,
      );
    } else {
      const url =
        href && /^https?:\/\//iu.test(href) && URL.canParse(href)
          ? new URL(href)
          : null;
      nodes.push(
        url ? (
          <a
            key={index}
            href={url.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {label}
          </a>
        ) : (
          match[0]
        ),
      );
    }
  }
  nodes.push(text.slice(end));
  return nodes;
}

const headingPattern = /^(#{2,3})\s+(.+)$/u;
const listPattern = /^(?:([-*])|(\d+)\.)\s+(.+)$/u;

export function AiMessageContent({ message }: { message: string }) {
  const { language } = useI18n();
  const lines = cleanAiDisplayText(message, language)
    .replace(/\r\n?/gu, '\n')
    .split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const start = index;
    const line = lines[index++]!.trim();
    if (!line) continue;
    const heading = line.match(headingPattern);
    const list = line.match(listPattern);
    if (heading) {
      const Heading = heading[1] === '##' ? 'h2' : 'h3';
      blocks.push(
        <Heading key={start} className="type-label text-foreground">
          {inline(heading[2]!)}
        </Heading>,
      );
    } else if (list) {
      const ordered = Boolean(list[2]);
      const List = ordered ? 'ol' : 'ul';
      const items = [list[3]!];
      while (index < lines.length) {
        const next = lines[index]!.trim().match(listPattern);
        if (!next || Boolean(next[2]) !== ordered) break;
        items.push(next[3]!);
        index++;
      }
      blocks.push(
        <List
          key={start}
          start={ordered ? Number(list[2]) : undefined}
          className={
            ordered ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5'
          }
        >
          {items.map((item, i) => (
            <li key={i}>{inline(item)}</li>
          ))}
        </List>,
      );
    } else {
      const paragraph = [line];
      while (index < lines.length) {
        const next = lines[index]!.trim();
        if (!next || headingPattern.test(next) || listPattern.test(next)) break;
        paragraph.push(next);
        index++;
      }
      blocks.push(
        <p key={start} className="whitespace-pre-wrap">
          {inline(paragraph.join('\n'))}
        </p>,
      );
    }
  }
  if (!blocks.length) return null;
  return (
    <div className="min-w-0 space-y-2.5 type-reading [overflow-wrap:anywhere]">
      {blocks}
    </div>
  );
}

export function AiReasoning({
  text,
  streaming = false,
  onExplore,
}: {
  text: string;
  streaming?: boolean;
  onExplore?: () => void;
}) {
  const { t, language } = useI18n();
  const phase = streaming ? 'streaming' : 'settled';
  const [openFor, setOpenFor] = useState<typeof phase | null>(null);
  return (
    <Collapsible
      open={openFor === phase}
      onOpenChange={(open) => {
        setOpenFor(open ? phase : null);
        if (open) onExplore?.();
      }}
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-1.5 type-meta text-muted-foreground [&[data-state=open]>svg]:rotate-90"
        >
          <ChevronRight aria-hidden="true" />
          {t('ai.assistant.reasoning')}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 border-l border-border pl-3 type-meta whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
        {cleanAiDisplayText(text, language)}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function AiExplorations({
  items,
  onExplore,
}: {
  items: readonly AiExplorationStep[];
  onExplore?: () => void;
}) {
  const { t, language } = useI18n();
  const [open, setOpen] = useState(false);
  const explorationText = (text: string) => {
    if (language !== 'en') return text;
    const count = /^(命中 )?(\d+) 项$/u.exec(text);
    if (count)
      return t(count[1] ? 'ai.query.matches' : 'ai.query.count', {
        count: count[2]!,
      });
    return text === translate('zh-CN', 'ai.query.none')
      ? t('ai.query.none')
      : text;
  };
  if (!items.length) return null;
  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onExplore?.();
      }}
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-1.5 type-meta text-muted-foreground [&[data-state=open]>svg]:rotate-90"
        >
          <ChevronRight aria-hidden="true" />
          {t('ai.assistant.exploredCount', { count: items.length })}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 border-l border-border pl-3 type-meta text-muted-foreground space-y-1">
        {items.map((item, index) => (
          <div key={`${index}-${item.label}`}>
            <span className="text-foreground">
              {explorationText(item.label)}
            </span>
            <span> · {explorationText(item.summary)}</span>
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Presentation only: every original value remains visible in current plans. */
export function AiMessageLines({
  lines,
  fields = false,
  sitePreview,
  hideSuggestedBadge = false,
}: {
  lines: string[];
  fields?: boolean;
  sitePreview?: AiSitePreview | undefined;
  hideSuggestedBadge?: boolean;
}) {
  const { t, language } = useI18n();
  const labelText = (label: string) => {
    const keys: Record<string, MessageKey> = {
      网址: 'ai.message.url',
      网站名称: 'ai.message.siteName',
      文件夹名称: 'ai.message.folderName',
      目标文件夹: 'ai.message.targetFolder',
      文件夹: 'ai.message.folder',
      所在路径: 'ai.message.folderPath',
      来源路径: 'ai.message.sourcePath',
      删除文件夹: 'ai.message.deleteFolder',
      目标书签: 'ai.message.targetBookmark',
      原网址: 'ai.message.originalUrl',
      所在文件夹: 'ai.message.currentFolder',
      书签名称: 'ai.message.bookmarkName',
      目标网站: 'ai.message.targetSite',
      来源分类: 'ai.message.sourceCategory',
      目标分类: 'ai.message.targetCategory',
      所属分类: 'sites.categoryLabel',
      分类名称: 'sites.categoryName',
      分类: 'ai.preview.category',
      删除分类: 'ai.message.deleteCategory',
    };
    return Object.hasOwn(keys, label) ? t(keys[label]!) : label;
  };
  const displayLines = lines
    .map((line) =>
      cleanAiDisplayText(line, language)
        .split('\n')
        .map((text) => {
          if (language === 'en' && fields) {
            const count = /^总操作数量：(\d+)$/u.exec(text);
            if (count) return t('ai.multi.count', { count: count[1]! });
            const step = /^步骤 (\d+)：(.*)$/u.exec(text);
            if (step)
              return t('ai.multi.step', {
                index: step[1]!,
                title: localizedActionTitle(step[2]!, t),
              });
            if (text.startsWith('状态：'))
              return t('ai.multi.state', {
                state: historyStepStatus(text.slice(3), language),
              });
            if (text.startsWith('操作时间：'))
              return t('ai.multi.time', { time: text.slice(5) });
          }
          const issue = /^(待补充|未处理要求|待核对)：(.*)$/u.exec(text);
          if (issue) {
            const key =
              issue[1] === '待补充'
                ? 'ai.draft.missing'
                : issue[1] === '未处理要求'
                  ? 'ai.draft.unhandled'
                  : 'ai.draft.check';
            return t(key, { detail: issue[2]! });
          }
          const section = (
            [
              'ai.message.settingsSection',
              'ai.message.bookmarksSection',
              'ai.message.navigationSection',
              'ai.assistant.bookmarksSyncNote',
            ] as const
          ).find((key) => translate('zh-CN', key) === text);
          if (section) return t(section);
          if (text === '设置变更：') return t('ai.draft.settings');
          if (text === '导航／书签步骤：') return t('ai.draft.navigation');
          return fields ? historyExecutionMessage(text, language) : text;
        })
        .join('\n'),
    )
    .filter(Boolean);
  if (!displayLines.length) return null;
  return (
    <div
      className={
        fields ? '@container/fields space-y-1.5' : 'space-y-2.5 type-reading'
      }
    >
      {displayLines.map((line, index) => {
        const match = fields && line.match(/^([^：\n]{1,16})：(.*)$/u);
        if (!match)
          return (
            <p
              key={index}
              className="whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {line}
            </p>
          );
        const label = match[1]!;
        const value = match[2]!;
        const isUrl = label === '网址' && /^https?:\/\//iu.test(value);
        return (
          <dl
            key={index}
            className="grid grid-cols-1 gap-x-3 gap-y-0.5 @[22rem]/fields:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)]"
          >
            <dt className="type-meta leading-[1.5714285714] text-muted-foreground">
              {labelText(label)}
              {language === 'en' ? ':' : '：'}
            </dt>
            <dd className="min-w-0 type-body whitespace-pre-wrap [overflow-wrap:anywhere]">
              {label === '网站名称' && sitePreview ? (
                <span className="inline-flex items-center gap-2">
                  <WebsiteIcon
                    site={{ name: sitePreview.name, logo: sitePreview.logo }}
                    className="size-4 shrink-0 text-foreground"
                  />
                  <span>{value}</span>
                </span>
              ) : isUrl ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <a
                    href={value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    {value}
                  </a>
                  {sitePreview?.suggestedUrl && !hideSuggestedBadge && (
                    <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 type-meta font-medium text-amber-700 dark:text-amber-300">
                      {t('ai.preview.suggestedUrl')}
                    </span>
                  )}
                </span>
              ) : label.endsWith('分类') ? (
                previewCategoryName(value, language)
              ) : (
                value
              )}
            </dd>
          </dl>
        );
      })}
    </div>
  );
}

export function AiPlanDisclosure({
  collapsed,
  summary,
  children,
  onExplore,
}: {
  collapsed: boolean;
  summary: ReactNode;
  children: ReactNode;
  onExplore?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!collapsed)
    return (
      <div className="space-y-3">
        {summary}
        {children}
      </div>
    );
  return (
    <Collapsible
      open={expanded}
      onOpenChange={(next) => {
        onExplore?.();
        setExpanded(next);
      }}
      className="space-y-2"
    >
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="min-h-8 h-auto w-full justify-start gap-2 whitespace-normal p-0 text-left type-body hover:bg-transparent [&[data-state=open]>svg]:rotate-90"
        >
          <ChevronRight className="shrink-0" />
          {summary}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function AiSettledDisclosure({
  summary,
  children,
  onExplore,
}: {
  summary: ReactNode;
  children: ReactNode;
  onExplore?: () => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  return (
    <Collapsible
      open={expanded}
      onOpenChange={(next) => {
        if (next) onExplore?.();
        setExpanded(next);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{summary}</div>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 border-0 px-2.5 shadow-none type-meta text-muted-foreground hover:text-foreground"
          >
            {expanded ? t('ai.message.collapse') : t('ai.message.details')}
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="mt-3 space-y-3 border-t border-border/50 pt-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from './button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './collapsible';

/** Presentation only: every original value remains visible in current plans. */
export function AiMessageLines({
  lines,
  fields = false,
}: {
  lines: string[];
  fields?: boolean;
}) {
  return (
    <div
      className={
        fields ? '@container/fields space-y-1.5' : 'space-y-2.5 type-reading'
      }
    >
      {lines.map((line, index) => {
        const match = fields && line.match(/^([^：\n]{1,16})：(.*)$/u);
        return match ? (
          <dl
            key={index}
            className="grid grid-cols-1 gap-x-3 gap-y-0.5 @[22rem]/fields:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)]"
          >
            <dt className="type-meta leading-[1.5714285714] text-muted-foreground">
              {match[1]}：
            </dt>
            <dd className="min-w-0 type-body whitespace-pre-wrap [overflow-wrap:anywhere]">
              {match[2]}
            </dd>
          </dl>
        ) : (
          <p
            key={index}
            className="whitespace-pre-wrap [overflow-wrap:anywhere]"
          >
            {line}
          </p>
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

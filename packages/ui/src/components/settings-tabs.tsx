import { useLayoutEffect, type ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { useContentSwitch } from '../hooks/use-content-switch';
import { useSlidingIndicator } from '../hooks/use-sliding-indicator';
import { revealHorizontalItem } from '../lib/reveal-horizontal-item';

export function SettingsTabs({
  label,
  value,
  onChange,
  tabs,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  tabs: { id: string; label: string; content: ReactNode }[];
}) {
  const content = useContentSwitch(value);
  const list = useScrollEdges<HTMLDivElement>('x');
  const { pill } = useSlidingIndicator(
    list,
    value,
    '[role=tab]',
    '[role=tab][data-state=active]',
    { itemsKey: tabs.map((tab) => tab.id).join('\0') },
  );
  useLayoutEffect(() => {
    const node = list.current;
    if (!node) return;
    const reveal = () => {
      const tab = node.querySelector<HTMLElement>(
        '[role=tab][data-state=active]',
      );
      if (tab) revealHorizontalItem(node, tab);
    };
    reveal();
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === node.clientWidth) return;
      width = node.clientWidth;
      reveal();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value, list]);
  return (
    <Tabs value={value} onValueChange={onChange} className="settings-section">
      <div className="settings-subpanels">
        <div className="settings-subnav">
          <TabsList
            ref={list}
            variant="line"
            aria-label={label}
            className="settings-tab-list nav-scroll relative max-w-full justify-start gap-1 overflow-x-auto overflow-y-hidden p-0"
            data-axis="x"
          >
            <span
              ref={pill}
              aria-hidden="true"
              data-settings-indicator=""
              className="pointer-events-none absolute top-0 left-0 rounded-lg bg-sidebar-accent"
            />
            {tabs.map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                className="settings-tab-trigger z-10 h-full flex-none shrink-0 rounded-lg border-0 px-2.5 type-label after:hidden"
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div
          className="settings-panels-body"
          data-content-phase={content.phase}
        >
          {tabs.map((tab) => (
            <TabsContent
              key={tab.id}
              value={tab.id}
              forceMount
              data-content-id={tab.id}
              ref={content.panelRef(tab.id)}
              data-active={content.displayed === tab.id}
              aria-hidden={
                value !== tab.id || content.displayed !== tab.id || undefined
              }
              inert={
                value !== tab.id ||
                content.displayed !== tab.id ||
                content.phase === 'exiting'
              }
              className="settings-subpanel"
            >
              {tab.content}
            </TabsContent>
          ))}
        </div>
      </div>
    </Tabs>
  );
}

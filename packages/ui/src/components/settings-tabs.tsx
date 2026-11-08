import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { useContentSwitch } from '../hooks/use-content-switch';
import { motionTiming } from '../lib/motion';
import { useReducedMotion } from '../lib/category-motion';

export function SettingsTabs({
  label,
  value,
  onChange,
  tabs,
  aside,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  tabs: { id: string; label: string; content: ReactNode }[];
  aside?: ReactNode;
}) {
  const content = useContentSwitch(value);
  const list = useScrollEdges<HTMLDivElement>('x');
  const pill = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  const animation = useRef<Animation | null>(null);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const node = list.current;
    const indicator = pill.current;
    if (!node || !indicator) return;
    function align(moving = false) {
      if (!node || !indicator) return;
      const tab = node.querySelector<HTMLElement>(
        '[role=tab][data-state=active]',
      );
      if (!tab) return;
      const current = getComputedStyle(indicator);
      const from = { transform: current.transform, width: current.width };
      const target = {
        transform: `translateX(${tab.offsetLeft}px)`,
        width: `${tab.offsetWidth}px`,
      };
      animation.current?.cancel();
      Object.assign(indicator.style, target);
      if (moving && !reduce)
        animation.current = indicator.animate(
          [from, target],
          motionTiming(indicator, 'content'),
        );
      const inset = node.scrollWidth > node.clientWidth ? 12 : 0;
      if (tab.offsetLeft < node.scrollLeft + inset)
        node.scrollTo({ left: Math.max(0, tab.offsetLeft - inset) });
      else if (
        tab.offsetLeft + tab.offsetWidth >
        node.scrollLeft + node.clientWidth - inset
      )
        node.scrollTo({
          left: tab.offsetLeft + tab.offsetWidth - node.clientWidth + inset,
        });
    }
    align(previous.current !== value);
    previous.current = value;
    // Skip ResizeObserver's initial notification, so it cannot cancel a tab move.
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (node.clientWidth === width) return;
      width = node.clientWidth;
      align();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value, list, reduce]);
  useLayoutEffect(() => () => animation.current?.cancel(), []);
  return (
    <Tabs value={value} onValueChange={onChange} className="settings-section">
      {/* Secondary tabs belong to the management column, so an aside keeps the full content height. */}
      <div
        className={`settings-subpanels ${aside ? 'settings-appearance' : ''}`}
      >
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
              className="pointer-events-none absolute inset-y-0 left-0 rounded-lg bg-sidebar-accent"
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
        {aside}
      </div>
    </Tabs>
  );
}

import { ArrowDown, ArrowUp } from 'lucide-react';
import { parseEngineOrder } from '@oripel/core/preferences';
import { SEARCH_ENGINES } from '@oripel/core/search';
import { usePreferences } from '../lib/use-preferences';
import { Button } from './button';
import { Label } from './label';
import { Switch } from './switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import { SearchEngineIcon } from './search-engine-icon';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

export function SearchSettings() {
  const [preferences, update] = usePreferences();
  const order = parseEngineOrder(
    preferences.engineOrder,
    preferences.enabledEngineIds,
  );
  function move(id: string, direction: number) {
    update((current) => {
      const next = parseEngineOrder(
        current.engineOrder,
        current.enabledEngineIds,
      );
      const index = next.indexOf(id as (typeof next)[number]);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= next.length) return {};
      [next[index], next[target]] = [next[target]!, next[index]!];
      return {
        engineOrder: next,
        enabledEngineIds: next.filter((key) =>
          current.enabledEngineIds.includes(key),
        ),
      };
    });
  }
  return (
    <div className="space-y-7" data-search-settings-content="">
      <section aria-label="搜索引擎">
        <div className="settings-section-head">
          <h2 className="type-section-title">搜索引擎</h2>
          <p id="engine-help" className="type-body text-muted-foreground">
            首页切换搜索引擎后，这里的默认选择也会更新。
          </p>
        </div>
        <div className="settings-group">
          <div className="settings-group-row flex flex-wrap items-center justify-between gap-3">
            <Label htmlFor="default-search-engine">默认搜索引擎</Label>
            <Select
              value={preferences.engine}
              onValueChange={(id) =>
                update((current) =>
                  current.enabledEngineIds.includes(id as typeof current.engine)
                    ? { engine: id as typeof current.engine }
                    : {},
                )
              }
            >
              <SelectTrigger
                id="default-search-engine"
                className="w-40"
                aria-describedby="engine-help"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {order
                  .filter((id) => preferences.enabledEngineIds.includes(id))
                  .map((id) => (
                    <SelectItem key={id} value={id}>
                      {SEARCH_ENGINES.find((engine) => engine.id === id)!.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <table
            className="settings-group-table w-full table-fixed"
            aria-describedby="engine-help"
            aria-label="搜索引擎管理"
          >
            <colgroup>
              <col />
              <col className="w-12" />
              <col className="w-20" />
            </colgroup>
            <thead>
              <tr className="type-meta text-muted-foreground">
                <th scope="col" className="px-4 py-2 text-left font-normal">
                  搜索引擎
                </th>
                <th scope="col" className="py-2 text-center font-normal">
                  启用
                </th>
                <th scope="col" className="py-2 pr-3 text-center font-normal">
                  排序
                </th>
              </tr>
            </thead>
            <tbody>
              {order.map((id, index) => {
                const engine = SEARCH_ENGINES.find((item) => item.id === id)!;
                const enabled = preferences.enabledEngineIds.includes(id);
                const selected = preferences.engine === id;
                return (
                  <tr
                    key={id}
                    data-engine-id={id}
                    className="border-t border-border"
                  >
                    <td className="py-2.5 pr-2 pl-4">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <SearchEngineIcon
                          engineId={id}
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        <span
                          className="truncate type-label"
                          title={engine.name}
                        >
                          {engine.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 text-center">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={selected ? 0 : undefined}
                            role={selected ? 'group' : undefined}
                            aria-label={
                              selected
                                ? `${engine.name} 默认引擎保持启用`
                                : undefined
                            }
                            className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          >
                            <Switch
                              aria-label={`启用 ${engine.name}`}
                              className={
                                selected ? 'disabled:opacity-100' : undefined
                              }
                              checked={enabled}
                              disabled={selected}
                              onCheckedChange={(checked) =>
                                update((current) => {
                                  if (current.engine === id && !checked)
                                    return {};
                                  const keys = parseEngineOrder(
                                    current.engineOrder,
                                    current.enabledEngineIds,
                                  );
                                  return {
                                    enabledEngineIds: keys.filter((key) =>
                                      key === id
                                        ? checked
                                        : current.enabledEngineIds.includes(
                                            key,
                                          ),
                                    ),
                                  };
                                })
                              }
                            />
                          </span>
                        </TooltipTrigger>
                        {selected && (
                          <TooltipContent side="top" sideOffset={8}>
                            请先选择其他默认引擎，再关闭此项。
                          </TooltipContent>
                        )}
                      </Tooltip>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center justify-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`上移 ${engine.name}`}
                          disabled={index === 0}
                          onClick={() => move(id, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`下移 ${engine.name}`}
                          disabled={index === order.length - 1}
                          onClick={() => move(id, 1)}
                        >
                          <ArrowDown />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div>
        <div className="settings-section-head">
          <h2 className="type-section-title">搜索行为</h2>
        </div>
        <div className="settings-group">
          <section
            aria-label="搜索打开方式"
            className="settings-group-row space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <h3 className="type-label">搜索结果打开方式</h3>
                <p className="type-meta text-muted-foreground">
                  仅影响搜索岛，导航岛中的链接不受影响。
                </p>
              </div>
              <div className="w-full max-w-[14rem] shrink-0">
                <ToggleGroup
                  type="single"
                  value={preferences.searchOpenMode ?? 'current'}
                  aria-label="搜索打开方式"
                  className="appearance-segments"
                  onValueChange={(value) => {
                    if (value === 'current' || value === 'new-tab')
                      update({ searchOpenMode: value });
                  }}
                >
                  <ToggleGroupItem value="current">当前标签页</ToggleGroupItem>
                  <ToggleGroupItem value="new-tab">新标签页</ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            {preferences.searchOpenMode === 'new-tab' && (
              <p className="type-meta text-muted-foreground">
                切换到新标签页，原页保留搜索内容。
              </p>
            )}
          </section>
          <section
            className="settings-group-row flex items-center justify-between gap-6"
            aria-label="在线搜索建议设置"
          >
            <div className="space-y-0.5">
              <Label htmlFor="online-suggestions">在线搜索建议</Label>
              <p
                id="online-suggestions-description"
                className="type-meta text-muted-foreground"
              >
                开启后，输入的搜索内容可能发送至搜索建议服务；关闭后仅显示本地建议。
              </p>
            </div>
            <Switch
              id="online-suggestions"
              aria-describedby="online-suggestions-description"
              checked={preferences.onlineSuggestions}
              onCheckedChange={(onlineSuggestions) =>
                update({ onlineSuggestions })
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}

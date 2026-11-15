import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { parseEngineOrder } from '@fff/core/preferences';
import { SEARCH_ENGINES } from '@fff/core/search';
import { usePreferences } from '../lib/use-preferences';
import { Button } from './button';
import { Label } from './label';
import { Switch } from './switch';
import { SearchEngineIcon } from './search-engine-icon';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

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
    <div className="space-y-10">
      <section aria-label="搜索引擎" className="space-y-5">
        <div>
          <h2 className="type-section-title">搜索引擎</h2>
          <p id="engine-help" className="mt-2 type-body text-muted-foreground">
            首页切换也会更新默认引擎。默认引擎须保持启用；请先选择其他默认引擎，再停用。停用后保留排列位置。
          </p>
        </div>
        <ul
          className="divide-y divide-border rounded-lg border border-border"
          aria-describedby="engine-help"
        >
          {order.map((id, index) => {
            const engine = SEARCH_ENGINES.find((item) => item.id === id)!;
            const enabled = preferences.enabledEngineIds.includes(id);
            const selected = preferences.engine === id;
            return (
              <li
                key={id}
                data-engine-id={id}
                className="flex flex-wrap items-center gap-3 p-3"
              >
                <SearchEngineIcon
                  engineId={id}
                  className="size-5 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 type-label">{engine.name}</span>
                <Switch
                  aria-label={`启用 ${engine.name}`}
                  aria-describedby={selected ? 'engine-help' : undefined}
                  checked={enabled}
                  disabled={selected}
                  onCheckedChange={(checked) =>
                    update((current) => {
                      if (current.engine === id && !checked) return {};
                      const keys = parseEngineOrder(
                        current.engineOrder,
                        current.enabledEngineIds,
                      );
                      return {
                        enabledEngineIds: keys.filter((key) =>
                          key === id
                            ? checked
                            : current.enabledEngineIds.includes(key),
                        ),
                      };
                    })
                  }
                />
                <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`默认使用 ${engine.name}`}
                    aria-pressed={selected}
                    disabled={!enabled}
                    onClick={() =>
                      update((current) =>
                        current.enabledEngineIds.includes(id)
                          ? { engine: id }
                          : {},
                      )
                    }
                  >
                    {selected && <Check aria-hidden="true" />}默认
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`上移 ${engine.name}`}
                    disabled={index === 0}
                    onClick={() => move(id, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`下移 ${engine.name}`}
                    disabled={index === order.length - 1}
                    onClick={() => move(id, 1)}
                  >
                    <ArrowDown />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="搜索打开方式" className="space-y-5">
        <div>
          <h2 className="type-section-title">打开方式</h2>
          <p className="mt-2 type-body text-muted-foreground">
            仅用于搜索岛提交和搜索结果。新标签页在前台打开，原页保留输入；修饰键和中键沿用浏览器行为。
          </p>
        </div>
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
      </section>
      <section
        className="flex items-start justify-between gap-6"
        aria-label="在线搜索建议设置"
      >
        <div className="space-y-2">
          <Label htmlFor="online-suggestions">在线搜索建议</Label>
          <p
            id="online-suggestions-description"
            className="type-body text-muted-foreground"
          >
            开启后，输入的搜索内容可能发送至搜索建议服务；关闭后仅显示本地建议。
          </p>
        </div>
        <Switch
          id="online-suggestions"
          aria-describedby="online-suggestions-description"
          checked={preferences.onlineSuggestions}
          onCheckedChange={(onlineSuggestions) => update({ onlineSuggestions })}
        />
      </section>
    </div>
  );
}

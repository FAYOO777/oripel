import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Globe,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Button } from '@oripel/ui/components/button';
import { Input } from '@oripel/ui/components/input';
import { Label } from '@oripel/ui/components/label';
import { Switch } from '@oripel/ui/components/switch';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@oripel/ui/components/toggle-group';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from '@oripel/ui/components/sidebar';
import { BrandWordmark } from '@oripel/ui/components/navigation-presentation';
import {
  SearchSurface,
  SearchInputRow,
  SearchEngineButton,
  SearchSubmitButton,
} from '@oripel/ui/components/search-input-row';
import { InputGroupInput } from '@oripel/ui/components/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@oripel/ui/components/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@oripel/ui/components/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@oripel/ui/components/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@oripel/ui/components/tooltip';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@oripel/ui/components/dialog';
import { validateWebsiteUrl } from '@oripel/core/favorite-catalog';
import {
  initialSample,
  isSampleState,
  type SampleState,
} from './style-contract';

export function StyleSpecimen() {
  const [state, setState] = useState(initialSample);
  const [popover, setPopover] = useState(false);
  const [compare, setCompare] = useState(false);
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (
        event.source !== parent ||
        event.origin !== location.origin ||
        event.data?.type !== 'component-lab'
      )
        return;
      if (isSampleState(event.data.sample)) setState(event.data.sample);
      if (typeof event.data.comparePopover === 'boolean') {
        setCompare(event.data.comparePopover);
        setPopover(event.data.comparePopover);
      }
    };
    window.addEventListener('message', listener);
    const observer = new ResizeObserver(() =>
      parent.postMessage(
        {
          type: 'component-style-height',
          height: document
            .querySelector('.experiment-samples')
            ?.getBoundingClientRect().height,
        },
        location.origin,
      ),
    );
    observer.observe(document.querySelector('.experiment-samples')!);
    parent.postMessage({ type: 'component-style-ready' }, location.origin);
    return () => {
      window.removeEventListener('message', listener);
      observer.disconnect();
    };
  }, []);
  function update(patch: Partial<SampleState>) {
    const next = { ...state, ...patch };
    setState(next);
    parent.postMessage(
      { type: 'component-style-state', sample: next },
      location.origin,
    );
  }
  function feedback(text: string) {
    update({ feedback: text });
  }
  let invalid = false;
  try {
    validateWebsiteUrl(state.url);
  } catch {
    invalid = true;
  }
  const categoryName =
    state.segment === 'design'
      ? '设计'
      : state.segment === 'saved'
        ? '稍后'
        : '日常';
  return (
    <TooltipProvider delayDuration={200}>
      <div className="experiment-samples">
        <section className="experiment-block">
          <h3 className="type-meta">搜索岛</h3>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              feedback('已拦截演示搜索，没有发送请求。');
            }}
          >
            <SearchSurface>
              <SearchInputRow>
                <SearchEngineButton
                  engineId="google"
                  aria-label="引擎外观"
                  onClick={() => feedback('完整引擎选择请体验下方真实搜索岛。')}
                />
                <InputGroupInput
                  aria-label="搜索外观"
                  placeholder="搜索网站或书签"
                  value={state.query}
                  onChange={(event) => update({ query: event.target.value })}
                />
                <SearchSubmitButton aria-label="演示搜索" />
              </SearchInputRow>
            </SearchSurface>
          </form>
        </section>
        <section className="experiment-block">
          <h3 className="type-meta">导航面板与列表</h3>
          <SidebarProvider className="experiment-sidebar">
            <div className="experiment-panel" data-slot="sidebar-inner">
              <div className="experiment-panel-heading">
                <BrandWordmark readOnly text="Oripel" />
                <span className="type-meta text-muted-foreground">
                  我的收藏
                </span>
              </div>
              <SidebarMenu aria-label="同内容列表">
                {(
                  [
                    ['react', Globe, 'React 文档', '网站'],
                    ['bookmark', Bookmark, '交互指南', '书签'],
                    ['search', Search, '设计参考', '搜索结果'],
                  ] as const
                ).map(([id, Icon, label, kind]) => (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      isActive={state.selected === id}
                      onClick={() => update({ selected: id })}
                      aria-pressed={state.selected === id}
                    >
                      <Icon />
                      <span className="flex-1">{label}</span>
                      <span className="type-meta text-muted-foreground">
                        {kind}
                      </span>
                      <Check
                        className={
                          state.selected === id ? 'size-4' : 'size-4 invisible'
                        }
                      />
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </div>
          </SidebarProvider>
        </section>
        <section className="experiment-block">
          <h3 className="type-meta">按钮与操作</h3>
          <div className="experiment-actions">
            <Button onClick={() => feedback('已添加到本页演示收藏。')}>
              <Plus />
              添加网站
            </Button>
            <Button
              variant="outline"
              onClick={() => feedback('已保存本页演示。')}
            >
              保存
            </Button>
            <Button variant="ghost" onClick={() => feedback('演示已取消。')}>
              取消
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="更多操作"
              onClick={() => feedback('图标按钮已触发。')}
            >
              <MoreHorizontal />
            </Button>
            <Button
              variant="destructive"
              onClick={() => feedback('删除示例已触发，没有删除任何记录。')}
            >
              <Trash2 />
              删除
            </Button>
            <Button disabled>暂不可用</Button>
          </div>
          <p className="type-meta text-muted-foreground">
            悬停、按住、Tab 聚焦，观察边缘反馈。
          </p>
        </section>
        <section className="experiment-block experiment-fields">
          <h3 className="type-meta">输入与校验</h3>
          <div>
            <Label htmlFor="experiment-name">网站名称</Label>
            <Input
              id="experiment-name"
              value={state.name}
              placeholder="为网站取个名字"
              onChange={(event) => update({ name: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="experiment-url">网站网址</Label>
            <Input
              id="experiment-url"
              aria-invalid={invalid}
              aria-describedby="experiment-error"
              value={state.url}
              placeholder="https://example.com"
              onChange={(event) => update({ url: event.target.value })}
            />
            <p
              id="experiment-error"
              className={`type-meta ${invalid ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {invalid
                ? '请输入完整的 http 或 https 网址。'
                : '网址格式正确，仅用于演示。'}
            </p>
          </div>
        </section>
        <section className="experiment-block experiment-fields">
          <h3 className="type-meta">选择与选中标识</h3>
          <ToggleGroup
            type="single"
            value={state.segment}
            className="appearance-segments"
            aria-label="收藏分类"
            onValueChange={(segment) => {
              if (segment) update({ segment });
            }}
          >
            {(
              [
                ['daily', '日常'],
                ['design', '设计'],
                ['saved', '稍后'],
              ] as const
            ).map(([value, name]) => (
              <ToggleGroupItem key={value} value={value}>
                <Check
                  className={
                    state.segment === value ? 'size-3' : 'size-3 invisible'
                  }
                />
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="experiment-switch">
            <Label htmlFor="experiment-switch">显示欢迎语</Label>
            <span className="type-meta text-muted-foreground">
              {state.enabled ? '已开启' : '已关闭'}
            </span>
            <Switch
              id="experiment-switch"
              checked={state.enabled}
              onCheckedChange={(enabled) => update({ enabled })}
            />
          </div>
          <div className="experiment-select">
            <Label htmlFor="experiment-select">目标分类</Label>
            <Select
              value={state.segment}
              onValueChange={(segment) => update({ segment })}
            >
              <SelectTrigger id="experiment-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="daily">日常</SelectItem>
                <SelectItem value="design">设计</SelectItem>
                <SelectItem value="saved">稍后</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </section>
        <section className="experiment-block">
          <h3 className="type-meta">浮层与确认</h3>
          <div className="experiment-actions">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">操作菜单</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>
                  {state.name || '未命名网站'}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => feedback('已选择编辑演示网站。')}
                >
                  编辑网站
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => feedback('已选择移动演示网站。')}
                >
                  移动到分类
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    feedback('删除菜单已触发，没有删除任何记录。')
                  }
                >
                  删除网站
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover
              open={popover}
              onOpenChange={(open) => {
                setCompare(false);
                setPopover(open);
              }}
            >
              <PopoverTrigger asChild>
                <Button variant="outline">收藏详情</Button>
              </PopoverTrigger>
              <PopoverContent
                className="experiment-popover"
                side="top"
                align="center"
                onOpenAutoFocus={(event) => {
                  if (compare) event.preventDefault();
                }}
              >
                <p className="type-section-title">
                  {state.name || '未命名网站'}
                </p>
                <p className="type-body text-muted-foreground">
                  把常用的事物放在身边。
                </p>
                <div className="experiment-popover-row">
                  <Bookmark className="size-4" />
                  <span className="type-label">已收藏到「{categoryName}」</span>
                  <Check className="size-4" />
                </div>
                <Button
                  variant="outline"
                  onClick={() => feedback('已打开演示收藏详情。')}
                >
                  查看收藏
                </Button>
              </PopoverContent>
            </Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost">悬停提示</Button>
              </TooltipTrigger>
              <TooltipContent>只影响本页演示收藏</TooltipContent>
            </Tooltip>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">编辑网站</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>编辑网站</DialogTitle>
                  <DialogDescription>
                    在演示中调整名称，保存后同步三列样本。
                  </DialogDescription>
                </DialogHeader>
                <div className="experiment-fields">
                  <Label htmlFor="dialog-name">名称</Label>
                  <Input
                    id="dialog-name"
                    value={state.name}
                    onChange={(event) => update({ name: event.target.value })}
                  />
                </div>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">取消</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button onClick={() => feedback('已保存本页演示名称。')}>
                      保存名称
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </section>
        <p role="status" className="experiment-status type-meta">
          {state.feedback}
        </p>
      </div>
    </TooltipProvider>
  );
}

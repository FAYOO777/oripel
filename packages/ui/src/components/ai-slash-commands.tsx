export interface AiSlashCommand {
  command: string;
  aliases: readonly string[];
  template: string;
  description: string;
  requiresInput?: boolean;
}

// eslint-disable-next-line react-refresh/only-export-components
export const AI_SLASH_COMMANDS: readonly AiSlashCommand[] = [
  {
    command: '/新增网站',
    aliases: ['site', 'add'],
    template: '新增网站：',
    description: '在指定分类添加一个网站',
  },
  {
    command: '/新增分类',
    aliases: ['category', 'cat'],
    template: '新增分类：',
    description: '创建一个新的网站分类',
  },
  {
    command: '/编辑网站',
    aliases: ['edit', 'rename'],
    template: '修改网站：',
    description: '修改已有网站的名称或网址',
  },
  {
    command: '/移动网站',
    aliases: ['move'],
    template: '移动网站：',
    description: '将网站移动到其他分类',
  },
  {
    command: '/查空分类',
    aliases: ['empty', 'query'],
    template: '查看所有空分类',
    description: '列出当前没有网站的空分类',
    requiresInput: false,
  },
  {
    command: '/调设置',
    aliases: ['settings', 'theme'],
    template: '调整设置：',
    description: '修改主题、布局宽度、搜索或问候语',
  },
];

/** Returns matching slash commands when input starts with `/` without spaces/newlines. */
// eslint-disable-next-line react-refresh/only-export-components
export function matchAiSlashCommands(input: string): AiSlashCommand[] {
  if (!input.startsWith('/') || /[\s\r\n]/u.test(input)) return [];
  const query = input.slice(1).toLowerCase();
  if (!query) return [...AI_SLASH_COMMANDS];
  return AI_SLASH_COMMANDS.filter(
    (item) =>
      item.command.slice(1).toLowerCase().includes(query) ||
      item.aliases.some((alias) => alias.toLowerCase().includes(query)),
  );
}

/** Lightweight slash-command picker rendered directly above the Pel composer. */
export function AiSlashCommands({
  commands,
  activeIndex,
  onActiveIndexChange,
  onSelect,
}: {
  commands: readonly AiSlashCommand[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onSelect: (command: AiSlashCommand) => void;
}) {
  if (!commands.length) return null;
  const safeIndex = Math.min(Math.max(activeIndex, 0), commands.length - 1);
  return (
    <div
      role="listbox"
      aria-label="快捷指令"
      data-testid="ai-slash-commands"
      className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
    >
      {commands.map((item, index) => {
        const active = index === safeIndex;
        return (
          <button
            key={item.command}
            id={`ai-slash-option-${index}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={active}
            data-active={active ? 'true' : undefined}
            className={
              active
                ? 'flex w-full items-center justify-between gap-3 rounded-xl bg-accent px-3 py-2 text-left text-accent-foreground outline-none'
                : 'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-foreground outline-none hover:bg-accent/60'
            }
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onActiveIndexChange(index)}
            onClick={() => onSelect(item)}
          >
            <span className="shrink-0 type-label">{item.command}</span>
            <span className="min-w-0 truncate type-meta text-muted-foreground">
              {item.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}

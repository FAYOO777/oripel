import {
  translate,
  type AppLanguage,
  type MessageKey,
} from '@oripel/core/i18n';

export interface AiSlashCommand {
  command: string;
  aliases: readonly string[];
  template: string;
  description: string;
  requiresInput?: boolean;
}

type Definition = {
  command: MessageKey;
  template: MessageKey;
  description: MessageKey;
  aliases: readonly string[];
  requiresInput?: boolean;
};

const definitions: readonly Definition[] = [
  {
    command: 'ai.slash.site.command',
    template: 'ai.slash.site.template',
    description: 'ai.slash.site.description',
    aliases: ['site', 'add'],
  },
  {
    command: 'ai.slash.category.command',
    template: 'ai.slash.category.template',
    description: 'ai.slash.category.description',
    aliases: ['category', 'cat'],
  },
  {
    command: 'ai.slash.edit.command',
    template: 'ai.slash.edit.template',
    description: 'ai.slash.edit.description',
    aliases: ['edit', 'rename'],
  },
  {
    command: 'ai.slash.move.command',
    template: 'ai.slash.move.template',
    description: 'ai.slash.move.description',
    aliases: ['move'],
  },
  {
    command: 'ai.slash.empty.command',
    template: 'ai.slash.empty.template',
    description: 'ai.slash.empty.description',
    aliases: ['empty', 'query'],
    requiresInput: false,
  },
  {
    command: 'ai.slash.settings.command',
    template: 'ai.slash.settings.template',
    description: 'ai.slash.settings.description',
    aliases: ['settings', 'theme'],
  },
  {
    command: 'ai.slash.bookmarks.command',
    template: 'ai.slash.bookmarks.template',
    description: 'ai.slash.bookmarks.description',
    aliases: ['bookmarks', 'bm', 'folder'],
  },
  {
    command: 'ai.slash.tidy.command',
    template: 'ai.slash.tidy.template',
    description: 'ai.slash.tidy.description',
    aliases: ['tidy', 'shorten', 'clean'],
    requiresInput: false,
  },
  {
    command: 'ai.slash.dedup.command',
    template: 'ai.slash.dedup.template',
    description: 'ai.slash.dedup.description',
    aliases: ['dedup', 'duplicate', 'duplicates'],
    requiresInput: false,
  },
  {
    command: 'ai.slash.importBookmarks.command',
    template: 'ai.slash.importBookmarks.template',
    description: 'ai.slash.importBookmarks.description',
    aliases: ['import-bookmarks', 'import'],
  },
];

// eslint-disable-next-line react-refresh/only-export-components
export function aiSlashCommands(
  language: AppLanguage,
): readonly AiSlashCommand[] {
  return definitions.map((item) => ({
    command: translate(language, item.command),
    aliases: item.aliases,
    template: translate(language, item.template),
    description: translate(language, item.description),
    ...(item.requiresInput === false ? { requiresInput: false } : {}),
  }));
}

// eslint-disable-next-line react-refresh/only-export-components
export const AI_SLASH_COMMANDS = aiSlashCommands('zh-CN');

/** Returns matching slash commands when input starts with `/` without spaces/newlines. */
// eslint-disable-next-line react-refresh/only-export-components
export function matchAiSlashCommands(
  input: string,
  language: AppLanguage = 'zh-CN',
): AiSlashCommand[] {
  if (!input.startsWith('/') || /[\s\r\n]/u.test(input)) return [];
  const commands = aiSlashCommands(language);
  const query = input.slice(1).toLowerCase();
  if (!query) return [...commands];
  return commands.filter(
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
  label,
}: {
  commands: readonly AiSlashCommand[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onSelect: (command: AiSlashCommand) => void;
  label: string;
}) {
  if (!commands.length) return null;
  const safeIndex = Math.min(Math.max(activeIndex, 0), commands.length - 1);
  return (
    <div
      role="listbox"
      aria-label={label}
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

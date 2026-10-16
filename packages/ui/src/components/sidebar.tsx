import { useId, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  MousePointer2,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
} from 'lucide-react';
import {
  BOOKMARK_FOLDERS,
  FAVORITES,
  type Website,
} from '@fff/core/navigation';
import type { SidebarMode } from '@fff/core/preferences';
import { cn } from '../lib/utils';

interface SidebarProps {
  compact?: boolean;
  onNavigate?: () => void;
  onExpand?: () => void;
}

function SiteLink({
  site,
  compact = false,
  onNavigate,
}: {
  site: Website;
  compact?: boolean;
  onNavigate: (() => void) | undefined;
}) {
  return (
    <a
      className="nav-link"
      href={site.url}
      aria-label={site.name}
      title={compact ? site.name : undefined}
      onClick={onNavigate}
    >
      <span className={`site-mark site-mark--${site.tone}`} aria-hidden="true">
        {site.mark}
      </span>
      <span className="nav-label">{site.name}</span>
      <ArrowUpRight className="nav-external" size={13} aria-hidden="true" />
    </a>
  );
}

export function SidebarNavigation({
  compact = false,
  onNavigate,
  onExpand,
}: SidebarProps) {
  const [openFolders, setOpenFolders] = useState<Set<string>>(
    () => new Set(['workspace']),
  );
  const id = useId();

  function toggleFolder(folderId: string) {
    if (compact) onExpand?.();
    setOpenFolders((current) => {
      const next = new Set(current);
      if (compact || !next.has(folderId)) next.add(folderId);
      else next.delete(folderId);
      return next;
    });
  }

  return (
    <nav
      className={cn('resource-navigation', compact && 'is-compact')}
      aria-label="网站与书签"
    >
      <section aria-label="常用网站">
        <div className="nav-section-heading">
          <h2>常用网站</h2>
          <span>{String(FAVORITES.length).padStart(2, '0')}</span>
        </div>
        <ul className="nav-list">
          {FAVORITES.map((site) => (
            <li key={site.url}>
              <SiteLink site={site} compact={compact} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      </section>
      <section className="bookmark-section" aria-label="书签">
        <div className="nav-section-heading">
          <h2>书签</h2>
          <span>{String(BOOKMARK_FOLDERS.length).padStart(2, '0')}</span>
        </div>
        <ul className="nav-list">
          {BOOKMARK_FOLDERS.map((folder) => {
            const open = openFolders.has(folder.id) && !compact;
            const FolderIcon = open ? FolderOpen : Folder;
            return (
              <li key={folder.id}>
                <button
                  type="button"
                  className="folder-trigger"
                  aria-label={folder.name}
                  aria-expanded={open}
                  aria-controls={`${id}-${folder.id}`}
                  title={compact ? folder.name : undefined}
                  onClick={() => toggleFolder(folder.id)}
                >
                  <FolderIcon
                    className="folder-icon"
                    size={18}
                    aria-hidden="true"
                  />
                  <span className="nav-label">{folder.name}</span>
                  <span className="folder-count">{folder.links.length}</span>
                  {open ? (
                    <ChevronDown
                      className="folder-chevron"
                      size={13}
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="folder-chevron"
                      size={13}
                      aria-hidden="true"
                    />
                  )}
                </button>
                <ul
                  className="folder-links"
                  id={`${id}-${folder.id}`}
                  hidden={!open}
                >
                  {folder.links.map((site) => (
                    <li key={site.url}>
                      <SiteLink site={site} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>
    </nav>
  );
}

const MODES = [
  {
    id: 'pinned',
    name: '固定展开',
    description: '始终显示完整导航',
    icon: Pin,
  },
  {
    id: 'hover',
    name: '悬停展开',
    description: '移入图标栏时临时展开',
    icon: MousePointer2,
  },
  {
    id: 'collapsed',
    name: '仅图标',
    description: '保留轻巧的图标栏',
    icon: PanelLeft,
  },
] as const;

export function DesktopSidebar({
  mode,
  onModeChange,
}: {
  mode: SidebarMode;
  onModeChange: (mode: SidebarMode) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const expanded =
    mode === 'pinned' || (mode === 'hover' && (hovered || focused || menuOpen));
  const activeMode = MODES.find(({ id }) => id === mode) ?? MODES[0];

  function changeMenuOpen(open: boolean) {
    setMenuOpen(open);
    // Portalled menu items can unmount without firing a pointer-leave event.
    if (!open) setHovered(sidebarRef.current?.matches(':hover') ?? false);
  }

  return (
    <div className="sidebar-slot" data-mode={mode}>
      <aside
        ref={sidebarRef}
        className={cn('desktop-sidebar', !expanded && 'is-compact')}
        data-expanded={expanded}
        aria-label="资源侧边栏"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onFocusCapture={(event) =>
          setFocused(event.target.matches(':focus-visible'))
        }
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <header className="sidebar-header">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              F<span />
            </span>
            <span className="brand-name">FFF Start</span>
          </div>
          <button
            className="icon-button sidebar-toggle"
            type="button"
            aria-label={expanded ? '折叠侧边栏' : '展开侧边栏'}
            title={expanded ? '折叠侧边栏' : '展开侧边栏'}
            onClick={() => onModeChange(expanded ? 'collapsed' : 'pinned')}
          >
            {expanded ? (
              <PanelLeftClose size={18} />
            ) : (
              <PanelLeftOpen size={18} />
            )}
          </button>
        </header>
        <SidebarNavigation
          compact={!expanded}
          onExpand={() => onModeChange('pinned')}
        />
        <footer className="sidebar-footer">
          <Popover.Root open={menuOpen} onOpenChange={changeMenuOpen}>
            <Popover.Trigger asChild>
              <button
                className="mode-trigger"
                type="button"
                aria-label="侧边栏模式"
                title="侧边栏模式"
              >
                <activeMode.icon size={17} aria-hidden="true" />
                <span className="nav-label">{activeMode.name}</span>
                <ChevronDown
                  className="folder-chevron"
                  size={13}
                  aria-hidden="true"
                />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="popover mode-popover"
                side="right"
                align="end"
                sideOffset={12}
                aria-label="侧边栏模式选项"
              >
                <p className="popover-heading">侧边栏</p>
                {MODES.map((option) => (
                  <button
                    type="button"
                    className="option-row mode-option"
                    key={option.id}
                    aria-pressed={option.id === mode}
                    onClick={() => {
                      onModeChange(option.id);
                      changeMenuOpen(false);
                    }}
                  >
                    <option.icon size={17} aria-hidden="true" />
                    <span>
                      <span className="option-name">{option.name}</span>
                      <span className="option-description">
                        {option.description}
                      </span>
                    </span>
                    {option.id === mode && (
                      <Check
                        className="option-check"
                        size={15}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
          <span className="sidebar-version">
            FFF Start <span>V0.1</span>
          </span>
        </footer>
      </aside>
    </div>
  );
}

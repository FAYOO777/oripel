import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Menu, X } from 'lucide-react';
import { DEFAULT_GREETING } from '@fff/core/defaults';
import { BackgroundPicker } from './components/background-picker';
import { SearchBox } from './components/search-box';
import { DesktopSidebar, SidebarNavigation } from './components/sidebar';
import { usePreferences } from './lib/use-preferences';
import { cn } from './lib/utils';

export function StartPage({ className }: { className?: string }) {
  const [preferences, updatePreferences] = usePreferences();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setDrawerOpen(false);
    }
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  return (
    <div className={cn('start-app', className)}>
      <a className="skip-link" href="#search-canvas">
        跳转到搜索
      </a>
      <DesktopSidebar
        mode={preferences.sidebarMode}
        onModeChange={(sidebarMode) => updatePreferences({ sidebarMode })}
      />
      <main
        id="search-canvas"
        className={`search-canvas background--${preferences.background}`}
      >
        <div className="canvas-background" aria-hidden="true" />
        <Dialog.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <Dialog.Trigger asChild>
            <button
              className="icon-button mobile-menu-trigger"
              type="button"
              aria-label="打开资源导航"
            >
              <Menu size={21} />
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="drawer-overlay" />
            <Dialog.Content
              className="mobile-drawer"
              aria-describedby={undefined}
            >
              <header className="sidebar-header">
                <Dialog.Title className="brand">
                  <span className="brand-mark" aria-hidden="true">
                    F<span />
                  </span>
                  <span className="brand-name">FFF Start</span>
                </Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="关闭资源导航"
                  >
                    <X size={19} />
                  </button>
                </Dialog.Close>
              </header>
              <SidebarNavigation onNavigate={() => setDrawerOpen(false)} />
              <footer className="drawer-footer">
                你的常用网站，触手可及。
              </footer>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="search-content">
          <h1 className="greeting">{DEFAULT_GREETING}</h1>
          <SearchBox
            engineId={preferences.engine}
            onEngineChange={(engine) => updatePreferences({ engine })}
          />
        </div>
        <BackgroundPicker
          background={preferences.background}
          onChange={(background) => updatePreferences({ background })}
        />
      </main>
    </div>
  );
}

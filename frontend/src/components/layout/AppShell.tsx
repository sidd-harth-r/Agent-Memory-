import { Suspense, useEffect, useRef, useState } from 'react';
import { ChartSkeleton } from '../common/Layout';
import { Outlet, useLocation } from 'react-router-dom';
import { NAV } from './nav';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { CommandPalette } from './CommandPalette';
import { Toaster } from '../common/Overlays';

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('am.sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const currIndex = NAV.findIndex((n) => pathname.startsWith(n.to));
  const lastNavRef = useRef<{ path: string; index: number; anim: string }>({
    path: pathname,
    index: currIndex,
    anim: 'animate-page-enter',
  });

  if (lastNavRef.current.path !== pathname) {
    const prevIdx = lastNavRef.current.index;
    const anim =
      currIndex >= 0 && prevIdx >= 0 && currIndex !== prevIdx
        ? currIndex > prevIdx
          ? 'animate-page-enter-down'
          : 'animate-page-enter-up'
        : 'animate-page-enter';
    lastNavRef.current = { path: pathname, index: currIndex, anim };
  }

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('am.sidebar', c ? 'expanded' : 'collapsed');
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-enamel-700 focus:px-3 focus:py-2">
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={<div className="animate-fade-in"><ChartSkeleton height={420} /></div>}>
            <div key={pathname} className={lastNavRef.current.anim}>
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
      <CommandPalette />
      <Toaster />
    </div>
  );
}

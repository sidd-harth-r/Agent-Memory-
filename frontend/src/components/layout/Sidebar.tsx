import { Link, NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import { cx } from '../../utils/format';
import { NAV } from './nav';

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden className="shrink-0">
        <path d="M3 11h10l5 5h11" stroke="#E0463C" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <path d="M3 22h10l5-6" stroke="#3B7FF0" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <circle cx="18" cy="16" r="4.4" fill="#F2EFE6" stroke="#0B1230" strokeWidth="2" />
      </svg>
      {!collapsed && (
        <div className="leading-none">
          <div className="text-[15px] font-bold tracking-[-0.01em]">AgentMemory</div>
          <div className="mt-1 text-2xs font-semibold uppercase tracking-[0.1em] text-ink-3">Memory Observatory</div>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: { collapsed: boolean; onToggle: () => void; mobileOpen: boolean; onMobileClose: () => void }) {
  const { rendered: mobileRendered, leaving: mobileLeaving } = useAnimatedPresence(mobileOpen, 170);
  const body = (isMobile: boolean) => {
    const narrow = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col">
        <div className={cx('flex h-14 items-center border-b border-enamel-600', narrow ? 'justify-center px-2' : 'justify-between px-4')}>
          <Link to="/" title="Cover page" className="rounded">
            <Logo collapsed={narrow} />
          </Link>
          {isMobile && (
            <button type="button" onClick={onMobileClose} className="rounded p-1.5 text-ink-3 hover:bg-enamel-700 hover:text-porcelain" aria-label="Close navigation">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Main">
          <ul className={cx("relative flex flex-col gap-0.5", !narrow && "before:absolute before:bottom-4 before:left-[9px] before:top-4 before:w-[2px] before:rounded-full before:bg-line-cobalt/35")}>
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  onClick={isMobile ? onMobileClose : undefined}
                  title={narrow ? item.label : undefined}
                  className={({ isActive }) =>
                    cx(
                      'group relative flex h-9 items-center gap-3 rounded-md text-sm font-semibold transition-colors',
                      narrow ? "justify-center px-0" : "pl-7 pr-3",
                      isActive ? 'bg-enamel-700 text-porcelain' : 'text-ink-2 hover:bg-enamel-750 hover:text-porcelain',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {!narrow && (
                        <span
                          aria-hidden
                          className={cx("absolute left-[4px] top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-[3px] transition-all duration-200", isActive ? "scale-110 border-line-cobalt bg-porcelain" : "scale-90 border-transparent bg-transparent group-hover:scale-100 group-hover:border-enamel-500 group-hover:bg-enamel-850")}
                        />
                      )}
                      <item.icon className={cx('h-[18px] w-[18px] shrink-0', isActive ? 'text-link' : 'text-ink-3 group-hover:text-ink-2')} aria-hidden />
                      {!narrow && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        {!isMobile && (
          <button
            type="button"
            onClick={onToggle}
            className={cx('flex h-11 items-center gap-2 border-t border-enamel-600 text-xs font-semibold text-ink-3 hover:text-porcelain', narrow ? 'justify-center' : 'px-4')}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!narrow && 'Collapse'}
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      <aside className={cx('sticky top-0 hidden h-screen shrink-0 border-r border-enamel-600 bg-enamel-950 transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block', collapsed ? 'w-[64px]' : 'w-[236px]')}>
        {body(false)}
      </aside>
      {mobileRendered && (
        <div
          className={cx('fixed inset-0 z-40 bg-[#030614]/60 backdrop-blur-[1px] lg:hidden', mobileLeaving ? 'animate-backdrop-out' : 'animate-backdrop-in')}
          onMouseDown={(e) => e.target === e.currentTarget && onMobileClose()}
        >
          <aside className={cx('h-full w-[260px] border-r border-enamel-600 bg-enamel-950 shadow-pop', mobileLeaving ? 'animate-drawer-left-out' : 'animate-drawer-left-in')}>
            {body(true)}
          </aside>
        </div>
      )}
    </>
  );
}

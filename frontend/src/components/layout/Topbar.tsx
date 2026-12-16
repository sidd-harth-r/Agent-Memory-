import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, FolderKanban, LogOut, Menu, Search, Settings, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDirectory } from '../../hooks/useDirectory';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import { useDismiss } from '../../hooks/useDisclosure';
import { useAsync } from '../../hooks/useAsync';
import { listNotifications, markNotificationsRead } from '../../services/observabilityService';
import { cx, timeAgo } from '../../utils/format';
import { Avatar, DemoBadge } from '../common/Badges';
import { NAV } from './nav';

function ProjectSelector() {
  const { projectId, setProjectId } = useApp();
  const dir = useDirectory();
  return (
    <label className="relative hidden items-center md:flex">
      <span className="sr-only">Project context</span>
      <FolderKanban aria-hidden className="pointer-events-none absolute left-2.5 h-4 w-4 text-ink-3" />
      <select
        value={projectId}
        onChange={(e) => setProjectId(e.target.value)}
        className="h-9 max-w-[230px] cursor-pointer appearance-none truncate rounded-md border border-enamel-600 bg-enamel-850 pl-8 pr-8 text-sm font-semibold text-porcelain hover:border-enamel-500 focus:border-line-cobalt focus:outline-none"
      >
        <option value="all">All projects</option>
        {dir.projectList.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 h-4 w-4 text-ink-3" />
    </label>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { rendered, leaving } = useAnimatedPresence(open, 120);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const navigate = useNavigate();
  const [readTick, setReadTick] = useState(0);
  const res = useAsync(() => listNotifications(), [readTick]);
  const items = res.data ?? [];
  const unread = items.filter((n) => !n.read).length;
  const markRead = (ids: string[]) => {
    markNotificationsRead(ids);
    setReadTick((t) => t + 1);
  };
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-enamel-750 hover:text-porcelain"
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-line-scarlet px-1 font-mono text-[10px] font-semibold text-white">{unread}</span>}
      </button>
      {rendered && (
        <div className={cx('absolute right-0 top-11 z-30 w-[min(92vw,360px)] origin-top-right rounded-lg border border-enamel-500 bg-enamel-800 shadow-pop', leaving ? 'animate-pop-out' : 'animate-pop-in')}>
          <div className="flex items-center justify-between border-b border-enamel-600 px-4 py-2.5">
            <span className="text-sm font-bold">Notifications</span>
            <button type="button" className="text-xs font-semibold text-link hover:underline disabled:text-ink-3 disabled:no-underline" disabled={!unread} onClick={() => markRead(items.map((n) => n.id))}>
              Mark all read
            </button>
          </div>
          <ul className="max-h-[360px] overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-3">{res.loading ? 'Loading…' : 'No supersessions, conflicts or consolidations yet.'}</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    markRead([n.id]);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                  className="flex w-full gap-3 border-b border-enamel-600 px-4 py-3 text-left last:border-0 hover:bg-enamel-750"
                >
                  <span aria-hidden className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : n.tone === 'warn' ? 'bg-status-warn' : 'bg-link')} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{n.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-2">{n.body}</span>
                    <span className="mt-1 block font-mono text-2xs text-ink-3">{timeAgo(n.at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const [open, setOpen] = useState(false);
  const { rendered, leaving } = useAnimatedPresence(open, 120);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const { user: me, logout } = useApp();
  const navigate = useNavigate();
  if (!me) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md p-1 hover:bg-enamel-750" aria-label="Open profile menu" aria-expanded={open}>
        <Avatar initials={me.initials} />
        <ChevronDown className="hidden h-4 w-4 text-ink-3 sm:block" aria-hidden />
      </button>
      {rendered && (
        <div className={cx('absolute right-0 top-11 z-30 w-64 origin-top-right rounded-lg border border-enamel-500 bg-enamel-800 py-1 shadow-pop', leaving ? 'animate-pop-out' : 'animate-pop-in')} role="menu">
          <div className="border-b border-enamel-600 px-4 py-3">
            <p className="text-sm font-semibold">{me.name}</p>
            <p className="text-xs text-ink-3">{me.role || me.email}</p>
          </div>
          <Link role="menuitem" to="/settings#profile" onClick={close} className="flex items-center gap-2.5 px-4 py-2 text-sm text-ink-2 hover:bg-enamel-750 hover:text-porcelain">
            <User className="h-4 w-4" /> Profile
          </Link>
          <Link role="menuitem" to="/settings" onClick={close} className="flex items-center gap-2.5 px-4 py-2 text-sm text-ink-2 hover:bg-enamel-750 hover:text-porcelain">
            <Settings className="h-4 w-4" /> Settings
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              close();
              logout();
              navigate('/login');
            }}
            className="flex w-full items-center gap-2.5 border-t border-enamel-600 px-4 py-2 text-sm text-ink-2 hover:bg-enamel-750 hover:text-porcelain"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { setCommandOpen } = useApp();
  const { pathname } = useLocation();
  const current = NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to))) ?? NAV[0];
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-enamel-600 bg-enamel-900/95 px-4 backdrop-blur-sm sm:px-6">
      <button type="button" onClick={onMenu} className="rounded-md p-1.5 text-ink-2 hover:bg-enamel-750 lg:hidden" aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex items-center gap-1.5 text-sm">
          <li className="hidden text-ink-3 sm:block">Observatory</li>
          <li aria-hidden className="hidden text-ink-3 sm:block">/</li>
          <li className="truncate font-semibold text-porcelain" aria-current="page">
            {current.label}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <ProjectSelector />
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex h-9 items-center gap-2 rounded-md border border-enamel-600 bg-enamel-850 px-2.5 text-sm text-ink-3 hover:border-enamel-500 hover:text-ink-2 xl:w-64"
          aria-label="Open command search"
        >
          <Search className="h-4 w-4" />
          <span className="hidden truncate whitespace-nowrap xl:inline">Search memories, agents…</span>
          <kbd className="ml-auto hidden whitespace-nowrap rounded border border-enamel-500 px-1.5 font-mono text-2xs xl:inline">Ctrl K</kbd>
        </button>
        <DemoBadge className="hidden sm:inline-flex" />
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  );
}

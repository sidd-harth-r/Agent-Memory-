import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bot, CornerDownLeft, Database, FolderKanban, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import { useDirectory } from '../../hooks/useDirectory';
import { cx } from '../../utils/format';
import { NAV } from './nav';

interface Item {
  id: string;
  label: string;
  hint: string;
  group: string;
  icon: React.ReactNode;
  go: string;
}

export function CommandPalette() {
  const { commandOpen, setCommandOpen } = useApp();
  const dir = useDirectory();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [commandOpen, setCommandOpen]);

  useEffect(() => {
    if (commandOpen) {
      setQ('');
      setIdx(0);
    }
  }, [commandOpen]);

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const pages: Item[] = NAV.map((n) => ({ id: n.to, label: n.label, hint: n.description, group: 'Pages', icon: <n.icon className="h-4 w-4" />, go: n.to }));
    const mems: Item[] = Array.from(dir.memories.values())
      .filter((m) => m.status !== 'deleted')
      .map((m) => ({ id: m.id, label: m.title, hint: m.id, group: 'Memories', icon: <Database className="h-4 w-4" />, go: `/memories?id=${m.id}` }));
    const agents: Item[] = dir.agentList.map((a) => ({ id: a.id, label: a.name, hint: `${a.type} agent`, group: 'Agents', icon: <Bot className="h-4 w-4" />, go: `/agents?id=${a.id}` }));
    const projects: Item[] = dir.projectList.map((p) => ({ id: p.id, label: p.name, hint: p.status, group: 'Projects', icon: <FolderKanban className="h-4 w-4" />, go: `/projects?id=${p.id}` }));
    const all = [...pages, ...agents, ...projects, ...mems];
    const filtered = s ? all.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(s)) : [...pages, ...agents.slice(0, 3)];
    const out = filtered.slice(0, 12);
    if (s)
      out.push({ id: 'semantic', label: `Semantic search for “${q.trim()}”`, hint: 'Run through the retrieval pipeline', group: 'Search', icon: <Search className="h-4 w-4" />, go: `/search?q=${encodeURIComponent(q.trim())}` });
    return out;
  }, [q, dir]);

  const { rendered, leaving } = useAnimatedPresence(commandOpen, 150);

  if (!rendered) return null;

  const choose = (i: Item) => {
    setCommandOpen(false);
    navigate(i.go);
  };

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-50 flex items-start justify-center bg-[#030614]/70 p-4 pt-[12vh] backdrop-blur-[2px]',
        leaving ? 'animate-backdrop-out' : 'animate-backdrop-in',
      )}
      onMouseDown={(e) => e.target === e.currentTarget && setCommandOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command search"
        className={cx(
          'w-full max-w-xl overflow-hidden rounded-xl border border-enamel-500 bg-enamel-800 shadow-pop',
          leaving ? 'animate-modal-out' : 'animate-modal-in',
        )}
      >
        <div className="flex items-center gap-3 border-b border-enamel-600 px-4">
          <Search className="h-4 w-4 text-ink-3" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[idx]) choose(items[idx]);
              else if (e.key === 'Escape') setCommandOpen(false);
            }}
            placeholder="Jump to a page, memory, agent or project…"
            className="h-12 flex-1 bg-transparent text-sm text-porcelain placeholder:text-ink-3 focus:outline-none"
            aria-label="Search"
          />
          <kbd className="rounded border border-enamel-500 px-1.5 font-mono text-2xs text-ink-3">Esc</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-y-auto py-1" role="listbox">
          {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-3">Nothing matches “{q}”.</li>}
          {items.map((it, i) => (
            <li key={`${it.group}-${it.id}`} role="option" aria-selected={i === idx}>
              <button
                type="button"
                onMouseEnter={() => setIdx(i)}
                onClick={() => choose(it)}
                className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-left', i === idx ? 'bg-enamel-700' : '')}
              >
                <span className="text-ink-3">{it.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-porcelain">{it.label}</span>
                  <span className="block truncate text-xs text-ink-3">{it.hint}</span>
                </span>
                <span className="label-caps hidden sm:block">{it.group}</span>
                {i === idx && <CornerDownLeft className="h-3.5 w-3.5 text-ink-3" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

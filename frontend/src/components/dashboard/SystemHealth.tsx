import { Boxes, Cpu, Database, Plug, Server, Workflow } from 'lucide-react';
import type { InfraComponent } from '../../types';
import { cx } from '../../utils/format';

const ICONS: Record<string, typeof Database> = { postgres: Database, pgvector: Boxes, mongodb: Database, embedding: Cpu, rest: Server, mcp: Workflow };

const STATUS: Record<InfraComponent['status'], { label: string; dot: string; text: string }> = {
  ok: { label: 'Healthy', dot: 'bg-status-ok', text: 'text-porcelain' },
  down: { label: 'Down', dot: 'bg-status-crit', text: 'text-[#FF8A80]' },
  loading: { label: 'Loading', dot: 'bg-status-warn animate-pulse2', text: 'text-[#F5CD72]' },
  not_implemented: { label: 'Not implemented', dot: 'border-2 border-ink-3', text: 'text-ink-2' },
};

export function SystemHealth({ items }: { items: InfraComponent[] }) {
  return (
    <div>
      <ul className="divide-y divide-enamel-600">
        {items.map((c) => {
          const Icon = ICONS[c.key] ?? Plug;
          const s = STATUS[c.status] ?? STATUS.down;
          return (
            <li key={c.key} className="flex items-start gap-3 px-4 py-3" title={c.endpoint}>
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{c.name}</p>
                <p className="truncate text-xs text-ink-3">{c.detail || c.role}</p>
              </div>
              <span className={cx('inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold', s.text)}>
                <span aria-hidden className={cx('h-2.5 w-2.5 rounded-full', s.dot)} />
                {s.label}
                {c.status === 'ok' && c.latencyMs > 0 && <span className="font-mono font-normal text-ink-3">{c.latencyMs} ms</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-enamel-600 px-4 py-3 text-xs text-ink-3">Live checks from GET /api/v1/system/health. The MCP server is planned for Milestone 5.</p>
    </div>
  );
}

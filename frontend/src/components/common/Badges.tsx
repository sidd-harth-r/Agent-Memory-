import { Lock, Users } from 'lucide-react';
import type { LifecycleStatus, MemoryType, Scope } from '../../types';
import { LINES, STATUS_META, TYPE_META, type LineKey } from '../../utils/vocab';
import { cx } from '../../utils/format';

/** Transit-style route chip, like a line badge on a station sign. */
export function RouteChip({ line, label, className }: { line: LineKey; label?: string; className?: string }) {
  const l = LINES[line];
  return (
    <span
      className={cx('inline-flex h-5 items-center rounded-[3px] px-1.5 text-[10.5px] font-bold uppercase tracking-[0.07em] whitespace-nowrap', className)}
      style={{ background: l.color, color: l.text }}
    >
      {label ?? l.name}
    </span>
  );
}

export function StationDot({ color, hollow, size = 10 }: { color: string; hollow?: boolean; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: hollow ? 'transparent' : color, border: `2px solid ${color}` }}
    />
  );
}

export function StatusBadge({ status }: { status: LifecycleStatus }) {
  const s = STATUS_META[status];
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap', status === 'deleted' ? 'text-ink-3 line-through' : 'text-porcelain')} title={s.description}>
      <StationDot color={s.color} hollow={s.hollow} />
      {s.label}
    </span>
  );
}

export function TypeBadge({ type }: { type: MemoryType }) {
  const t = TYPE_META[type];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2 whitespace-nowrap">
      <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: t.color }} />
      {t.label}
    </span>
  );
}

export function ScopeBadge({ scope }: { scope: Scope }) {
  return scope === 'personal' ? (
    <span className="inline-flex items-center gap-1 rounded border border-[#9085E9]/50 bg-[#9085E9]/10 px-1.5 py-0.5 text-2xs font-semibold text-[#C3BCF7] whitespace-nowrap">
      <Lock className="h-3 w-3" aria-hidden /> Personal
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded border border-[#199E70]/50 bg-[#199E70]/10 px-1.5 py-0.5 text-2xs font-semibold text-[#7FD9B5] whitespace-nowrap">
      <Users className="h-3 w-3" aria-hidden /> Shared
    </span>
  );
}

export function Avatar({ initials, size = 'md' }: { initials: string; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-enamel-600 font-semibold text-porcelain ring-1 ring-enamel-500',
        size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-8 w-8 text-xs',
      )}
    >
      {initials}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cx('inline-flex items-center gap-1.5 rounded-[3px] border border-dashed border-[#F0B43C]/70 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#F5CD72] whitespace-nowrap', className)}
      title="Live data from the AgentMemory API. Records created by the seed script are demonstration records; anything you create is persisted for real."
    >
      Seeded demo data
    </span>
  );
}

export function ScoreBar({ value, color = '#3B7FF0', className, showValue = true, width = 'w-16' }: { value: number; color?: string; className?: string; showValue?: boolean; width?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <span className={cx('relative h-1.5 overflow-hidden rounded-full bg-enamel-600', width)} role="meter" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, value * 100)}%`, background: color }} />
      </span>
      {showValue && <span className="font-mono text-xs tnum text-porcelain">{value.toFixed(2)}</span>}
    </span>
  );
}

/** Agent status as recorded on the agent; deliberately neutral, never a live-connection signal. */
export function ConnectionStatus({ s }: { s: 'connected' | 'idle' | 'disconnected' }) {
  const label = s === 'connected' ? 'Active' : s === 'idle' ? 'Idle' : 'Offline';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-ink-2" title="Status recorded on the agent. Live MCP connection tracking arrives in Milestone 5.">
      <span aria-hidden className={cx('h-2 w-2 rounded-full', s === 'connected' ? 'bg-ink-2' : s === 'idle' ? 'border-2 border-ink-3' : 'border-2 border-dashed border-ink-3')} />
      {label}
    </span>
  );
}

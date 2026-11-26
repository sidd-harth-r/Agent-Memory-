import type { ReactNode } from 'react';
import { cx } from '../../utils/format';

export interface Station {
  key: string;
  label: string;
  meta?: ReactNode;
  interchange?: boolean;
  /** done = passed, current = train here, pending = not yet, skipped = not reached, error */
  state?: 'done' | 'current' | 'pending' | 'skipped' | 'error';
}

/**
 * The app's signature element: a process drawn as a transit line.
 * Stations sit on one coloured track; passed stations fill, the current one
 * carries the "train", and a station can be selected to inspect it.
 */
export function RouteLine({
  stations,
  color,
  selectedKey,
  onSelect,
  progress,
  compact,
  ariaLabel,
}: {
  stations: Station[];
  color: string;
  selectedKey?: string;
  onSelect?: (key: string) => void;
  /** 0..stations.length-1 position of the train; fractional values animate between stations */
  progress?: number;
  compact?: boolean;
  ariaLabel: string;
}) {
  const n = stations.length;
  const pct = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const lastDone = progress ?? stations.reduce((acc, s, i) => (s.state === 'done' || s.state === 'current' ? i : acc), -1);
  return (
    <>
      {/* Phones: the same line runs down the screen */}
      <ol className="relative ml-[7px] border-l-[5px] pl-4 sm:hidden" style={{ borderColor: color }} aria-label={ariaLabel}>
        {stations.map((s, i) => {
          const passed = s.state === 'done' || s.state === 'current' || (progress != null && i <= progress);
          const here = progress != null && Math.round(progress) === i;
          const Tag = onSelect ? 'button' : 'div';
          return (
            <li key={s.key} className="relative">
              <Tag type={onSelect ? 'button' : undefined} onClick={onSelect ? () => onSelect(s.key) : undefined} className="flex w-full items-baseline justify-between gap-3 py-1.5 text-left">
                <span
                  aria-hidden
                  className="absolute -left-[27px] top-2 h-[13px] w-[13px] rounded-full transition-colors"
                  style={{
                    background: s.state === 'error' ? '#F2645B' : passed ? '#F2EFE6' : '#0E1736',
                    border: `3px solid ${s.state === 'skipped' ? '#33477E' : color}`,
                    boxShadow: here || selectedKey === s.key ? `0 0 0 3px ${color}` : undefined,
                  }}
                />
                <span className={cx('station-name', selectedKey === s.key ? 'text-porcelain' : s.state === 'skipped' ? 'text-ink-3' : 'text-ink-2')}>{s.label}</span>
                {s.meta != null && <span className="font-mono text-2xs tnum text-ink-3">{s.meta}</span>}
              </Tag>
            </li>
          );
        })}
      </ol>
    <div className="hidden w-full overflow-x-auto pb-1 sm:block" role="list" aria-label={ariaLabel}>
      <div className={cx('relative', compact ? 'min-w-[480px]' : 'min-w-[640px]')}>
        <div className={cx('relative mx-[calc(100%/var(--n)/2)]', compact ? 'h-6' : 'h-8')} style={{ ['--n' as string]: n }}>
          {/* full track (dim) */}
          <div className="absolute left-0 right-0 top-1/2 h-[6px] -translate-y-1/2 rounded-full" style={{ background: color, opacity: 0.25 }} />
          {/* travelled track */}
          {lastDone >= 0 && (
            <div
              className="absolute left-0 top-1/2 h-[6px] -translate-y-1/2 rounded-full transition-[width] duration-500 ease-out"
              style={{ background: color, width: `${pct(Math.min(lastDone, n - 1))}%` }}
            />
          )}
          {stations.map((s, i) => {
            const passed = s.state === 'done' || s.state === 'current' || (progress != null && i <= progress);
            const isSel = selectedKey === s.key;
            const size = s.interchange ? 20 : 14;
            const Tag = onSelect ? 'button' : 'span';
            return (
              <Tag
                key={s.key}
                type={onSelect ? 'button' : undefined}
                onClick={onSelect ? () => onSelect(s.key) : undefined}
                aria-label={onSelect ? `Inspect ${s.label}` : undefined}
                className={cx(
                  'absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background,box-shadow] duration-300',
                  onSelect && 'cursor-pointer hover:scale-110',
                )}
                style={{
                  left: `${pct(i)}%`,
                  width: size,
                  height: size,
                  background: s.state === 'error' ? '#F2645B' : passed ? '#F2EFE6' : '#0E1736',
                  border: `3px solid ${s.state === 'skipped' ? '#33477E' : color}`,
                  boxShadow: isSel ? `0 0 0 3px #0B1230, 0 0 0 5px ${color}` : s.interchange ? '0 0 0 2px #0B1230' : undefined,
                }}
              />
            );
          })}
          {progress != null && (
            <span
              aria-hidden
              className="absolute top-1/2 h-[10px] w-[26px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-500 ease-out"
              style={{ left: `${pct(progress)}%`, background: color, boxShadow: `0 0 0 2px #0B1230, 0 0 14px ${color}` }}
            />
          )}
        </div>
        <ol className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {stations.map((s) => (
            <li key={s.key} role="listitem" className="px-1 text-center">
              <div className={cx('station-name', s.state === 'skipped' ? 'text-ink-3' : selectedKey === s.key ? 'text-porcelain' : 'text-ink-2')}>{s.label}</div>
              {s.meta && <div className="mt-0.5 font-mono text-2xs tnum text-ink-3">{s.meta}</div>}
            </li>
          ))}
        </ol>
      </div>
    </div>
    </>
  );
}

export interface Stop {
  key: string;
  title: ReactNode;
  time?: string;
  body?: ReactNode;
  color: string;
  hollow?: boolean;
  struck?: boolean;
}

/** Vertical variant: a route running down the page, used for histories. */
export function RouteColumn({ stops, color }: { stops: Stop[]; color: string }) {
  return (
    <ol className="relative">
      {stops.map((s, i) => (
        <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
          {i < stops.length - 1 && <span aria-hidden className="absolute left-[6px] top-4 h-full w-[3px] rounded-full" style={{ background: color, opacity: 0.45 }} />}
          <span
            aria-hidden
            className="relative z-[1] mt-1 h-[15px] w-[15px] shrink-0 rounded-full"
            style={{ background: s.hollow ? '#0E1736' : '#F2EFE6', border: `3px solid ${s.color}` }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <div className={cx('text-sm font-semibold', s.struck && 'line-through decoration-[#E0463C] decoration-2 text-ink-3')}>{s.title}</div>
              {s.time && <time className="font-mono text-2xs tnum text-ink-3">{s.time}</time>}
            </div>
            {s.body && <div className="mt-1 text-sm text-ink-2">{s.body}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

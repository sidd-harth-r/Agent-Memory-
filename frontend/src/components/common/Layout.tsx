import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';
import { cx } from '../../utils/format';
import { Button } from './Button';

export function PageHeader({ title, description, actions, meta }: { title: string; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 pb-6 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-[-0.01em] text-porcelain">{title}</h1>
        {description && <p className="mt-1.5 max-w-[72ch] text-sm text-ink-2">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  flush,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
}) {
  return (
    <section className={cx('panel min-w-0', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-enamel-600 px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-bold text-porcelain">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx(flush ? '' : 'p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

export function KeyValue({ items, cols = 2 }: { items: { k: string; v: ReactNode }[]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cx('grid gap-x-6 gap-y-3', cols === 1 ? 'grid-cols-1' : cols === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-3')}>
      {items.map((it) => (
        <div key={it.k} className="min-w-0">
          <dt className="label-caps">{it.k}</dt>
          <dd className="mt-1 break-words text-sm text-porcelain">{it.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="mb-1 text-ink-3">{icon ?? <Inbox className="h-6 w-6" aria-hidden />}</span>
      <p className="text-sm font-semibold text-porcelain">{title}</p>
      {body && <p className="max-w-[46ch] text-sm text-ink-3">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <AlertTriangle className="h-6 w-6 text-status-crit" aria-hidden />
      <p className="text-sm font-semibold text-porcelain">This data could not be loaded</p>
      <p className="max-w-[52ch] text-sm text-ink-3">{error.message}</p>
      {onRetry && (
        <Button size="sm" className="mt-2" icon={<RotateCw className="h-3.5 w-3.5" />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cx('block rounded skeleton-shimmer', className)} style={style} />;
}

export function LoadingRows({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-enamel-600" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: cols }).map((__, j) => (
            <Skeleton
              key={j}
              className={cx('h-3.5', j === 0 ? 'w-1/3' : 'w-1/6')}
              style={{ animationDelay: `${(i * 45 + j * 30) % 300}ms` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

const CHART_BAR_HEIGHTS = [34, 58, 44, 72, 61, 86, 52, 68, 92, 64, 48, 76, 84, 56, 70, 42, 66, 50];

export function ChartSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div className="flex items-end gap-1.5 px-2 pb-2" style={{ height }} aria-busy="true" aria-label="Loading chart">
      {CHART_BAR_HEIGHTS.map((pct, i) => (
        <Skeleton
          key={i}
          className="flex-1 rounded-t"
          style={{ height: `${pct}%`, animationDelay: `${i * 40}ms` }}
        />
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex animate-fade-in flex-col gap-5" aria-busy="true" aria-label="Loading page">
      <div className="flex flex-col gap-2.5 pb-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="panel grid grid-cols-2 divide-enamel-600 overflow-hidden sm:grid-cols-4 [&>*:not(:last-child)]:border-r [&>*]:border-enamel-600">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2 px-4 py-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <div className="panel p-4">
          <Skeleton className="mb-4 h-4 w-40" />
          <ChartSkeleton height={220} />
        </div>
        <div className="panel overflow-hidden">
          <div className="border-b border-enamel-600 px-4 py-3">
            <Skeleton className="h-4 w-36" />
          </div>
          <LoadingRows rows={5} cols={3} />
        </div>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-enamel-600 bg-enamel-850 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-7 rounded px-2.5 text-xs font-semibold transition-colors',
            value === o.value ? 'bg-enamel-600 text-porcelain' : 'text-ink-3 hover:text-porcelain',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-ink-2">
        {label}
      </label>
      {children}
      {error ? <p className="text-xs text-[#FF8A80]">{error}</p> : hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Select({ value, onChange, children, className, id, ariaLabel }: { value: string; onChange: (v: string) => void; children: ReactNode; className?: string; id?: string; ariaLabel?: string }) {
  return (
    <select id={id} aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className={cx('input cursor-pointer pr-8', className)}>
      {children}
    </select>
  );
}

function pageWindow(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-enamel-600 px-4 py-3 text-xs text-ink-3">
      <span className="tnum">
        Showing <span className="text-porcelain">{from}–{to}</span> of <span className="text-porcelain">{total}</span>
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        {pageWindow(page, pages).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} className="px-1 text-ink-3" aria-hidden>
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPage(p)}
              aria-current={page === p ? 'page' : undefined}
              aria-label={`Page ${p}`}
              className={cx('hidden h-8 min-w-8 rounded px-2 font-mono text-xs tnum sm:block', page === p ? 'bg-enamel-600 text-porcelain' : 'text-ink-3 hover:bg-enamel-750 hover:text-porcelain')}
            >
              {p}
            </button>
          ),
        )}
        <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

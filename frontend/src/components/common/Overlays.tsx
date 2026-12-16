import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cx } from '../../utils/format';
import { Button } from './Button';

function useEscape(onClose: () => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
}

function useExitClose(onClose: () => void, delayMs = 150) {
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);
  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);
  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    timerRef.current = window.setTimeout(onClose, delayMs);
  }, [closing, delayMs, onClose]);
  return { closing, requestClose };
}

function useAutoFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])') ?? ref.current;
    el?.focus();
    return () => prev?.focus?.();
  }, []);
  return ref;
}

export function Modal({ title, description, children, footer, onClose, size = 'md' }: { title: string; description?: string; children: ReactNode; footer?: ReactNode; onClose: () => void; size?: 'sm' | 'md' | 'lg' }) {
  const { closing, requestClose } = useExitClose(onClose, 150);
  useEscape(requestClose);
  const ref = useAutoFocus<HTMLDivElement>();
  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-50 flex items-end justify-center bg-[#030614]/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4',
        closing ? 'animate-backdrop-out' : 'animate-backdrop-in',
      )}
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx(
          'flex max-h-[92vh] w-full flex-col rounded-t-xl border border-enamel-500 bg-enamel-800 shadow-pop sm:rounded-xl',
          closing ? 'animate-modal-out' : 'animate-modal-in',
          size === 'sm' ? 'sm:max-w-md' : size === 'md' ? 'sm:max-w-xl' : 'sm:max-w-3xl',
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-enamel-600 px-5 py-4">
          <div>
            <h2 className="text-md font-bold">{title}</h2>
            {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
          </div>
          <button data-close type="button" onClick={requestClose} className="rounded p-1 text-ink-3 transition-colors hover:bg-enamel-700 hover:text-porcelain" aria-label="Close dialog">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-enamel-600 px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  loading,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3 text-sm text-ink-2">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-status-crit" aria-hidden />
        <div>{body}</div>
      </div>
    </Modal>
  );
}

export function Drawer({ title, subtitle, children, onClose, actions, width = 'max-w-2xl' }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; onClose: () => void; actions?: ReactNode; width?: string }) {
  const { closing, requestClose } = useExitClose(onClose, 170);
  useEscape(requestClose);
  const ref = useAutoFocus<HTMLDivElement>();
  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-40 flex justify-end bg-[#030614]/55 backdrop-blur-[1px]',
        closing ? 'animate-backdrop-out' : 'animate-backdrop-in',
      )}
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className={cx(
          'flex h-full w-full flex-col border-l border-enamel-500 bg-enamel-850 shadow-pop',
          closing ? 'animate-drawer-out' : 'animate-drawer-in',
          width,
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-enamel-600 px-5 py-4">
          <div className="min-w-0">
            <div className="text-md font-bold leading-snug">{title}</div>
            {subtitle && <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-3">{subtitle}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            <button data-close type="button" onClick={requestClose} className="rounded p-1.5 text-ink-3 transition-colors hover:bg-enamel-700 hover:text-porcelain" aria-label="Close panel">
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

export function Toaster() {
  const { toasts, dismiss } = useApp();
  return createPortal(
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? XCircle : Info;
        const color = t.tone === 'success' ? 'text-status-ok' : t.tone === 'error' ? 'text-status-crit' : 'text-link';
        return (
          <div key={t.id} className="pointer-events-auto flex animate-toast-in gap-3 rounded-lg border border-enamel-500 bg-enamel-750 p-3 shadow-pop">
            <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', color)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.body && <p className="mt-0.5 text-xs text-ink-2">{t.body}</p>}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} className="self-start rounded p-0.5 text-ink-3 hover:text-porcelain" aria-label="Dismiss notification">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}

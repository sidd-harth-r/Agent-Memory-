import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cx } from '../../utils/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  loading?: boolean;
}

const styles: Record<Variant, string> = {
  primary: 'bg-line-cobalt text-white hover:bg-[#2F6FDF] border border-[#5A93F3]/40',
  secondary: 'bg-enamel-750 text-porcelain border border-enamel-500 hover:bg-enamel-700 hover:border-[#4A5E96]',
  ghost: 'text-ink-2 hover:text-porcelain hover:bg-enamel-750 border border-transparent',
  danger: 'bg-transparent text-[#FF8A80] border border-[#E0463C]/60 hover:bg-[#E0463C] hover:text-white hover:border-[#E0463C]',
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none',
        size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        styles[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

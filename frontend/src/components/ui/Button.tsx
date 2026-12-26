import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'sage' | 'destructive' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-accent-slate text-white hover:bg-[#1E334A] dark:bg-accent-slate dark:text-[#141312] dark:hover:opacity-90 border border-transparent shadow-paper-sm',
  sage:
    'bg-accent-sage text-white hover:opacity-95 border border-transparent shadow-paper-sm',
  secondary:
    'bg-canvas-card text-ink-primary hover:bg-stone-100 dark:hover:bg-[#2A2622] border border-border-stone shadow-paper-sm',
  destructive:
    'bg-red-50/70 dark:bg-red-950/30 text-accent-crimson dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 border border-red-200 dark:border-red-800 shadow-paper-sm',
  ghost:
    'bg-transparent text-ink-secondary hover:text-ink-primary hover:bg-stone-100/80 dark:hover:bg-stone-800/60 border border-transparent',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5 min-h-[34px]',
  md: 'px-4 py-2 text-sm rounded-lg gap-2 min-h-[40px]',
  lg: 'px-5 py-2.5 text-sm rounded-xl gap-2 min-h-[46px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leftIcon,
      disabled,
      className,
      type = 'button',
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          'inline-flex items-center justify-center font-sans font-bold transition-all select-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-slate focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-bg',
          'active:translate-y-[1px] active:shadow-none',
          'disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed',
          variantClasses[variant],
          sizeClasses[size],
          fullWidth && 'w-full min-h-[46px]',
          className
        )}
        {...props}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0" aria-hidden="true">{leftIcon}</span>
        )}
        <span>{children}</span>
      </button>
    );
  }
);

Button.displayName = 'Button';
export default Button;

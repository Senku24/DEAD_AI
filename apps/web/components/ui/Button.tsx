import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brass-500 text-ink-950 hover:bg-brass-300',
  secondary: 'border border-line bg-ink-800 text-bone-100 hover:border-brass-500',
  danger: 'bg-signal-500 text-bone-100 hover:bg-signal-300',
  ghost: 'text-bone-200 hover:text-brass-300',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

/** 44px minimum touch target (PRD §15.1); focus ring comes from the global brass `:focus-visible`. */
export function Button({ variant = 'primary', className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm px-5 font-sans text-sm font-medium tracking-wide transition-colors duration-[260ms] ease-out disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    />
  );
}

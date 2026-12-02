import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  children: ReactNode;
}

/** Button scale: min height 44px, label is always text (+ optional icon). */
export function Button({ variant = 'primary', className = '', children, ...rest }: ButtonProps) {
  const styles =
    variant === 'primary'
      ? 'bg-primary text-on-primary border border-primary'
      : variant === 'danger'
        ? 'bg-danger text-on-danger border border-danger'
        : 'bg-surface text-ink border border-line';
  return (
    <button
      className={`transition-state inline-flex min-h-[44px] items-center justify-center gap-2 rounded-card px-4 py-2 text-[15px] font-bold disabled:cursor-not-allowed disabled:opacity-45 ${styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

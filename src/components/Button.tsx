import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  children: ReactNode;
}

/** Spec 4.7: min height 48px, label is always text (+ optional icon). */
export function Button({ variant = 'primary', className = '', children, ...rest }: ButtonProps) {
  const styles =
    variant === 'primary'
      ? 'bg-primary text-on-primary border border-primary'
      : variant === 'danger'
        ? 'bg-danger text-on-danger border border-danger'
        : 'bg-surface text-ink border border-line';
  return (
    <button
      className={`transition-state inline-flex min-h-[48px] items-center justify-center gap-2 rounded-card px-5 py-2 text-base font-bold disabled:cursor-not-allowed disabled:opacity-45 ${styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

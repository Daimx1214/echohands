import { AlertTriangle, Info, WifiOff } from 'lucide-react';
import { Button } from './Button';

interface StatusBannerProps {
  tone: 'info' | 'warn' | 'error' | 'offline';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Spec 4.7: banners always come with an action, never a dead end. */
export function StatusBanner({ tone, message, actionLabel, onAction }: StatusBannerProps) {
  const Icon = tone === 'offline' ? WifiOff : tone === 'info' ? Info : AlertTriangle;
  const color =
    tone === 'error' ? 'border-danger text-danger' : tone === 'info' ? 'border-line text-ink' : 'border-accent text-ink';
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-3 rounded-card border bg-surface px-4 py-3 ${color}`}
    >
      <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.75} />
      <p className="min-w-0 flex-1 text-base">{message}</p>
      {actionLabel && onAction && (
        <Button variant="secondary" onClick={onAction} className="min-h-[44px] px-3 py-1">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

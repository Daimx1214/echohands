import { Link } from 'react-router-dom';
import { Siren } from 'lucide-react';

/**
 * Always visible in the header as a 44px danger pill.
 * One tap goes straight to Emergency Mode — no confirmation step.
 * Below 420px the text label yields (icon-only pill, name carried by
 * the aria-label): the full header row overflowed narrow phones.
 */
export function EmergencyButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/emergency"
      className="transition-state inline-flex h-11 items-center justify-center gap-2 rounded-full bg-danger px-3.5 text-sm font-bold text-on-danger"
      aria-label="Emergency mode: speak and show an emergency message"
    >
      <Siren aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.75} />
      {!compact && <span className="hidden min-[420px]:inline">Emergency</span>}
    </Link>
  );
}

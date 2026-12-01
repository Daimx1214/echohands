import { Link } from 'react-router-dom';
import { Siren } from 'lucide-react';

/**
 * Spec 4.7/5.3: always visible in the header, danger colour, 56px tall.
 * One tap goes straight to Emergency Mode — no confirmation step.
 */
export function EmergencyButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/emergency"
      className="transition-state inline-flex h-14 items-center justify-center gap-2 rounded-card bg-danger px-4 font-bold text-on-danger"
      aria-label="Emergency mode: speak and show an emergency message"
    >
      <Siren aria-hidden className="h-6 w-6" strokeWidth={1.75} />
      {!compact && <span>Emergency</span>}
    </Link>
  );
}

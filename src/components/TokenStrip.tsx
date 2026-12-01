import { Send, Trash2, Undo2, X } from 'lucide-react';
import { Button } from './Button';

interface TokenStripProps {
  tokens: string[];
  onRemove: (index: number) => void;
  onSend: () => void;
  onClear: () => void;
  onUndo: () => void;
  sending?: boolean;
}

/**
 * Spec 4.7: chips of recognised signs, each removable; SEND and CLEAR on the
 * right; an Undo-last button. SEND is disabled when empty (spec 9.5).
 */
export function TokenStrip({ tokens, onRemove, onSend, onClear, onUndo, sending }: TokenStripProps) {
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex min-h-[44px] flex-wrap items-center gap-2" aria-label="Signed words">
        {tokens.length === 0 && (
          <p className="text-muted">Signs you make will appear here as words.</p>
        )}
        {tokens.map((token, i) => (
          <span
            key={`${token}-${i}`}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-3 py-1 font-bold"
          >
            {token}
            <button
              onClick={() => onRemove(i)}
              aria-label={`Remove ${token}`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full"
            >
              <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={onSend} disabled={tokens.length === 0 || sending}>
          <Send aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Send
        </Button>
        <Button variant="secondary" onClick={onUndo} disabled={tokens.length === 0}>
          <Undo2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Undo last
        </Button>
        <Button variant="secondary" onClick={onClear} disabled={tokens.length === 0}>
          <Trash2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Clear
        </Button>
      </div>
    </div>
  );
}

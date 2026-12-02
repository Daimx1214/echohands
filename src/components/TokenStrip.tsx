import { Send, Trash2, Undo2, X } from 'lucide-react';
import { Button } from './Button';

interface TokenStripProps {
  tokens: string[];
  onRemove: (index: number) => void;
  onSend: () => void;
  onClear: () => void;
  onUndo: () => void;
  sending?: boolean;
  /** True when the undo history is non-empty. Undo must stay available
   *  after Clear (which empties the strip), so this cannot be derived
   *  from tokens.length. */
  canUndo?: boolean;
  /** True when a fingerspelled word is still being spelled (not yet
   *  flushed into tokens). Send must work then — Send flushes it. */
  hasPendingWord?: boolean;
}

/**
 * Spec 4.7: chips of recognised signs, each removable; SEND and CLEAR on the
 * right; an Undo-last button. SEND is disabled when there is nothing to
 * send — no tokens AND no half-spelled word (spec 9.5).
 */
export function TokenStrip({
  tokens,
  onRemove,
  onSend,
  onClear,
  onUndo,
  sending,
  canUndo = false,
  hasPendingWord = false,
}: TokenStripProps) {
  const hasContent = tokens.length > 0 || hasPendingWord;
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <div className="flex min-h-[44px] flex-wrap items-center gap-2" aria-label="Signed words">
        {tokens.length === 0 && !hasPendingWord && (
          <p className="text-muted">Signs you make will appear here as words.</p>
        )}
        {tokens.map((token, i) => (
          <span
            key={`${token}-${i}`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-line bg-bg py-0 pl-3.5 pr-0.5 font-bold"
          >
            {token}
            {/* The remove target is the full 44px chip height — it used
                to be a 24px button, far under the app's 44px minimum. */}
            <button
              onClick={() => onRemove(i)}
              aria-label={`Remove ${token}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full"
            >
              <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </span>
        ))}
        {hasPendingWord && (
          <span className="inline-flex min-h-[44px] items-center rounded-full border border-dashed border-line bg-bg px-3.5 py-0 font-bold text-muted">
            spelling…
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={onSend} disabled={!hasContent || sending}>
          <Send aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Send
        </Button>
        <Button variant="secondary" onClick={onUndo} disabled={!canUndo}>
          <Undo2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Undo last
        </Button>
        <Button variant="secondary" onClick={onClear} disabled={!hasContent}>
          <Trash2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Clear
        </Button>
      </div>
    </div>
  );
}

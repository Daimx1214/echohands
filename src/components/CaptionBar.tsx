interface CaptionBarProps {
  text: string;
  /** User-selected caption size in px (spec 4.4: 28 / 40 / 56). */
  size: number;
}

/**
 * Spec 4.7: large text area, aria-live polite, question mark highlighted in
 * the accent colour (never colour alone — the '?' itself carries meaning).
 */
export function CaptionBar({ text, size }: CaptionBarProps) {
  const isQuestion = text.trimEnd().endsWith('?');
  const body = isQuestion ? text.trimEnd().slice(0, -1) : text;
  return (
    <div
      aria-live="polite"
      className="rounded-card border border-line bg-surface px-4 py-3 font-bold leading-snug"
      style={{ fontSize: size, minHeight: size * 1.6 }}
    >
      {body || <span className="text-muted">Your sentence will appear here</span>}
      {isQuestion && <span className="text-accent">?</span>}
    </div>
  );
}

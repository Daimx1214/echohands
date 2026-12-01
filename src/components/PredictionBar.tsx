interface PredictionBarProps {
  suggestions: string[];
  onPick: (text: string) => void;
}

/** Spec 4.7: max 4 suggested phrases, one tap to send. Hidden when empty. */
export function PredictionBar({ suggestions, onPick }: PredictionBarProps) {
  if (suggestions.length === 0) return null;
  return (
    <div aria-label="Suggested phrases" className="flex flex-wrap gap-2">
      {suggestions.slice(0, 4).map((s) => (
        <button
          key={s}
          onClick={() => onPick(s)}
          className="transition-state min-h-[48px] rounded-full border border-primary bg-surface px-4 font-bold text-primary"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

import { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';
import { planSigns, type PlanItem } from '../lib/avatar/animator';
import { FINGERSPELL_MS } from '../lib/avatar/fingerspell';
import signsData from '../data/signs.json';
import alphabetData from '../data/alphabet.json';

interface SignEntry {
  id: string;
  gloss: string;
  category: string;
  english: string;
  kind: string;
  description: string;
}

const SIGNS = signsData as SignEntry[];
const ALPHABET = alphabetData as Array<{ letter: string; handshape: string }>;

function spellPlan(text: string): PlanItem[] {
  return text
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    // Apostrophes are not letters: strip them so they cannot burn a
    // blank fingerspell slot (same rule as planSigns in animator.ts).
    .map((word) => word.replace(/'/g, ''))
    .filter(Boolean)
    .map((word) => ({ type: 'spell' as const, id: word, ms: word.length * FINGERSPELL_MS }));
}

/**
 * Spec 5.3 Dictionary: search, tap a sign and the avatar plays it;
 * fingerspell any word, including words with no sign.
 */
export default function Dictionary() {
  const [query, setQuery] = useState('');
  const [freeText, setFreeText] = useState('');
  const [plan, setPlan] = useState<PlanItem[] | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const [selected, setSelected] = useState<SignEntry | null>(null);

  const results = useMemo(
    () =>
      SIGNS.filter(
        (s) =>
          query === '' ||
          s.english.includes(query.toLowerCase()) ||
          s.gloss.toLowerCase().includes(query.toLowerCase()) ||
          s.category.includes(query.toLowerCase()),
      ),
    [query],
  );

  const avatarSectionRef = useRef<HTMLElement | null>(null);

  const play = (next: PlanItem[], sign: SignEntry | null) => {
    setPlan(next);
    setSelected(sign);
    setPlayKey((k) => k + 1);
    // On a phone the avatar sits BELOW the full results list and the
    // fingerspell form: tapping a sign played it far off-screen and
    // nothing visibly happened. Bring the stage to the user (desktop
    // shows both columns at once, so no scroll there).
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 1023px)').matches
    ) {
      requestAnimationFrame(() => {
        avatarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-black">Sign dictionary</h1>
      <p className="max-w-2xl">
        Look up how to sign a word. The same dictionary powers the MCP server
        that other AI tools can query.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-3" aria-label="Search the dictionary">
          <label className="relative block">
            <Search aria-hidden className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                // The selection (and its "Fingerspell …" button beside the
                // avatar) is a product of searching: clearing the search
                // must clear it too, or a stale button for the old result
                // lingers next to an empty query.
                if (e.target.value === '') setSelected(null);
              }}
              placeholder="Search a word or category"
              aria-label="Search the dictionary"
              className="min-h-[48px] w-full rounded-card border border-line bg-surface pl-10 pr-3 text-base"
            />
          </label>
          <ul className="flex flex-col gap-2">
            {results.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => play(planSigns(s.english), s)}
                  aria-pressed={selected?.id === s.id}
                  className={`transition-state flex w-full flex-col rounded-card border px-4 py-3 text-left ${
                    selected?.id === s.id ? 'border-primary bg-surface' : 'border-line bg-surface'
                  }`}
                >
                  <span className="text-lg font-bold capitalize">{s.english}</span>
                  <span className="text-sm capitalize text-muted">
                    {s.category} · {s.kind} sign
                  </span>
                  <span className="mt-1 text-sm">{s.description}</span>
                </button>
              </li>
            ))}
            {results.length === 0 && (
              <li className="text-muted">
                No sign with that name yet — fingerspell it below instead.
              </li>
            )}
          </ul>

          <form
            className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (freeText.trim()) play(spellPlan(freeText), null);
            }}
          >
            <label className="font-bold" htmlFor="spell-input">
              Fingerspell any word
            </label>
            <input
              id="spell-input"
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              placeholder="Type any word, e.g. a name"
              className="min-h-[48px] rounded-card border border-line bg-bg px-3 text-base"
            />
            <Button type="submit" disabled={!freeText.trim()}>
              Fingerspell it
            </Button>
          </form>
        </section>

        <section aria-label="Avatar playback" ref={avatarSectionRef} className="scroll-mt-20">
          <AvatarStage plan={plan} playKey={playKey} />
          {selected && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => play(spellPlan(selected.english), selected)}
              >
                Fingerspell “{selected.english}”
              </Button>
            </div>
          )}
          <h2 className="mb-2 mt-5 text-xl font-bold">Letters</h2>
          <div className="flex flex-wrap gap-2">
            {ALPHABET.map(({ letter, handshape }) => (
              <button
                key={letter}
                title={handshape}
                aria-label={`Letter ${letter}: ${handshape}`}
                onClick={() => play([{ type: 'spell', id: letter, ms: 1200 }], null)}
                className="transition-state inline-flex h-12 w-12 items-center justify-center rounded-card border border-line bg-surface font-display text-xl font-black"
              >
                {letter}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

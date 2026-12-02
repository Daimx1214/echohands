import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import signsData from '../data/signs.json';
import { loadProgress, masteryDots } from './learnProgress';

interface SignEntry {
  id: string;
  gloss: string;
  category: string;
  english: string;
  kind: string;
}

const SIGNS = signsData as SignEntry[];
const CATEGORIES = ['all', 'greetings', 'medical', 'family', 'needs', 'emergency'] as const;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Spec 5.3 Learn list: 30 words + A-Z grid, category filter, search. */
export default function LearnList() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [progress] = useState(loadProgress);

  const words = useMemo(
    () =>
      SIGNS.filter(
        (s) =>
          (category === 'all' || s.category === category) &&
          (query === '' ||
            s.english.includes(query.toLowerCase()) ||
            s.gloss.toLowerCase().includes(query.toLowerCase())),
      ),
    [query, category],
  );

  // Search filters the letter grid too — it used to filter only word
  // signs, leaving all 26 letters on screen whatever was typed.
  const letters = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LETTERS;
    return LETTERS.filter((l) => l.toLowerCase().includes(q));
  }, [query]);

  const dots = (filled: number) => (
    <span aria-label={`${filled} of 3 practice passes`} className="inline-flex gap-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`h-2.5 w-2.5 rounded-full ${i < filled ? 'bg-success' : 'border border-line bg-bg'}`}
        />
      ))}
    </span>
  );

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-black">Learn signs</h1>
      <p className="max-w-2xl">
        Pick a sign, watch the avatar, then copy it in front of your camera.
        EchoHands scores each finger, so you can see exactly what to fix.
        Score 80 or more three times to master a sign.
      </p>

      <label className="relative block max-w-md">
        <Search aria-hidden className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" strokeWidth={1.75} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search signs"
          aria-label="Search signs"
          className="min-h-[48px] w-full rounded-card border border-line bg-surface pl-10 pr-3 text-base"
        />
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Category filter">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={`min-h-[48px] rounded-full border px-4 font-bold capitalize ${
              category === c ? 'border-primary bg-primary text-on-primary' : 'border-line bg-surface text-ink'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <section aria-label="Word signs">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {words.map((s) => (
            <Link
              key={s.id}
              to={`/learn/${s.id}`}
              className="transition-state flex flex-col gap-1 rounded-card border border-line bg-surface p-4"
            >
              <span className="text-xl font-bold capitalize">{s.english}</span>
              <span className="text-sm capitalize text-muted">
                {s.category} · {s.kind}
              </span>
              {dots(masteryDots(s.id, progress))}
            </Link>
          ))}
        </div>
        {words.length === 0 && <p className="text-muted">No signs match that search.</p>}
      </section>

      <section aria-label="Fingerspelling letters">
        <h2 className="mb-3 text-xl font-bold">Fingerspelling A–Z</h2>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-9">
          {letters.map((letter) => (
            <Link
              key={letter}
              to={`/learn/letter-${letter}`}
              className="transition-state flex flex-col items-center gap-1 rounded-card border border-line bg-surface p-3"
            >
              <span className="font-display text-2xl font-black">{letter}</span>
              {dots(masteryDots(`letter-${letter}`, progress))}
            </Link>
          ))}
        </div>
        {letters.length === 0 && <p className="text-muted">No letters match that search.</p>}
      </section>
    </div>
  );
}

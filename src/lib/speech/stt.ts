// Speech-to-text — spec 8.1/8.6. Chrome's Web Speech STT is server-based
// (needs internet); Firefox has none. Both cases return null here and the
// UI offers typed input instead — that is stated plainly in the app.

interface SpeechRecognitionResultItem {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionResultItem;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionCtor = new () => SpeechRecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = (w['SpeechRecognition'] ?? w['webkitSpeechRecognition']) as
    | RecognitionCtor
    | undefined;
  return ctor ?? null;
}

export function sttSupported(): boolean {
  return recognitionCtor() !== null;
}

/** Returns null when speech recognition is unsupported (spec 8.1). */
export function startListening(
  o: { lang: string },
  onText: (t: string, final: boolean) => void,
): { stop(): void } | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  try {
    const rec = new Ctor();
    rec.lang = o.lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        onText(r[0].transcript, r.isFinal);
      }
    };
    rec.start();
    return {
      stop() {
        try {
          rec.stop();
        } catch {
          // already stopped
        }
      },
    };
  } catch {
    return null;
  }
}

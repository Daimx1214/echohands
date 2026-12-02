// Text-to-speech — spec 8.1. Wraps the Web Speech API with feature
// detection; when no voice exists the caller shows text only (spec 9.5).
export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Pick the English voice, waiting briefly if the voice list is not
 * populated yet. Chrome commonly returns an EMPTY list from getVoices()
 * on first use and fills it in when 'voiceschanged' fires; reading it
 * synchronously (the old behaviour) silently lost the intended voice.
 * Bounded at ~500 ms — after that we fall back to whatever exists,
 * exactly like before (no voice set → the browser default speaks).
 */
export function pickEnglishVoice(
  synth: SpeechSynthesis,
  timeoutMs = 500,
): Promise<SpeechSynthesisVoice | null> {
  const pick = (): SpeechSynthesisVoice | null =>
    synth.getVoices().find((v) => v.lang.startsWith('en')) ?? null;
  const immediate = pick();
  if (immediate || synth.getVoices().length > 0) {
    // Either we already have the voice, or the list is populated and
    // simply has no English voice — waiting would not change either.
    return Promise.resolve(immediate);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', onVoicesChanged);
      resolve(pick());
    };
    const onVoicesChanged = () => {
      if (pick()) finish();
    };
    timer = window.setTimeout(finish, timeoutMs);
    synth.addEventListener?.('voiceschanged', onVoicesChanged);
  });
}

export function speak(
  text: string,
  o: {
    rate?: number;
    pitch?: number;
    volume?: number;
    question?: boolean;
    /** Fired if/when the utterance actually starts sounding. Lets a
     *  caller detect the autoplay-blocked case: on a page the browser
     *  considers not-yet-activated, Chrome silently drops the utterance
     *  and onstart NEVER fires (no error either). */
    onStart?: () => void;
  } = {},
): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported() || !text.trim()) {
      resolve();
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = o.rate ?? 1;
      // Question intonation (spec 7.4): raised pitch, slightly slower end.
      utter.pitch = o.pitch ?? (o.question ? 1.1 : 1);
      if (o.question) utter.rate = (o.rate ?? 1) * 0.95;
      utter.volume = o.volume ?? 1;
      utter.onstart = () => o.onStart?.();
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      void pickEnglishVoice(synth).then((en) => {
        if (en) utter.voice = en;
        try {
          synth.speak(utter);
        } catch {
          resolve();
        }
      });
    } catch {
      resolve();
    }
  });
}

export function stopSpeaking(): void {
  if (ttsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

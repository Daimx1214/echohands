// Text-to-speech — spec 8.1. Wraps the Web Speech API with feature
// detection; when no voice exists the caller shows text only (spec 9.5).
export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speak(
  text: string,
  o: { rate?: number; pitch?: number; volume?: number; question?: boolean } = {},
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
      const voices = synth.getVoices();
      const en = voices.find((v) => v.lang.startsWith('en'));
      if (en) utter.voice = en;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      synth.speak(utter);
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

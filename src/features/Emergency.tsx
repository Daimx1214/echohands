import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, Play, Volume2 } from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';
import { planSigns } from '../lib/avatar/animator';
import { speak } from '../lib/speech/tts';
import { useAppStore } from '../app/store';

/**
 * Spec 5.3 Emergency: full-screen, biggest text, avatar signs the
 * script, works fully offline. Speech: the message speaks on entry
 * when the browser allows sound — arriving via an in-app tap counts as
 * activation, but on a DEEP LINK (fresh tab, no prior gesture) Chrome
 * silently drops the utterance. For that case the first tap or
 * keypress anywhere speaks it instead (see the effect below); the
 * "Speak again" button always works because it IS a gesture.
 */
export default function Emergency() {
  const navigate = useNavigate();
  const phone = useAppStore((s) => s.prefs.emergencyPhone);
  const [playKey, setPlayKey] = useState(0);
  const spokenOnce = useRef(false);
  /** True once the entry utterance actually started sounding. */
  const speechStarted = useRef(false);
  /** The armed first-interaction handler, so unmount can remove it. */
  const interactHandler = useRef<(() => void) | null>(null);

  const script = useMemo(() => {
    const base = 'I am deaf. I need help.';
    return phone.trim()
      ? `${base} Please call this number: ${phone.trim()}.`
      : `${base} Please help me contact my family.`;
  }, [phone]);

  const plan = useMemo(() => planSigns(script), [script]);

  useEffect(() => {
    if (spokenOnce.current) return;
    spokenOnce.current = true;
    void speak(script, {
      rate: 0.95,
      volume: 1,
      onStart: () => {
        speechStarted.current = true;
      },
    });
    setPlayKey((k) => k + 1);
    // If speech has not started shortly after entry, the browser
    // blocked the entry attempt (deep link, no prior gesture — the
    // utterance is dropped silently, no error fires). Arm a one-time
    // listener so the user's first interaction speaks the message.
    const armTimer = window.setTimeout(() => {
      if (speechStarted.current || interactHandler.current) return;
      const handler = () => {
        window.removeEventListener('pointerdown', handler);
        window.removeEventListener('keydown', handler);
        interactHandler.current = null;
        void speak(script, { rate: 0.95, volume: 1 });
      };
      interactHandler.current = handler;
      window.addEventListener('pointerdown', handler);
      window.addEventListener('keydown', handler);
    }, 800);
    return () => {
      window.clearTimeout(armTimer);
      if (interactHandler.current) {
        window.removeEventListener('pointerdown', interactHandler.current);
        window.removeEventListener('keydown', interactHandler.current);
        interactHandler.current = null;
      }
    };
  }, [script]);

  const speakAgain = () => {
    void speak(script, { rate: 0.95, volume: 1 });
    setPlayKey((k) => k + 1);
  };

  /** Back must never dead-end: on a deep link (or a fresh tab) there is
   *  no in-app history to go back to, so fall back to Home. React Router
   *  records the history index in history.state.idx. */
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate('/');
  };

  const callLinkCls =
    'transition-state inline-flex min-h-[44px] items-center justify-center gap-2 rounded-card border px-4 py-2 text-[15px] font-bold';

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-card border-2 border-danger bg-surface p-5">
        <p className="inline-flex items-center gap-2 font-bold text-danger">
          <PhoneCall aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          Emergency message
        </p>
        {/* break-words: at 56px a long unbroken token in the script
            (a 15-digit phone number is ~420px wide) overflowed a 360px
            screen horizontally. The size stays — wrapping is the fix. */}
        <p className="mt-3 break-words font-bold leading-tight" style={{ fontSize: 56 }}>
          {script}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="danger" onClick={speakAgain}>
            <Volume2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Speak again
          </Button>
          {/* Real call actions (tel: links) — the page used to only SAY
              "please call", with nothing tappable to place the call. */}
          <a href="tel:1122" className={`${callLinkCls} border-danger bg-danger text-on-danger`}>
            <PhoneCall aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Call 1122
          </a>
          {phone.trim() && (
            <a
              href={`tel:${phone.replace(/[\s()-]/g, '')}`}
              className={`${callLinkCls} border-line bg-surface text-ink`}
            >
              <PhoneCall aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              Call {phone.trim()}
            </a>
          )}
          <Button variant="secondary" onClick={goBack}>
            Back
          </Button>
        </div>
      </section>
      <section aria-label="The same message in sign language">
        <h2 className="mb-2 inline-flex items-center gap-2 text-xl font-bold">
          <Play aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          In sign language
        </h2>
        <AvatarStage plan={plan} playKey={playKey} />
      </section>
      {!phone.trim() && (
        <p className="text-muted">
          Tip: add an emergency phone number in Settings and it will be spoken
          as part of this message.
        </p>
      )}
    </div>
  );
}

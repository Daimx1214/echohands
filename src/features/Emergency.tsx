import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, Play, Volume2 } from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';
import { planSigns } from '../lib/avatar/animator';
import { speak } from '../lib/speech/tts';
import { useAppStore } from '../app/store';

/**
 * Spec 5.3 Emergency: full-screen, biggest text, speaks automatically on
 * entry (navigation was a user tap, so autoplay rules allow it), avatar
 * signs the script, works fully offline.
 */
export default function Emergency() {
  const navigate = useNavigate();
  const phone = useAppStore((s) => s.prefs.emergencyPhone);
  const [playKey, setPlayKey] = useState(0);
  const spokenOnce = useRef(false);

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
    void speak(script, { rate: 0.95, volume: 1 });
    setPlayKey((k) => k + 1);
  }, [script]);

  const speakAgain = () => {
    void speak(script, { rate: 0.95, volume: 1 });
    setPlayKey((k) => k + 1);
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-card border-2 border-danger bg-surface p-5">
        <p className="inline-flex items-center gap-2 font-bold text-danger">
          <PhoneCall aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          Emergency message
        </p>
        <p className="mt-3 font-bold leading-tight" style={{ fontSize: 56 }}>
          {script}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="danger" onClick={speakAgain}>
            <Volume2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Speak again
          </Button>
          <Button variant="secondary" onClick={() => navigate(-1)}>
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

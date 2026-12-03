import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  sampleLoopFrame,
  samplePlan,
  type PlanItem,
  type PlanSample,
} from '../lib/avatar/animator';
import { WORD_POSES } from '../lib/avatar/poses';
import { poseToLandmarks } from '../lib/vision/handModel';
import { HAND_CONNECTIONS, type Landmark } from '../lib/vision/types';
import { useAppStore } from '../app/store';
import { Button } from './Button';

interface AvatarStageProps {
  /** Plan to play when playKey changes. */
  plan: PlanItem[] | null;
  playKey: number;
  /** When set (and no plan is playing), loop this single sign as a preview. */
  loopSignId?: string | null;
  onDone?: () => void;
  showControls?: boolean;
}

const SPEEDS = [0.75, 1, 1.25] as const;

function toSvg(lm: Landmark[]): Array<{ x: number; y: number }> {
  return lm.map((p) => ({ x: 140 + p.x * 36, y: 152 - p.y * 36 }));
}

/**
 * Spec 4.7: SVG avatar, speed control (0.75x / 1x / 1.25x), caption of the
 * current word, replay. The hand is drawn from the same landmark poses the
 * recogniser uses, so what the avatar shows is what the app listens for.
 */
export function AvatarStage({
  plan,
  playKey,
  loopSignId = null,
  onDone,
  showControls = true,
}: AvatarStageProps) {
  // The Settings avatar-speed preference is the DEFAULT playback speed
  // everywhere the avatar plays, and the on-stage buttons WRITE THROUGH
  // to it — a speed picked on stage used to be local-only, silently
  // resetting to the Settings value on the next page load.
  const prefSpeed = useAppStore((s) => s.prefs.avatarSpeed);
  const setPrefs = useAppStore((s) => s.setPrefs);
  const [sample, setSample] = useState<PlanSample>({ lm: null, caption: '', done: false });
  const [speed, setSpeed] = useState<number>(prefSpeed);
  const [paused, setPaused] = useState(false);
  const [localKey, setLocalKey] = useState(0);
  const pausedAt = useRef<number | null>(null);
  const elapsedBeforePause = useRef(0);
  const doneFired = useRef(false);
  /** Speed as a ref so playback loops read the CURRENT speed without
   *  the effect re-running — a speed change must never restart a plan. */
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    setSpeed(prefSpeed);
  }, [prefSpeed]);

  // Plan playback.
  useEffect(() => {
    if (!plan || plan.length === 0) return;
    doneFired.current = false;
    elapsedBeforePause.current = 0;
    pausedAt.current = null;
    setPaused(false);
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      if (pausedAt.current !== null) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const elapsed = performance.now() - start - elapsedBeforePause.current;
      const s = samplePlan(plan, elapsed, speedRef.current);
      setSample(s);
      if (s.done) {
        // Plan finished: fire onDone once and STOP rendering — the old
        // loop kept scheduling rAF (and re-sampling) forever.
        if (!doneFired.current) {
          doneFired.current = true;
          onDone?.();
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, playKey, localKey]);

  // Looping single-sign preview (Learn target, Dictionary playback).
  // Pause and Replay work here too: elapsed time accumulates only while
  // not paused, and localKey (the Replay button) restarts the loop.
  useEffect(() => {
    if (plan || !loopSignId) return;
    const single: PlanItem[] = [
      { type: 'sign', id: loopSignId, ms: 1000 },
    ];
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      if (pausedAt.current === null) elapsed += now - last;
      last = now;
      // sampleLoopFrame holds the sign's final pose through the
      // inter-loop gap; sampling the raw plan there returned done/null
      // and the stage flashed its idle HELLO pose between repetitions.
      setSample(sampleLoopFrame(single, elapsed, speedRef.current));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [plan, loopSignId, localKey]);

  const togglePause = () => {
    if (paused) {
      if (pausedAt.current !== null) {
        elapsedBeforePause.current += performance.now() - pausedAt.current;
        pausedAt.current = null;
      }
      setPaused(false);
    } else {
      pausedAt.current = performance.now();
      setPaused(true);
    }
  };

  // Controls must not pretend to work when there is nothing to act
  // on: with no plan and no loop preview, Pause/Replay are disabled;
  // once a plan has finished, Pause is pointless but Replay is not.
  const hasPlan = (plan !== null && plan.length > 0) || loopSignId !== null;
  const planFinished = plan !== null && plan.length > 0 && sample.done;
  const canPause = hasPlan && !planFinished;
  const canReplay = hasPlan;

  const idlePose = WORD_POSES['hello'];
  const lm: Landmark[] | null =
    sample.lm ?? (idlePose ? poseToLandmarks(idlePose) : null);
  const pts = lm ? toSvg(lm) : [];
  const wrist = pts[0];

  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <svg
        viewBox="0 0 220 190"
        role="img"
        aria-label={sample.caption ? `Avatar signing: ${sample.caption}` : 'Signing avatar'}
        className="mx-auto w-full max-w-[320px]"
      >
        {/* Upper body */}
        <circle cx="62" cy="42" r="17" fill="none" stroke="var(--ink)" strokeWidth="2.5" />
        <path
          d="M30 168 L38 96 Q62 78 86 96 L94 168"
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2.5"
        />
        {wrist && (
          <line x1="88" y1="92" x2={wrist.x} y2={wrist.y} stroke="var(--ink)" strokeWidth="2.5" />
        )}
        {/* Hand skeleton from landmarks */}
        {lm &&
          HAND_CONNECTIONS.map(([a, b]) => {
            const pa = pts[a]!;
            const pb = pts[b]!;
            return (
              <line
                key={`${a}-${b}`}
                x1={pa.x}
                y1={pa.y}
                x2={pb.x}
                y2={pb.y}
                stroke="var(--primary)"
                strokeWidth="3"
                strokeLinecap="round"
              />
            );
          })}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="3" fill="var(--surface)" stroke="var(--primary)" strokeWidth="1.5" />
        ))}
      </svg>
      <p aria-live="polite" className="mt-1 min-h-[1.55em] text-center text-lg font-bold capitalize">
        {sample.caption || 'Avatar ready'}
      </p>
      {showControls && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <Button variant="secondary" onClick={togglePause} disabled={!canPause} aria-label={paused ? 'Play' : 'Pause'}>
            {paused ? <Play aria-hidden className="h-5 w-5" strokeWidth={1.75} /> : <Pause aria-hidden className="h-5 w-5" strokeWidth={1.75} />}
            {paused ? 'Play' : 'Pause'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setLocalKey((k) => k + 1)}
            disabled={!canReplay}
            aria-label="Replay"
          >
            <RotateCcw aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Replay
          </Button>
          <div className="inline-flex overflow-hidden rounded-card border border-line" role="group" aria-label="Avatar speed">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setSpeed(s);
                  setPrefs({ avatarSpeed: s });
                }}
                aria-pressed={speed === s}
                className={`min-h-[48px] min-w-[44px] px-3 font-bold ${speed === s ? 'bg-primary text-on-primary' : 'bg-surface text-ink'}`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

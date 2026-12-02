import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Camera, CameraOff } from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';
import { CameraStage } from '../components/CameraStage';
import { StatusBanner } from '../components/StatusBanner';
import { useHandTracking } from '../hooks/useHandTracking';
import { useAppStore } from '../app/store';
import signsData from '../data/signs.json';
import { buildMotionGallery, wordGlossLocation } from '../data/gallery';
import { DtwClassifier } from '../lib/classify/motion-dtw';
import { HoldGate, type HoldSnapshot } from '../lib/classify/hold';
import { scoreMotion, scoreSign, type SignScore } from '../lib/classify/scoring';
import { type PlanItem } from '../lib/avatar/animator';
import { LETTER_POSES, WORD_POSES } from '../lib/avatar/poses';
import { poseToLandmarks } from '../lib/vision/handModel';
import { motionVector, normalize, palmScale } from '../lib/vision/normalize';
import { handLocation, withLocation } from '../lib/vision/location';
import type { HandFrame } from '../lib/vision/types';
import { loadProgress, masteryDots, recordPass } from './learnProgress';

interface SignEntry {
  id: string;
  gloss: string;
  category: string;
  english: string;
  kind: string;
  description: string;
}

const SIGNS = signsData as SignEntry[];

/**
 * Spec 5.3 Practice: target sign on the avatar, your camera beside it, a
 * 0-100 score and per-finger feedback. Pass = score >= 80 sustained
 * across consecutive evaluations for ~500 ms (HoldGate).
 */
export default function LearnPractice() {
  const { id = '' } = useParams();
  const prefs = useAppStore((s) => s.prefs);
  const tracking = useHandTracking();
  const [cameraOn, setCameraOn] = useState(false);
  const [score, setScore] = useState<SignScore | null>(null);
  const [hold, setHold] = useState<HoldSnapshot>({
    holding: false,
    passed: false,
    fraction: 0,
    heldMs: 0,
  });
  const [progress, setProgress] = useState(loadProgress);
  const [playKey, setPlayKey] = useState(0);
  const recorded = useRef(false);
  /** A pass needs the score to STAY >= 80 across consecutive
   *  evaluations spanning ~500 ms — a single flickered frame used to
   *  bank a mastery pass. See lib/classify/hold.ts. */
  const holdGate = useRef(new HoldGate(500, 80));
  const lastScoreAt = useRef(0);
  const motionBuffer = useRef<Array<{ t: number; lm: HandFrame['lm']; handedness: 'Left' | 'Right' }>>([]);
  const lastMotionAt = useRef(0);

  const isLetter = id.startsWith('letter-');
  const letter = isLetter ? id.slice('letter-'.length) : '';
  const sign = !isLetter ? SIGNS.find((s) => s.id === id) : undefined;
  const isMotion = sign?.kind === 'motion';

  const targetVec = useMemo(() => {
    const pose = isLetter ? LETTER_POSES[letter] : sign ? WORD_POSES[sign.id] : undefined;
    return pose ? normalize(poseToLandmarks(pose), 'Right') : null;
  }, [isLetter, letter, sign]);

  /** The word sign's measured signing location (face-relative), when
   *  real data exists for the gloss. Static word scoring compares
   *  location-aware vectors ONLY when the camera also sees the user's
   *  face; without a face both sides stay 68-dim and scoring is
   *  exactly the handshape-only behaviour. Letters and motion signs
   *  never use location. */
  const targetLoc = useMemo(
    () => (!isLetter && sign && !isMotion ? wordGlossLocation(sign.gloss) : null),
    [isLetter, sign, isMotion],
  );

  const motionClassifier = useMemo(
    () =>
      new DtwClassifier(
        buildMotionGallery().map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })),
      ),
    [],
  );

  const letterPlan: PlanItem[] | null = useMemo(
    () => (isLetter ? [{ type: 'spell', id: letter, ms: 1400 }] : null),
    [isLetter, letter],
  );

  // Per-sign state must never bleed across signs: moving from one
  // practice page to another reuses this component (same route, new
  // :id), so without a reset the previous sign's score — and its
  // recorded pass — would carry over to the new sign.
  useEffect(() => {
    recorded.current = false;
    setScore(null);
    holdGate.current.reset();
    setHold({ holding: false, passed: false, fraction: 0, heldMs: 0 });
    motionBuffer.current = [];
    lastScoreAt.current = 0;
    lastMotionAt.current = 0;
  }, [id]);

  // Letters: replay the pose on a loop so the learner can study it.
  useEffect(() => {
    if (!isLetter) return;
    const iv = window.setInterval(() => setPlayKey((k) => k + 1), 1800);
    return () => window.clearInterval(iv);
  }, [isLetter]);

  const toggleCamera = async () => {
    if (cameraOn) {
      tracking.stop();
      setCameraOn(false);
      holdGate.current.reset();
      setHold({ holding: false, passed: false, fraction: 0, heldMs: 0 });
    } else {
      setCameraOn(true);
      const live = await tracking.start();
      if (!live) setCameraOn(false);
    }
  };

  // Live scoring.
  useEffect(() => {
    if (!cameraOn) return;
    /** Every evaluation feeds the hold gate: a pass is earned by
     *  SUSTAINING >= 80, never by one lucky frame. */
    const applyScore = (s: SignScore, now: number) => {
      setScore(s);
      setHold(holdGate.current.update(s.overall, now));
    };
    return tracking.onFrame((hands) => {
      const now = performance.now();
      const hand = hands[0];
      // Landmarks present = hand detected; HandFrame.score is the
      // handedness label's confidence, not a detection score.
      if (!hand) {
        // Hand lost: any accumulating hold dies with it.
        const snap = holdGate.current.update(null, now);
        setHold((prev) =>
          prev.holding === snap.holding && prev.passed === snap.passed ? prev : snap,
        );
        return;
      }

      if (isMotion && sign) {
        motionBuffer.current = [
          ...motionBuffer.current.filter((f) => now - f.t < 2200),
          { t: now, lm: hand.lm, handedness: hand.handedness },
        ];
        if (now - lastMotionAt.current > 700 && motionBuffer.current.length >= 16) {
          lastMotionAt.current = now;
          const first = motionBuffer.current[0]!;
          const seq = motionBuffer.current.map((f) =>
            motionVector(f.lm, f.handedness, first.lm[0]!, palmScale(first.lm)),
          );
          const pred = motionClassifier.predict(seq);
          // Honest scoring: the same gate Converse applies, and the
          // score itself comes from the absolute DTW distance to this
          // sign's templates (see scoreMotion in classify/scoring.ts).
          applyScore(
            scoreMotion(pred, sign.gloss, motionClassifier.distanceTo(seq, sign.gloss)),
            now,
          );
        }
        return;
      }

      if (!targetVec) return;
      if (now - lastScoreAt.current < 120) return;
      lastScoreAt.current = now;
      const vec = normalize(hand.lm, hand.handedness);
      const faceLm = tracking.faceRef.current?.lm;
      const loc = faceLm ? handLocation(hand.lm, hand.handedness, faceLm) : null;
      if (targetLoc && loc) {
        applyScore(
          scoreSign(withLocation(targetVec, targetLoc), withLocation(vec, loc)),
          now,
        );
      } else {
        applyScore(scoreSign(targetVec, vec), now);
      }
    });
  }, [cameraOn, isMotion, sign, targetVec, motionClassifier, tracking]);

  // Record a pass once per visit when a qualifying score has been HELD
  // long enough (see HoldGate) — not on the first >= 80 frame.
  useEffect(() => {
    if (hold.passed && !recorded.current) {
      recorded.current = true;
      setProgress(recordPass(id));
    }
  }, [hold.passed, id]);

  if (!isLetter && !sign) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-black">Sign not found</h1>
        <Link to="/learn" className="font-bold text-primary underline">
          Back to all signs
        </Link>
      </div>
    );
  }

  const title = isLetter ? `Letter ${letter}` : sign!.english;
  const description = isLetter
    ? 'Hold your hand in this letter shape.'
    : sign!.description;
  const ring = 2 * Math.PI * 34;
  const overall = score?.overall ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/learn" className="inline-flex min-h-[44px] items-center gap-1 font-bold text-primary">
        <ArrowLeft aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        All signs
      </Link>
      <h1 className="text-3xl font-black capitalize">{title}</h1>
      <p className="max-w-2xl">{description}</p>
      <p>
        Mastery: {masteryDots(id, progress)} of 3 passes{' '}
        {recorded.current && <strong className="text-success">— pass recorded, well done!</strong>}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Target sign">
          {isLetter ? (
            <AvatarStage plan={letterPlan} playKey={playKey} />
          ) : (
            <AvatarStage plan={null} playKey={0} loopSignId={sign!.id} />
          )}
          <p className="mt-2 text-muted">
            {isMotion
              ? 'This is a moving sign — copy the whole movement, not just the hand shape.'
              : 'Copy this hand shape in front of your camera.'}
          </p>
        </section>

        <section className="flex flex-col gap-3" aria-label="Your practice">
          <CameraStage tracking={tracking} showSkeleton={prefs.skeletonVisible} />
          <Button onClick={toggleCamera} variant={cameraOn ? 'secondary' : 'primary'}>
            {cameraOn ? (
              <CameraOff aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            ) : (
              <Camera aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            )}
            {cameraOn ? 'Stop camera' : 'Start camera'}
          </Button>

          <div className="flex items-center gap-4 rounded-card border border-line bg-surface p-4">
            <svg viewBox="0 0 84 84" className="h-[84px] w-[84px]" role="img" aria-label={`Score ${overall} out of 100`}>
              <circle cx="42" cy="42" r="34" fill="none" stroke="var(--line)" strokeWidth="8" />
              <circle
                cx="42"
                cy="42"
                r="34"
                fill="none"
                stroke={overall >= 80 ? 'var(--success)' : 'var(--accent)'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={ring}
                strokeDashoffset={ring - (ring * overall) / 100}
                transform="rotate(-90 42 42)"
              />
              <text x="42" y="50" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--ink)">
                {overall}
              </text>
            </svg>
            <div>
              <p className="text-lg font-bold">
                {score === null
                  ? 'Show your hand to get a score'
                  : hold.passed
                    ? 'That is a pass (80 or more, held)'
                    : hold.holding
                      ? `Hold it right there… ${Math.round(hold.fraction * 100)}% of the hold for a pass`
                      : 'Keep adjusting — 80 or more, held steady for a moment, is a pass'}
              </p>
              {isMotion && (
                <p className="text-muted">
                  Moving signs are scored on the whole movement. Per-finger
                  detail is available for still signs.
                </p>
              )}
            </div>
          </div>

          {score && score.fingers.length > 0 && (
            <div className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
              <h2 className="font-bold">Finger by finger</h2>
              {score.fingers.map((fg) => (
                <div key={fg.finger}>
                  <div className="flex items-center gap-3">
                    <span className="w-16 font-bold">{fg.finger}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-line">
                      <div
                        className={`h-full ${fg.score >= 90 ? 'bg-success' : 'bg-accent'}`}
                        style={{ width: `${fg.score}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-bold">{fg.score}</span>
                  </div>
                  {fg.hint && <p className="ml-[4.75rem] text-sm text-muted">{fg.hint}</p>}
                </div>
              ))}
            </div>
          )}
          {tracking.status === 'denied' && (
            <StatusBanner
              tone="error"
              message="The camera is blocked, so practice scoring cannot run. You can still watch the target sign."
            />
          )}
          {tracking.status === 'error' && (
            <StatusBanner
              tone="error"
              message="The camera could not be started, so practice scoring cannot run. Another app may be using it. Close other camera apps and try again."
              actionLabel="Try again"
              onAction={() => void toggleCamera()}
            />
          )}
          {tracking.status === 'camera-only' && (
            <StatusBanner
              tone="warn"
              message="Your camera is on, but hand tracking could not start, so practice scoring cannot run yet. You can still watch the target sign."
              actionLabel="Try again"
              onAction={() => void tracking.retryTracking()}
            />
          )}
        </section>
      </div>
    </div>
  );
}

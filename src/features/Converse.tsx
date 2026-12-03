import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Camera,
  CameraOff,
  Keyboard,
  LifeBuoy,
  Mic,
  MicOff,
  ScanFace,
} from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';
import { CameraStage } from '../components/CameraStage';
import { FirstRunGuide } from '../components/FirstRunGuide';
import { CaptionBar } from '../components/CaptionBar';
import { ChatThread, type ChatMessage } from '../components/ChatThread';
import { PredictionBar } from '../components/PredictionBar';
import { StatusBanner } from '../components/StatusBanner';
import { TokenStrip } from '../components/TokenStrip';
import { cameraStartHint, useHandTracking } from '../hooks/useHandTracking';
import { useAppStore } from '../app/store';
import { buildMotionGallery, buildStaticGallery } from '../data/gallery';
import { gate } from '../lib/classify/gate';
import { DtwClassifier } from '../lib/classify/motion-dtw';
import { TokenSmoother } from '../lib/classify/smoothing';
import { KnnClassifier, outranks } from '../lib/classify/static-knn';
import { UserSignGallery } from '../lib/classify/fewshot';
import { QuestionDetector } from '../lib/face/grammar';
import { guideSeen, markGuideSeen, shouldShowGuide } from '../lib/guide';
import { planSigns, type PlanItem } from '../lib/avatar/animator';
import { fetchSentence, fetchSuggestions } from '../lib/language/llm-client';
import { speak } from '../lib/speech/tts';
import { startListening, sttSupported } from '../lib/speech/stt';
import { motionVector, normalize, palmScale } from '../lib/vision/normalize';
import { handLocation, withLocation } from '../lib/vision/location';
import type { FaceFrame, HandFrame, Landmark } from '../lib/vision/types';

type Mode = 'sign' | 'speak' | 'type';
type SignSubMode = 'signs' | 'spell';

let msgId = 0;

/** Conversation history survives navigation (and reloads) via
 *  localStorage — it used to live only in component state, so leaving
 *  the page erased the whole conversation. Capped at the most recent
 *  50 messages; text only, stored on this device like everything else. */
const MESSAGES_KEY = 'echohands:converse-messages';
const MAX_STORED_MESSAGES = 50;

function loadStoredMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.text === 'string' && typeof m.id === 'number')
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

export default function Converse() {
  const prefs = useAppStore((s) => s.prefs);
  const setPrefs = useAppStore((s) => s.setPrefs);
  const tracking = useHandTracking();

  const [mode, setMode] = useState<Mode>('sign');
  const [subMode, setSubMode] = useState<SignSubMode>('signs');
  const [cameraOn, setCameraOn] = useState(false);
  /** The "face tracking not available" note used to render the moment
   *  the camera started, and on a slow device the face model can take
   *  well over ten seconds — the note read as a failure for the whole
   *  wait. It now appears only if the model is STILL unavailable 12 s
   *  after the camera started, and disappears when the model arrives. */
  const [faceSlow, setFaceSlow] = useState(false);
  const [tokens, setTokens] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const stored = loadStoredMessages();
    // New messages must not reuse ids of restored ones (React keys).
    msgId = stored.reduce((max, m) => Math.max(max, m.id), 0);
    return stored;
  });
  const [caption, setCaption] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [speakAloud, setSpeakAloud] = useState(true);
  const [avatarPlan, setAvatarPlan] = useState<PlanItem[] | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const [questionLive, setQuestionLive] = useState(false);
  const [spellDisplay, setSpellDisplay] = useState('');
  const [calStatus, setCalStatus] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [listenNote, setListenNote] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  // First-run guide: shows until dismissed on this device; Home's
  // "Try your first sign" deep link (?guide=1) forces it open again.
  const [searchParams] = useSearchParams();
  const [guideOpen, setGuideOpen] = useState(() =>
    shouldShowGuide(guideSeen(), searchParams.get('guide') === '1'),
  );
  const dismissGuide = useCallback(() => {
    markGuideSeen();
    setGuideOpen(false);
  }, []);

  const undoStack = useRef<string[][]>([]);
  /** Mirror of `tokens` for code that runs outside React renders (the
   *  per-frame recognition effect). The undo history is built from this
   *  ref: building it from the `tokens` state captured by a stale
   *  closure made Undo restore the WRONG token list after signing. */
  const tokensRef = useRef<string[]>([]);
  const [undoDepth, setUndoDepth] = useState(0);
  const detector = useRef(new QuestionDetector());
  /** Most recent face landmarks (model space), for the face-relative
   *  hand-location feature. Face frames arrive every 2nd frame and
   *  may lack landmarks; the last good set is reused between them.
   *  Null = no face seen yet -> word classification runs
   *  location-free, exactly as before the feature existed. */
  const lastFaceLm = useRef<Landmark[] | null>(null);
  const letterSmoother = useRef(new TokenSmoother());
  const wordSmoother = useRef(new TokenSmoother());
  const spellBuffer = useRef('');
  const motionBuffer = useRef<Array<{ t: number; lm: HandFrame['lm']; handedness: 'Left' | 'Right' }>>([]);
  const lastMotionCheck = useRef(0);
  const lastMotionLabel = useRef<string | null>(null);
  const listenHandle = useRef<{ stop(): void } | null>(null);
  /** True when WE asked recognition to stop (toggle off / unmount), so
   *  the onend/onerror that Chrome fires in response can be ignored
   *  instead of being mistaken for a spontaneous failure. */
  const listenStopRequested = useRef(false);
  const customGallery = useRef<UserSignGallery | null>(null);
  const [customVersion, setCustomVersion] = useState(0);

  // ---- Classifiers (built once from the starter gallery) ----
  const { letterClassifier, wordClassifier, motionClassifier } = useMemo(() => {
    const staticSamples = buildStaticGallery();
    const letters = staticSamples.filter((s) => s.kind === 'letter');
    const words = staticSamples.filter((s) => s.kind === 'word');
    const motion = buildMotionGallery();
    return {
      letterClassifier: new KnnClassifier(
        letters.map((s) => ({ label: s.label, vector: s.vector, kind: 'letter' as const })),
      ),
      wordClassifier: new KnnClassifier(
        // Word vectors carry the face-relative location block (each
        // gallery sample's measured signing location); queries append
        // the live measurement the same way — see lib/vision/location.
        words.map((s) => ({
          label: s.label,
          vector: withLocation(s.vector, s.loc ?? null),
          kind: 'word' as const,
        })),
      ),
      motionClassifier: new DtwClassifier(
        motion.map((s) => ({ label: s.label, kind: s.kind, seq: s.seq })),
      ),
    };
  }, []);

  useEffect(() => {
    const g = new UserSignGallery();
    customGallery.current = g;
    void g.init().then(() => setCustomVersion((v) => v + 1));
  }, []);

  useEffect(() => {
    if (!cameraOn || tracking.faceAvailable) {
      setFaceSlow(false);
      return;
    }
    const id = window.setTimeout(() => setFaceSlow(true), 12000);
    return () => window.clearTimeout(id);
  }, [cameraOn, tracking.faceAvailable]);
  const customClassifier = useMemo(
    () => customGallery.current?.classifier() ?? new KnnClassifier([]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customVersion],
  );

  // Persist the conversation whenever it changes (item: history used to
  // be lost on navigation).
  useEffect(() => {
    try {
      localStorage.setItem(
        MESSAGES_KEY,
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
      );
    } catch {
      // Blocked storage: the conversation simply will not persist.
    }
  }, [messages]);

  // ---- Token helpers ----
  /** Every token mutation goes through here so state and ref never drift. */
  const commitTokens = useCallback((next: string[]) => {
    tokensRef.current = next;
    setTokens(next);
  }, []);

  /** Snapshot the CURRENT token list (from the ref — always exact, even
   *  when called from a frame-effect closure created renders ago). */
  const pushUndo = useCallback(() => {
    undoStack.current = [...undoStack.current.slice(-49), tokensRef.current];
    setUndoDepth(undoStack.current.length);
  }, []);

  const addToken = useCallback(
    (label: string) => {
      pushUndo();
      commitTokens([...tokensRef.current, label]);
    },
    [pushUndo, commitTokens],
  );

  const flushSpellWord = useCallback(() => {
    const word = spellBuffer.current;
    if (word.length > 0) {
      spellBuffer.current = '';
      setSpellDisplay('');
      // Fingerspelled words enter the token stream in written case —
      // the sentence builder's token contract (see sentence-rules.ts):
      // ALL-CAPS = gloss token, written case = literal spelled word.
      addToken(word.charAt(0) + word.slice(1).toLowerCase());
    }
  }, [addToken]);

  // ---- Frame processing: vision -> classify -> gate -> smooth -> token ----
  useEffect(() => {
    if (!cameraOn) return;
    const process = (hands: HandFrame[], face: FaceFrame | null) => {
      const now = performance.now();
      if (face) {
        const active = detector.current.update(face, now);
        setQuestionLive(active || detector.current.wasQuestion(now));
        if (face.lm) lastFaceLm.current = face.lm;
      }
      const hand = hands[0];
      const smoother = subMode === 'spell' ? letterSmoother.current : wordSmoother.current;

      // Presence of landmarks IS detection. HandFrame.score is the
      // handedness label's confidence, not a detection score — gating on
      // it dropped visible, classifiable hands.
      if (!hand) {
        const ev = smoother.push(null, now);
        if (ev.wordBoundary && subMode === 'spell') flushSpellWord();
        if (now - (motionBuffer.current[motionBuffer.current.length - 1]?.t ?? 0) > 300) {
          motionBuffer.current = [];
          lastMotionLabel.current = null;
        }
        return;
      }

      // Motion buffer (raw landmarks; converted on check).
      motionBuffer.current = [
        ...motionBuffer.current.filter((f) => now - f.t < 2200),
        { t: now, lm: hand.lm, handedness: hand.handedness },
      ];

      // Static recognition.
      const vec = normalize(hand.lm, hand.handedness);
      let raw =
        subMode === 'spell'
          ? letterClassifier.predict(vec)
          : wordClassifier.predict(
              withLocation(vec, handLocation(hand.lm, hand.handedness, lastFaceLm.current)),
            );
      if (subMode === 'signs') {
        const custom = customClassifier.predict(vec);
        // Cross-gallery comparison must use outranks() (best-match
        // similarity), NOT raw confidence: vote share saturates at
        // 1.00 for a 3-sample custom gallery, so a taught sign used to
        // override a built-in the hand was measurably closer to. The
        // gate below still applies to whichever prediction wins.
        if (custom && (!raw || outranks(custom, raw))) raw = custom;
      }
      const gated = gate(raw);
      const ev = smoother.push(gated?.label ?? null, now);
      if (ev.committed) {
        if (subMode === 'spell') {
          spellBuffer.current += ev.committed;
          setSpellDisplay(spellBuffer.current);
        } else {
          addToken(ev.committed);
        }
      }
      if (ev.wordBoundary && subMode === 'spell') flushSpellWord();

      // Motion recognition, checked twice a second.
      if (now - lastMotionCheck.current > 500 && motionBuffer.current.length >= 16) {
        lastMotionCheck.current = now;
        const first = motionBuffer.current[0]!;
        const origin = first.lm[0]!;
        const scale = palmScale(first.lm);
        const seq = motionBuffer.current.map((f) => motionVector(f.lm, f.handedness, origin, scale));
        const pred = gate(motionClassifier.predict(seq));
        const allowed =
          pred &&
          (subMode === 'spell'
            ? pred.label === 'J' || pred.label === 'Z'
            : pred.kind === 'word' || pred.kind === 'custom');
        if (allowed && pred) {
          if (lastMotionLabel.current === pred.label) {
            if (subMode === 'spell') {
              spellBuffer.current += pred.label;
              setSpellDisplay(spellBuffer.current);
            } else addToken(pred.label);
            motionBuffer.current = [];
            lastMotionLabel.current = null;
            wordSmoother.current.reset();
          } else {
            lastMotionLabel.current = pred.label;
          }
        } else {
          lastMotionLabel.current = null;
        }
      }
    };
    return tracking.onFrame(process);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn, subMode, letterClassifier, wordClassifier, motionClassifier, customClassifier]);

  /** Leaving Sign mode stops the camera: the camera column is only
   *  shown in Sign mode, and a live camera behind the Speak/Type panels
   *  would be invisible to the user while still watching them.
   *
   *  Any pending fingerspelled word is FLUSHED into the token list
   *  first: it used to survive mode switches invisibly in the buffer
   *  and sneak into the next Send. Flushed, it sits in the strip where
   *  the user can see (and remove) it — no invisible word is ever sent. */
  const switchMode = (m: Mode) => {
    flushSpellWord();
    if (m !== 'sign' && cameraOn) {
      tracking.stop();
      setCameraOn(false);
    }
    setMode(m);
  };

  /** Same flush rule for the Word signs <-> Fingerspell sub-mode switch. */
  const switchSubMode = (m: SignSubMode) => {
    flushSpellWord();
    setSubMode(m);
  };

  // ---- Camera controls ----
  // The button label must reflect reality: cameraOn only stays true when
  // a live stream actually exists. If start fails, revert immediately so
  // the button never says "Stop camera" over a dead stage.
  const toggleCamera = async () => {
    if (cameraOn) {
      tracking.stop();
      setCameraOn(false);
    } else {
      setCameraOn(true);
      const live = await tracking.start();
      if (!live) setCameraOn(false);
    }
  };

  // ---- Sending ----
  const addMessage = useCallback((from: 'sign' | 'speech', text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: ++msgId,
        from,
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, []);

  const historyForApi = useCallback(
    () =>
      messages.slice(-6).map((m) => ({
        from: m.from,
        text: m.text,
      })),
    [messages],
  );

  /** Synchronous send guard: the `sending` STATE alone cannot stop a
   *  double submit — two taps inside one render both read the stale
   *  state and pass. The ref flips immediately, before any re-render. */
  const sendingRef = useRef(false);

  const onSend = async () => {
    if (sendingRef.current) return;
    // Include a spelled word that has not hit a word boundary yet
    // (in written case, per the token contract in sentence-rules.ts).
    const pending = spellBuffer.current;
    const toSend = pending
      ? [...tokensRef.current, pending.charAt(0) + pending.slice(1).toLowerCase()]
      : tokensRef.current;
    if (toSend.length === 0) return;
    sendingRef.current = true;
    spellBuffer.current = '';
    setSpellDisplay('');
    setSending(true);
    try {
      const question = detector.current.wasQuestion(performance.now());
      const result = await fetchSentence(toSend, {
        question,
        smartSentences: prefs.smartSentences,
        context: { role: prefs.contextRole, history: historyForApi() },
      });
      addMessage('sign', result.sentence);
      setCaption(result.sentence);
      if (speakAloud) void speak(result.sentence, { question });
      commitTokens([]);
      undoStack.current = [];
      setUndoDepth(0);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const onPickSuggestion = (text: string) => {
    addMessage('sign', text);
    setCaption(text);
    if (speakAloud) void speak(text);
  };

  // Suggestions follow the tokens (phrasebook fallback works offline).
  // Latest-request-wins: each run takes a sequence number and only the
  // newest run may write state — a slow earlier response used to land
  // after a newer one and overwrite fresh suggestions with stale ones.
  const suggestSeq = useRef(0);
  useEffect(() => {
    const seq = ++suggestSeq.current;
    const id = window.setTimeout(() => {
      void fetchSuggestions(
        tokens,
        { role: prefs.contextRole, history: historyForApi() },
        prefs.smartSentences,
      ).then((list) => {
        if (suggestSeq.current === seq) setSuggestions(list);
      });
    }, 300);
    return () => window.clearTimeout(id);
  }, [tokens, prefs.contextRole, prefs.smartSentences, historyForApi]);

  // ---- Speech / typing (hearing side) ----
  const deliverSpeech = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      addMessage('speech', clean);
      // The sentence area must show what was said/typed — it used to
      // keep reading "Your sentence will appear here" for everything
      // delivered from Speak/Type mode (only signed sends set it).
      setCaption(clean);
      setAvatarPlan(planSigns(clean));
      setPlayKey((k) => k + 1);
    },
    [addMessage],
  );

  const toggleMic = () => {
    if (listening) {
      listenStopRequested.current = true;
      listenHandle.current?.stop();
      listenHandle.current = null;
      setListening(false);
      return;
    }
    setListenNote(null);
    listenStopRequested.current = false;
    const handle = startListening(
      { lang: 'en-US' },
      (text, final) => {
        if (final) {
          setInterim('');
          setListening(false);
          listenHandle.current = null;
          deliverSpeech(text);
        } else {
          setInterim(text);
        }
      },
      {
        // Recognition ended on its own (silence, or right after an
        // error): the button must stop claiming we are listening.
        onEnd: () => {
          if (listenStopRequested.current) return;
          listenHandle.current = null;
          setListening(false);
        },
        onError: (error) => {
          if (listenStopRequested.current) return;
          listenHandle.current = null;
          setListening(false);
          setInterim('');
          if (error !== 'aborted') {
            setListenNote(
              error === 'not-allowed'
                ? 'Microphone is blocked. Check the browser’s microphone permission, or type instead.'
                : 'Didn’t catch that — try again.',
            );
          }
        },
      },
    );
    if (handle) {
      listenHandle.current = handle;
      setListening(true);
    }
  };

  // Leaving the page must never leave the microphone live.
  useEffect(
    () => () => {
      listenStopRequested.current = true;
      listenHandle.current?.stop();
      listenHandle.current = null;
    },
    [],
  );

  /** Calibration timers live in refs so they can be cancelled: they
   *  used to survive unmount (and stack up on re-clicks), still
   *  sampling and calling setState on a page the user had left. */
  const calInterval = useRef<number | null>(null);
  const calTimeout = useRef<number | null>(null);

  const clearCalTimers = useCallback(() => {
    if (calInterval.current !== null) window.clearInterval(calInterval.current);
    if (calTimeout.current !== null) window.clearTimeout(calTimeout.current);
    calInterval.current = null;
    calTimeout.current = null;
  }, []);

  useEffect(() => clearCalTimers, [clearCalTimers]);

  const calibrateFace = () => {
    clearCalTimers();
    setCalStatus('Look at the camera with a relaxed face…');
    const samples: number[] = [];
    calInterval.current = window.setInterval(() => {
      const f = tracking.faceRef.current;
      if (f) samples.push(f.brow);
    }, 100);
    calTimeout.current = window.setTimeout(() => {
      clearCalTimers();
      if (samples.length >= 5) {
        detector.current.calibrate(samples);
        setCalStatus('Face calibrated. Raise your eyebrows while signing to ask a question.');
      } else {
        setCalStatus('No face was seen. Try again facing the camera in better light.');
      }
    }, 2000);
  };

  const onReplayAvatar = (text: string) => {
    setAvatarPlan(planSigns(text));
    setPlayKey((k) => k + 1);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-black">Conversation</h1>
        {!guideOpen && (
          <Button variant="secondary" onClick={() => setGuideOpen(true)}>
            <LifeBuoy aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Guide
          </Button>
        )}
      </div>

      {guideOpen && <FirstRunGuide onDismiss={dismissGuide} />}

      {tracking.status === 'denied' && (
        <StatusBanner
          tone="error"
          message={`The camera is blocked. Check the browser's camera permission, or use typing instead.${tracking.errorDetail ? ` (${tracking.errorDetail})` : ''}`}
          actionLabel="Use typing instead"
          onAction={() => switchMode('type')}
        />
      )}
      {tracking.status === 'unsupported' && (
        <StatusBanner
          tone="error"
          message="This browser cannot use a camera here. Open this page in Chrome to use the camera, or use typing instead."
          actionLabel="Use typing instead"
          onAction={() => switchMode('type')}
        />
      )}
      {tracking.status === 'error' && (
        <StatusBanner
          tone="error"
          message={`The camera could not be started. ${cameraStartHint(tracking.errorName)} You can use typing instead.${tracking.errorDetail ? ` (${tracking.errorDetail})` : ''}`}
          actionLabel="Try again"
          onAction={() => void toggleCamera()}
        />
      )}
      {tracking.status === 'camera-only' && (
        <StatusBanner
          tone="warn"
          message={`Your camera is on, but hand tracking could not start, so signs will not be recognised yet. Try loading tracking again, or use typing instead.${tracking.trackerError ? ` (${tracking.trackerError})` : ''}`}
          actionLabel="Try again"
          onAction={() => void tracking.retryTracking()}
        />
      )}
      {(tracking.qualityIssue === 'low-light' || tracking.qualityIssue === 'too-dark') &&
        cameraOn && (
          <StatusBanner
            tone="warn"
            message="It looks dark. Find more light so the camera can see your hand clearly."
          />
        )}

      {/* Mode switch — spec 5.3: Sign | Speak | Type */}
      <div className="inline-flex w-fit overflow-hidden rounded-card border border-line" role="tablist" aria-label="Conversation mode">
        {(
          [
            ['sign', 'Sign'],
            ['speak', 'Speak'],
            ['type', 'Type'],
          ] as Array<[Mode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => switchMode(m)}
            className={`min-h-[44px] px-5 font-bold ${mode === m ? 'bg-primary text-on-primary' : 'bg-surface text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="flex flex-col gap-3 lg:col-span-5" aria-label="Sign input">
          {/* The camera column belongs to Sign mode only — in Speak/Type
              modes it was dead weight occupying half the screen. */}
          {mode === 'sign' && (
            <>
              <CameraStage tracking={tracking} showSkeleton={prefs.skeletonVisible} />
              <div className="flex flex-wrap gap-2">
                <Button onClick={toggleCamera} variant={cameraOn ? 'secondary' : 'primary'}>
                  {cameraOn ? (
                    <CameraOff aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                  ) : (
                    <Camera aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                  )}
                  {cameraOn ? 'Stop camera' : 'Start camera'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setPrefs({ skeletonVisible: !prefs.skeletonVisible })}
                  aria-pressed={prefs.skeletonVisible}
                >
                  Skeleton {prefs.skeletonVisible ? 'on' : 'off'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={calibrateFace}
                  disabled={!cameraOn || !tracking.faceAvailable}
                >
                  <ScanFace aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                  Calibrate question face
                </Button>
              </div>
              {cameraOn && !tracking.faceAvailable && faceSlow && (
                <p className="text-muted">
                  Face tracking is not available right now — the face model
                  is still loading, or it could not load on this device — so
                  question-face calibration is off. Signing works as usual;
                  brow-raise questions just will not be detected.
                </p>
              )}
              {calStatus && <p className="text-muted">{calStatus}</p>}
              {questionLive && (
                <p className="font-bold text-accent">
                  Question face seen — the sentence will end with ?
                </p>
              )}
              {cameraOn && tracking.status === 'ready' && !tracking.handPresent && (
                <p className="text-muted">
                  Show your hand to begin. Try spelling H-E-L-L-O in Fingerspell
                  mode.
                </p>
              )}
            </>
          )}

          {mode === 'sign' && (
            <>
              <div className="inline-flex w-fit overflow-hidden rounded-card border border-line" role="group" aria-label="Recognition mode">
                {(
                  [
                    ['signs', 'Word signs'],
                    ['spell', 'Fingerspell'],
                  ] as Array<[SignSubMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    onClick={() => switchSubMode(m)}
                    aria-pressed={subMode === m}
                    className={`min-h-[44px] px-4 font-bold ${subMode === m ? 'bg-primary text-on-primary' : 'bg-surface text-ink'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {subMode === 'spell' && spellDisplay !== '' && (
                <p className="font-bold">Spelling: {spellDisplay}</p>
              )}
              <TokenStrip
                tokens={tokens}
                sending={sending}
                canUndo={undoDepth > 0}
                hasPendingWord={spellDisplay !== ''}
                onRemove={(i) => {
                  pushUndo();
                  commitTokens(tokensRef.current.filter((_, idx) => idx !== i));
                }}
                onSend={onSend}
                onClear={() => {
                  // Snapshot BEFORE clearing (from the ref, so it is the
                  // exact list) — Undo must be able to bring it all back.
                  pushUndo();
                  commitTokens([]);
                  spellBuffer.current = '';
                  setSpellDisplay('');
                }}
                onUndo={() => {
                  const prev = undoStack.current[undoStack.current.length - 1];
                  if (prev) {
                    undoStack.current = undoStack.current.slice(0, -1);
                    setUndoDepth(undoStack.current.length);
                    commitTokens(prev);
                  }
                }}
              />
            </>
          )}

          {mode === 'speak' && (
            <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
              {!sttSupported() ? (
                <StatusBanner
                  tone="warn"
                  message="Speech input is not supported in this browser (it needs Chrome, and an internet connection). Typing works everywhere."
                  actionLabel="Type instead"
                  onAction={() => switchMode('type')}
                />
              ) : (
                <>
                  <Button onClick={toggleMic} variant={listening ? 'danger' : 'primary'}>
                    {listening ? (
                      <MicOff aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                    ) : (
                      <Mic aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                    )}
                    {listening ? 'Stop listening' : 'Tap and speak'}
                  </Button>
                  {interim && <p className="text-lg text-muted">{interim}</p>}
                  {listenNote && !listening && (
                    <p className="font-bold text-accent" role="status">
                      {listenNote}
                    </p>
                  )}
                  <p className="text-muted">
                    Say something, and the avatar will sign it back.
                  </p>
                </>
              )}
            </div>
          )}

          {mode === 'type' && (
            <form
              className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
              onSubmit={(e) => {
                e.preventDefault();
                deliverSpeech(typed);
                setTyped('');
              }}
            >
              <label className="font-bold" htmlFor="typed-input">
                Type a message
              </label>
              <input
                id="typed-input"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="The doctor will see you in ten minutes"
                className="min-h-[48px] rounded-card border border-line bg-bg px-3 text-base"
              />
              <Button type="submit" disabled={!typed.trim()}>
                <Keyboard aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                Show in signs
              </Button>
            </form>
          )}

          <label className="flex min-h-[48px] items-center gap-3 font-bold">
            <input
              type="checkbox"
              checked={speakAloud}
              onChange={(e) => setSpeakAloud(e.target.checked)}
              className="h-7 w-7 shrink-0"
            />
            Speak sentences aloud
          </label>
          <CaptionBar text={caption} size={prefs.captionSize} />
        </section>

        <section className="flex flex-col gap-4 lg:col-span-7" aria-label="Conversation and avatar">
          <PredictionBar suggestions={suggestions} onPick={onPickSuggestion} />
          {/* On a phone the avatar comes FIRST: a typed/spoken reply
              plays on it, and below a long (persisted) chat history the
              playback would happen off-screen, unseen. On xl screens the
              original side-by-side order (chat left, avatar right) is
              restored by the order classes. */}
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="order-2 xl:order-1">
              <ChatThread messages={messages} onReplayAvatar={onReplayAvatar} />
            </div>
            <div className="order-1 xl:order-2">
              <AvatarStage plan={avatarPlan} playKey={playKey} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

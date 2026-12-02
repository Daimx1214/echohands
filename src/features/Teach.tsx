import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CameraOff, Download, Save, TestTube2, Trash2 } from 'lucide-react';
import { Button } from '../components/Button';
import { CameraStage } from '../components/CameraStage';
import { StatusBanner } from '../components/StatusBanner';
import { useHandTracking } from '../hooks/useHandTracking';
import { buildStaticGallery } from '../data/gallery';
import { gate } from '../lib/classify/gate';
import {
  UserSignGallery,
  downloadSignsBackup,
  meanSimilarity,
  signConflict,
} from '../lib/classify/fewshot';
import { KnnClassifier, type KnnSample } from '../lib/classify/static-knn';
import { normalize } from '../lib/vision/normalize';
import { storageAvailable } from '../lib/storage/db';

/**
 * Teach a sign — spec 5.3. Record 3-5 samples of any personal/regional sign;
 * it joins the on-device kNN gallery instantly (no retraining) and is
 * recognised in Conversation mode. Samples never leave this device.
 * This page is also the dataset recorder: everything can be exported as JSON.
 */
export default function Teach() {
  const tracking = useHandTracking();
  const [cameraOn, setCameraOn] = useState(false);
  const [label, setLabel] = useState('');
  const [samples, setSamples] = useState<Float32Array[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Why the last recording produced no sample — a recording that
   *  captured too few usable frames used to fail SILENTLY, leaving the
   *  user pressing Record with no idea nothing was being kept. */
  const [recordMsg, setRecordMsg] = useState<string | null>(null);
  const [dbOk, setDbOk] = useState(true);
  const [signList, setSignList] = useState<{ label: string; count: number }[]>([]);
  const gallery = useRef<UserSignGallery | null>(null);
  const collecting = useRef<Float32Array[]>([]);
  const lastTestAt = useRef(0);
  /** recordSample's countdown/collect/finish timer ids, so unmount can
   *  cancel a recording in flight instead of leaking the intervals and
   *  firing setState on a dead component. */
  const recordTimers = useRef<{ countdown?: number; collect?: number; finish?: number }>({});

  const clearRecordTimers = useCallback(() => {
    const t = recordTimers.current;
    if (t.countdown !== undefined) window.clearInterval(t.countdown);
    if (t.collect !== undefined) window.clearInterval(t.collect);
    if (t.finish !== undefined) window.clearTimeout(t.finish);
    recordTimers.current = {};
  }, []);

  useEffect(() => clearRecordTimers, [clearRecordTimers]);

  const refreshList = useCallback(() => {
    if (gallery.current) setSignList(gallery.current.list());
  }, []);

  useEffect(() => {
    const g = new UserSignGallery();
    gallery.current = g;
    void g.init().then(refreshList);
    void storageAvailable().then(setDbOk);
  }, [refreshList]);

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

  /** Countdown 3-2-1, then average 1.5 s of frames into one sample. */
  const recordSample = () => {
    if (samples.length >= 5 || countdown !== null || recording) return;
    setSavedMsg(null);
    setSaveError(null);
    setConflict(null);
    setRecordMsg(null);
    let n = 3;
    setCountdown(n);
    recordTimers.current.countdown = window.setInterval(() => {
      n--;
      if (n > 0) {
        setCountdown(n);
        return;
      }
      if (recordTimers.current.countdown !== undefined) {
        window.clearInterval(recordTimers.current.countdown);
        recordTimers.current.countdown = undefined;
      }
      setCountdown(null);
      setRecording(true);
      collecting.current = [];
      recordTimers.current.collect = window.setInterval(() => {
        const hand = tracking.handsRef.current[0];
        // Landmarks present = hand detected. (HandFrame.score is the
        // handedness label's confidence, not detection quality.)
        if (hand) {
          collecting.current.push(normalize(hand.lm, hand.handedness));
        }
      }, 50);
      recordTimers.current.finish = window.setTimeout(() => {
        if (recordTimers.current.collect !== undefined) {
          window.clearInterval(recordTimers.current.collect);
          recordTimers.current.collect = undefined;
        }
        recordTimers.current.finish = undefined;
        setRecording(false);
        const frames = collecting.current;
        if (frames.length >= 5) {
          const dim = frames[0]!.length;
          const avg = new Float32Array(dim);
          for (const fr of frames) {
            for (let i = 0; i < dim; i++) avg[i] = (avg[i] ?? 0) + fr[i]! / frames.length;
          }
          setSamples((prev) => [...prev, avg]);
        } else {
          // Too few usable frames: SAY so, with the likely fix, instead
          // of silently throwing the recording away.
          setRecordMsg(
            'Not enough clear frames — hold your hand steady in the light and try again.',
          );
        }
      }, 1500);
    }, 700);
  };

  // Live test: classify the current hand against new + saved custom signs.
  useEffect(() => {
    if (!cameraOn) return;
    return tracking.onFrame((hands) => {
      const now = performance.now();
      if (now - lastTestAt.current < 250) return;
      lastTestAt.current = now;
      const hand = hands[0];
      if (!hand) {
        setTestResult(null);
        return;
      }
      const all: KnnSample[] = [];
      for (const s of samples) {
        all.push({ label: label.trim().toUpperCase() || 'NEW SIGN', vector: s, kind: 'custom' });
      }
      if (gallery.current) {
        for (const { label: l } of gallery.current.list()) {
          for (const v of gallery.current.samplesOf(l)) {
            all.push({ label: l, vector: v, kind: 'custom' });
          }
        }
      }
      if (all.length === 0) {
        setTestResult(null);
        return;
      }
      const pred = gate(new KnnClassifier(all).predict(normalize(hand.lm, hand.handedness)));
      setTestResult(
        pred ? `Looks like: ${pred.label} (${Math.round(pred.confidence * 100)}%)` : 'Not sure yet — hold the sign steady.',
      );
    });
  }, [cameraOn, samples, label, tracking]);

  const starterByLabel = useMemo(() => {
    const map = new Map<string, Float32Array[]>();
    for (const s of buildStaticGallery()) {
      const arr = map.get(s.label) ?? [];
      arr.push(s.vector);
      map.set(s.label, arr);
    }
    return map;
  }, []);

  const save = async () => {
    const clean = label.trim().toUpperCase();
    if (!clean || samples.length < 3 || !gallery.current) return;
    setSaveError(null);
    // Conflict warning (spec 5.3/7.3): the new sign is as close to an
    // existing sign as that sign's own samples are to each other
    // (signConflict — 1.3x the existing sign's intra-class spread). The
    // old absolute similarity line (> 0.9 against the synthetic starter
    // gallery) was calibrated to nothing and could not be trusted.
    if (!conflict) {
      let worst: { label: string; dist: number } | null = null;
      const consider = (
        l: string,
        vecs: Float32Array[],
      ): { label: string; dist: number } | null =>
        signConflict(samples, vecs)
          ? { label: l, dist: 1 - meanSimilarity(samples, vecs) }
          : null;
      for (const [l, vecs] of starterByLabel) {
        const hit = consider(l, vecs.slice(0, 24));
        if (hit && (!worst || hit.dist < worst.dist)) worst = hit;
      }
      for (const { label: l } of gallery.current.list()) {
        if (l === clean) continue;
        const hit = consider(l, gallery.current.samplesOf(l));
        if (hit && (!worst || hit.dist < worst.dist)) worst = hit;
      }
      if (worst) {
        setConflict(
          `This sign looks very close to "${worst.label}". It may get confused with it. Save it anyway?`,
        );
        return;
      }
    }
    const saved = await gallery.current.add(clean, samples);
    if (!saved) {
      // Persistence failed (storage blocked/full): the sign exists only
      // in memory. Say so plainly — never announce a save that did not
      // happen — and keep the samples so the user can retry.
      setSavedMsg(null);
      setSaveError(
        `"${clean}" could NOT be saved on this device — local storage is unavailable or full. It will be gone when you leave this page.`,
      );
      return;
    }
    setSamples([]);
    setLabel('');
    setConflict(null);
    setSavedMsg(`"${clean}" saved. It now works in Conversation mode.`);
    refreshList();
  };

  const exportJson = () => {
    if (gallery.current) downloadSignsBackup(gallery.current);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-black">Teach a sign</h1>
      <p className="max-w-2xl">
        Record any personal or regional sign 3 to 5 times and EchoHands learns
        it on the spot. <strong>Stored only on this device.</strong> Your new
        sign works in Conversation mode straight away.
      </p>
      {!dbOk && (
        <StatusBanner
          tone="error"
          message="This browser is blocking local storage (private mode?), so taught signs cannot be saved here. The rest of EchoHands still works."
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-3" aria-label="Recorder">
          <CameraStage tracking={tracking} showSkeleton />
          <div className="flex flex-wrap gap-2">
            <Button onClick={toggleCamera} variant={cameraOn ? 'secondary' : 'primary'}>
              {cameraOn ? (
                <CameraOff aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <Camera aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              )}
              {cameraOn ? 'Stop camera' : 'Start camera'}
            </Button>
          </div>
          {tracking.status === 'denied' && (
            <StatusBanner
              tone="error"
              message={`The camera is blocked. Check the browser's camera permission to record samples.${tracking.errorDetail ? ` (${tracking.errorDetail})` : ''}`}
            />
          )}
          {tracking.status === 'error' && (
            <StatusBanner
              tone="error"
              message={`The camera could not be started. Another app may be using it. Close other camera apps and try again.${tracking.errorDetail ? ` (${tracking.errorDetail})` : ''}`}
              actionLabel="Try again"
              onAction={() => void toggleCamera()}
            />
          )}
          {tracking.status === 'camera-only' && (
            <StatusBanner
              tone="warn"
              message="Your camera is on, but hand tracking could not start, so samples cannot be recorded yet."
              actionLabel="Try again"
              onAction={() => void tracking.retryTracking()}
            />
          )}
          {countdown !== null && (
            <p className="text-2xl font-black" aria-live="polite">
              Get ready… {countdown}
            </p>
          )}
          {recording && (
            <p className="text-xl font-bold text-accent" aria-live="polite">
              Recording — hold the sign…
            </p>
          )}
          {testResult && (
            <p className="inline-flex items-center gap-2 font-bold">
              <TestTube2 aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              {testResult}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-label="New sign">
          <label className="flex flex-col gap-1 font-bold">
            Sign name (max 24 characters)
            <input
              value={label}
              maxLength={24}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. GRANDMOTHER, or a name sign"
              className="min-h-[48px] rounded-card border border-line bg-surface px-3 text-base font-normal"
            />
          </label>
          <p aria-live="polite">
            Samples recorded: <strong>{samples.length} / 5</strong> (need at least 3)
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={recordSample} disabled={!cameraOn || samples.length >= 5}>
              Record sample {samples.length + 1}
            </Button>
            {samples.length > 0 && (
              <Button variant="secondary" onClick={() => setSamples([])}>
                Start over
              </Button>
            )}
          </div>
          {recordMsg && <StatusBanner tone="warn" message={recordMsg} />}
          {conflict && (
            <StatusBanner tone="warn" message={conflict} actionLabel="Save anyway" onAction={() => void save()} />
          )}
          {savedMsg && <StatusBanner tone="info" message={savedMsg} />}
          {saveError && <StatusBanner tone="error" message={saveError} />}
          <Button
            onClick={() => void save()}
            disabled={label.trim().length === 0 || samples.length < 3 || !dbOk}
          >
            <Save aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            Save sign
          </Button>

          <h2 className="mt-4 text-xl font-bold">Your signs</h2>
          {signList.length === 0 ? (
            <p className="text-muted">No taught signs yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {signList.map(({ label: l, count }) => (
                <li
                  key={l}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface px-3 py-2"
                >
                  <span className="flex-1 font-bold">
                    {l} <span className="font-normal text-muted">({count} samples)</span>
                  </span>
                  <button
                    onClick={() => {
                      void gallery.current?.remove(l).then(refreshList);
                    }}
                    aria-label={`Delete ${l}`}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-card border border-line px-3 font-bold text-danger"
                  >
                    <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
          {signList.length > 0 && (
            <Button variant="secondary" onClick={exportJson}>
              <Download aria-hidden className="h-5 w-5" strokeWidth={1.75} />
              Export my signs (JSON backup)
            </Button>
          )}
        </section>
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { Hand, LoaderCircle, MoveDiagonal, SunDim, TriangleAlert, Video, VideoOff } from 'lucide-react';
import type { HandTracking } from '../hooks/useHandTracking';
import { coverPoint, coverTransform } from '../lib/vision/cover';
import { HAND_CONNECTIONS } from '../lib/vision/types';

interface CameraStageProps {
  tracking: HandTracking;
  showSkeleton: boolean;
}

/**
 * Spec 4.7: 4:3 on mobile / 16:9 on desktop, mirrored video, canvas overlay
 * with landmarks in the overlay colour and 2px bones, and a corner chip:
 * 'Hand found' / 'No hand' / 'Low light'.
 */
export function CameraStage({ tracking, showSkeleton }: CameraStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const {
    videoRef,
    handsRef,
    status,
    loadProgress,
    handPresent,
    qualityIssue,
    cameras,
    activeCameraId,
    switchCamera,
  } = tracking;
  /** Skeleton colour, read from the --overlay token ONCE per mount (and
   *  on resize) — reading getComputedStyle on every animation frame was
   *  pure waste; the token does not change between frames. */
  const overlayRef = useRef('#F2B84B');

  useEffect(() => {
    const read = () => {
      overlayRef.current =
        getComputedStyle(document.documentElement).getPropertyValue('--overlay').trim() ||
        '#F2B84B';
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);

  // Draw the skeleton from the per-frame ref — no React re-render per frame.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video || video.videoWidth === 0) return;
      // The canvas bitmap matches the stage BOX (not the stream), and
      // landmarks are mapped through the video's object-cover transform
      // (lib/vision/cover) using the stream's intrinsic size and the
      // box's live size — both re-read every frame, so a renegotiated
      // stream or a layout rotation is picked up on the next frame.
      const boxW = canvas.clientWidth;
      const boxH = canvas.clientHeight;
      if (boxW === 0 || boxH === 0) return;
      if (canvas.width !== boxW || canvas.height !== boxH) {
        canvas.width = boxW;
        canvas.height = boxH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!showSkeleton) return;
      const overlay = overlayRef.current;
      ctx.strokeStyle = overlay;
      ctx.fillStyle = overlay;
      ctx.lineWidth = Math.max(2, canvas.width / 320);
      const streamW = video.videoWidth;
      const streamH = video.videoHeight;
      const cover = coverTransform(streamW, streamH, boxW, boxH);
      // HandFrame landmarks are in model space (tracker converts them:
      // x = 1 - image x, y = 1 - image y). The canvas is CSS-mirrored
      // like the video, so the image-space point (1 - x, 1 - y) drawn
      // through the cover mapping puts the skeleton exactly on the
      // visible hand. Points in a cropped band land off-bitmap and are
      // clipped by the canvas — never clamped onto an edge.
      const toPx = (p: { x: number; y: number }) => {
        const { bx, by } = coverPoint(cover, streamW, streamH, boxW, boxH, 1 - p.x, 1 - p.y);
        return { px: bx * canvas.width, py: by * canvas.height };
      };
      for (const hand of handsRef.current) {
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = toPx(hand.lm[a]!);
          const pb = toPx(hand.lm[b]!);
          ctx.beginPath();
          ctx.moveTo(pa.px, pa.py);
          ctx.lineTo(pb.px, pb.py);
          ctx.stroke();
        }
        for (const p of hand.lm) {
          const { px, py } = toPx(p);
          ctx.beginPath();
          ctx.arc(px, py, ctx.lineWidth * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [handsRef, videoRef, showSkeleton]);

  const chip = (() => {
    if (status === 'loading') {
      return {
        icon: <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />,
        text: `Loading models ${loadProgress}%`,
      };
    }
    // Idle means the camera was never started (or was stopped): the chip
    // must say so, not claim "No hand" as if it were looking for one.
    if (status === 'idle' || status === 'denied' || status === 'error' || status === 'unsupported') {
      return { icon: <VideoOff aria-hidden className="h-4 w-4" strokeWidth={1.75} />, text: 'Camera off' };
    }
    if (status === 'camera-only') {
      return {
        icon: <TriangleAlert aria-hidden className="h-4 w-4" strokeWidth={1.75} />,
        text: 'Camera is on — hand tracking could not start',
      };
    }
    if (qualityIssue === 'low-light' || qualityIssue === 'too-dark') {
      return {
        icon: <SunDim aria-hidden className="h-4 w-4" strokeWidth={1.75} />,
        // A black picture on a multi-camera laptop is usually the
        // infrared camera, not the room: point at the picker.
        text: cameras.length > 1 ? 'Low light — black picture? Try the other camera' : 'Low light',
      };
    }
    if (qualityIssue === 'too-far') {
      return { icon: <MoveDiagonal aria-hidden className="h-4 w-4" strokeWidth={1.75} />, text: 'Move closer' };
    }
    if (handPresent) {
      return { icon: <Hand aria-hidden className="h-4 w-4" strokeWidth={1.75} />, text: 'Hand found' };
    }
    return { icon: <Hand aria-hidden className="h-4 w-4" strokeWidth={1.75} />, text: 'No hand' };
  })();

  return (
    // Fixed near-black in BOTH themes: bg-ink flips to near-white in the
    // dark theme, which left a bright white box around the video.
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-card border border-line bg-[#17191C] lg:aspect-video">
      <video
        ref={videoRef}
        playsInline
        muted
        aria-label="Camera view. Video is processed on this device only and is never uploaded."
        className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
      />
      <canvas
        ref={canvasRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100"
      />
      <div className="absolute left-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full bg-surface px-3 py-1 text-sm font-bold text-ink shadow-sm">
        {chip.icon}
        <span>{chip.text}</span>
      </div>
      {status === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 px-6 text-center text-white">
          <LoaderCircle aria-hidden className="h-8 w-8 animate-spin" strokeWidth={1.75} />
          <p className="text-2xl font-bold">{loadProgress}%</p>
          <p className="text-sm">Loading hand tracking… the camera picture appears first</p>
        </div>
      )}
      {/* Camera picker: only when the machine actually has more than one
          video device. Laptops with an infrared sign-in camera default
          to a black picture on that device — this is the way out. */}
      {cameras.length > 1 && (
        <label className="absolute bottom-3 right-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full bg-surface py-0 pl-3 pr-1 text-sm font-bold text-ink shadow-sm">
          <Video aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="sr-only">Choose camera</span>
          <select
            aria-label="Choose camera — if the picture is black, try the other camera"
            value={activeCameraId ?? ''}
            onChange={(e) => void switchCamera(e.target.value)}
            className="h-11 max-w-44 bg-transparent pr-1 outline-none"
          >
            {cameras.map((c) => (
              <option key={c.deviceId} value={c.deviceId}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

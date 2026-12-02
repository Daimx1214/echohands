import { Camera, Hand, Send, X } from 'lucide-react';
import { AvatarStage } from './AvatarStage';
import { Button } from './Button';

interface FirstRunGuideProps {
  onDismiss: () => void;
}

/**
 * First-visit coach card for Conversation mode: three steps from a cold
 * open to a spoken sentence. It sits in the normal page flow above the
 * camera column — it never overlays the camera view or the Send path —
 * and one tap (the X or "Got it") dismisses it for good on this device.
 */
export function FirstRunGuide({ onDismiss }: FirstRunGuideProps) {
  return (
    <section
      aria-label="How to have your first conversation"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-bold">Your first conversation, in 3 steps</h2>
        <button
          onClick={onDismiss}
          aria-label="Dismiss the guide"
          className="transition-state inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-card border border-line bg-bg"
        >
          <X aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </button>
      </div>

      <ol className="mt-3 grid gap-4 sm:grid-cols-3">
        <li className="flex flex-col gap-2">
          <p className="inline-flex items-center gap-2 font-bold">
            <Camera aria-hidden className="h-5 w-5 text-primary" strokeWidth={1.75} />
            1. Start the camera
          </p>
          <p className="text-muted">
            Tap <strong className="text-ink">Start camera</strong> below and allow
            camera access. Your video is processed on this device only — it is
            never uploaded.
          </p>
        </li>
        <li className="flex flex-col gap-2">
          <p className="inline-flex items-center gap-2 font-bold">
            <Hand aria-hidden className="h-5 w-5 text-primary" strokeWidth={1.75} />
            2. Make the HELLO sign
          </p>
          <div className="mx-auto w-full max-w-[168px]">
            <AvatarStage plan={null} playKey={0} loopSignId="hello" showControls={false} />
          </div>
          <p className="text-muted">
            Open hand at your forehead, then wave it out and down, like the
            avatar. The word <strong className="text-ink">HELLO</strong> appears
            under the camera.
          </p>
        </li>
        <li className="flex flex-col gap-2">
          <p className="inline-flex items-center gap-2 font-bold">
            <Send aria-hidden className="h-5 w-5 text-primary" strokeWidth={1.75} />
            3. Press Send
          </p>
          <p className="text-muted">
            Your sentence is shown in big text and spoken aloud. The other
            person can speak or type back — the avatar signs their reply to you.
          </p>
        </li>
      </ol>

      <div className="mt-4">
        <Button onClick={onDismiss}>Got it</Button>
      </div>
    </section>
  );
}

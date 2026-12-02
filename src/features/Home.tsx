import { Link } from 'react-router-dom';
import { MessagesSquare, ShieldCheck, WifiOff } from 'lucide-react';
import { AvatarStage } from '../components/AvatarStage';
import { Button } from '../components/Button';

/** Spec 5.3 Home: one sentence, ONE primary action, 3 steps, trust lines. */
export default function Home() {
  return (
    <div className="flex flex-col gap-8">
      <section className="grid items-center gap-6 lg:grid-cols-2">
        <div>
          <h1 className="text-4xl font-black sm:text-5xl">
            Sign in front of your camera. Hear it spoken. Speak, and watch it
            signed back.
          </h1>
          <p className="mt-4 text-lg text-muted">
            EchoHands is a two-way bridge between deaf and hearing people. No
            interpreter, no app to install for the other person — just a
            browser.
          </p>
          {/* One obvious primary action. Everything else in the hero is
              a quiet text link, so a cold visitor's eye lands here. */}
          <div className="mt-6">
            <Link to="/converse">
              <Button>
                <MessagesSquare aria-hidden className="h-5 w-5" strokeWidth={1.75} />
                Start a conversation
              </Button>
            </Link>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
            <Link
              to="/converse?guide=1"
              className="inline-flex min-h-[44px] items-center font-bold text-primary underline"
            >
              New here? Try your first sign →
            </Link>
            <Link
              to="/learn"
              className="inline-flex min-h-[44px] items-center font-bold text-primary underline"
            >
              Learn signs at your own pace →
            </Link>
          </div>
          <div className="mt-5 flex flex-col gap-2">
            <p className="inline-flex items-center gap-2 font-bold">
              <WifiOff aria-hidden className="h-5 w-5 text-success" strokeWidth={1.75} />
              Works offline after the first load — no account, nothing to install.
            </p>
            <p className="inline-flex items-center gap-2 font-bold">
              <ShieldCheck aria-hidden className="h-5 w-5 text-success" strokeWidth={1.75} />
              Your video never leaves your device.
            </p>
          </div>
        </div>
        <AvatarStage plan={null} playKey={0} loopSignId="hello" showControls={false} />
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="text-2xl font-bold">
          How it works
        </h2>
        <ol className="mt-3 flex list-decimal flex-col gap-3 pl-6 text-lg">
          <li>
            <strong>Sign.</strong> Show your hand to the camera. EchoHands
            recognises fingerspelling and everyday signs, and builds your
            sentence word by word.
          </li>
          <li>
            <strong>Send.</strong> The sentence appears in large text and is
            spoken aloud. Raise your eyebrows while signing and it becomes a
            question.
          </li>
          <li>
            <strong>Reply.</strong> The other person speaks or types back, and
            the avatar signs the reply — fingerspelling any word it does not
            have a sign for.
          </li>
        </ol>
      </section>

      <section className="rounded-card border border-line bg-surface p-4">
        <h2 className="text-xl font-bold">Teach it your own signs</h2>
        <p className="mt-1">
          Family signs, regional signs, Pakistan Sign Language signs — record
          any sign 3 to 5 times and EchoHands learns it on the spot. Your
          signs are stored only on this device.
        </p>
        <Link to="/teach" className="mt-1 inline-flex min-h-[44px] items-center font-bold text-primary underline">
          Go to Teach a sign
        </Link>
      </section>
    </div>
  );
}

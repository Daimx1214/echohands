import { Link } from 'react-router-dom';
import { Button } from '../components/Button';

/** Spec 5.3/14: how it works, privacy, and the honest limits — in the open. */
export default function About() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-black">About EchoHands</h1>

      <section>
        <h2 className="text-xl font-bold">How it works</h2>
        <p className="mt-2">
          EchoHands stitches four different technologies into one app: computer
          vision reads 21 points on your hand, small on-device classifiers
          recognise the signs, a sentence builder (with an optional smart
          helper) turns signs into natural English, and the Web Speech API
          plus a signing avatar carry the conversation back the other way. A
          sign dictionary is also published as an MCP server so other AI
          tools can ask how to sign a word.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">Privacy</h2>
        <p className="mt-2">
          Video is processed on your device and is never uploaded or stored.
          The only thing that can leave your browser is the recognised text —
          and only when “Smart sentences” is on in Settings. Signs you teach
          the app live in your browser's storage on this device only. There
          are no accounts, no analytics, and no trackers.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">Honest limits</h2>
        <ul className="mt-2 flex list-disc flex-col gap-2 pl-6">
          <li>
            EchoHands does <strong>not</strong> understand full sign language
            or its grammar. It covers fingerspelling (A–Z), 30 everyday
            signs, motion signs, eyebrow-question detection, and sentence
            building.
          </li>
          <li>
            The default alphabet is the one-handed ASL alphabet. Pakistan
            Sign Language and home signs can be added with “Teach a sign”.
          </li>
          <li>
            It is not a replacement for a qualified medical or legal
            interpreter. Emergency Mode is a help, not a replacement for
            emergency services such as 1122.
          </li>
          <li>
            The recognizer's letter and word galleries are derived from
            recordings of real signers and measured on held-out real data
            (see the README for the numbers, including the weak signs);
            the avatar's poses are still hand-crafted simplifications.
            Recognition is therefore most reliable for hands and conditions
            similar to the samples, and it improves when real signs are
            recorded with the Teach recorder.
          </li>
          <li>
            Speaking into the app uses your browser's speech recognition,
            which in Chrome needs an internet connection. Everything else in
            the offline core — fingerspelling, core signs, avatar, text to
            speech, Emergency Mode — works without internet after the first
            load. That first visit downloads about 27 MB (the app plus its
            hand- and face-tracking models) so everything afterwards works
            fully offline.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-bold">Built with Kiro</h2>
        <p className="mt-2">
          EchoHands was built spec-first with Kiro for the Kiroween 2026
          hackathon (Frankenstein category): specifications, steering docs,
          agent hooks and a custom accessibility agent live in the{' '}
          <code className="font-mono text-sm">/.kiro</code> folder of the
          public GitHub repository, next to the MIT license.
        </p>
        <Link to="/converse">
          <Button className="mt-3">Start a conversation</Button>
        </Link>
      </section>
    </div>
  );
}

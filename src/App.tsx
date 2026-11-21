const modes = ['Conversation', 'Learn', 'Emergency', 'Settings']

const features = [
  {
    title: 'Sign → Speech',
    body: 'Sign to the webcam. EchoHands builds a natural sentence and speaks it aloud.',
  },
  {
    title: 'Speech → Sign',
    body: 'Speak, and the animated avatar signs the reply back — fingerspelling anything new.',
  },
  {
    title: 'Teach-your-own-sign',
    body: 'Record any personal or regional sign 3–5 times. EchoHands learns it on-device, on the spot.',
  },
  {
    title: 'Grammar from the face',
    body: 'Raised eyebrows make it a question — punctuation and intonation included.',
  },
]

export default function App() {
  return (
    <main
      style={{
        fontFamily: 'system-ui, sans-serif',
        background: '#0d0a14',
        color: '#f2eefc',
        minHeight: '100vh',
        padding: '3rem 1.5rem',
      }}
    >
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <p style={{ letterSpacing: 3, color: '#b79cff', fontWeight: 700 }}>
          KIROWEEN 2026 · FRANKENSTEIN
        </p>
        <h1 style={{ fontSize: '3.2rem', margin: '0.4rem 0' }}>EchoHands 🤟</h1>
        <p style={{ fontSize: '1.25rem', lineHeight: 1.6, color: '#cfc6ea' }}>
          A real-time sign-language communication bridge. Four incompatible
          technologies — computer vision, an LLM, speech, and a signing avatar —
          stitched into one app, so deaf and hearing people can simply talk.
        </p>

        <nav style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', margin: '1.8rem 0' }}>
          {modes.map((m) => (
            <span
              key={m}
              style={{
                border: '1px solid #4b3a75',
                borderRadius: 999,
                padding: '0.45rem 1rem',
                background: m === 'Conversation' ? '#2a1e4d' : 'transparent',
              }}
            >
              {m}
            </span>
          ))}
        </nav>

        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '1rem',
          }}
        >
          {features.map((f) => (
            <article
              key={f.title}
              style={{
                border: '1px solid #33265c',
                borderRadius: 14,
                padding: '1.1rem 1.2rem',
                background: '#150f26',
              }}
            >
              <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem' }}>{f.title}</h2>
              <p style={{ margin: 0, color: '#cfc6ea', lineHeight: 1.55 }}>{f.body}</p>
            </article>
          ))}
        </section>

        <p style={{ marginTop: '2rem', color: '#9d8fc7' }}>
          Build in progress — implemented spec-first with Kiro. See{' '}
          <code>.kiro/specs/echohands/tasks.md</code> for the live task list.
          Video is processed on-device only; nothing is uploaded.
        </p>
      </div>
    </main>
  )
}

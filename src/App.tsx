import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import {
  BookOpen,
  GraduationCap,
  Hand,
  MessagesSquare,
  Moon,
  Settings as SettingsIcon,
  Sun,
} from 'lucide-react';
import { EmergencyButton } from './components/EmergencyButton';
import { useAppStore } from './app/store';
import NotFound from './features/NotFound';

// Route-level code splitting: the first paint downloads only the shell
// plus the requested page, not every feature at once (the single bundle
// was ~2 MB and Vite warned about it). The service worker still
// precaches every chunk, so offline behaviour is unchanged — the split
// only decides WHEN each chunk is fetched on a cold cache.
const Home = lazy(() => import('./features/Home'));
const Converse = lazy(() => import('./features/Converse'));
const LearnList = lazy(() => import('./features/LearnList'));
const LearnPractice = lazy(() => import('./features/LearnPractice'));
const Teach = lazy(() => import('./features/Teach'));
const Dictionary = lazy(() => import('./features/Dictionary'));
const Emergency = lazy(() => import('./features/Emergency'));
const Settings = lazy(() => import('./features/Settings'));
const About = lazy(() => import('./features/About'));

const NAV = [
  { to: '/converse', label: 'Conversation', icon: MessagesSquare },
  { to: '/learn', label: 'Learn', icon: GraduationCap },
  { to: '/teach', label: 'Teach', icon: Hand },
  { to: '/dictionary', label: 'Dictionary', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function ThemeToggle() {
  const prefs = useAppStore((s) => s.prefs);
  const setPrefs = useAppStore((s) => s.setPrefs);
  const isDark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  return (
    <button
      onClick={() => setPrefs({ theme: isDark ? 'light' : 'dark' })}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="transition-state inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-card border border-line bg-surface"
    >
      {isDark ? (
        <Sun aria-hidden className="h-5 w-5" strokeWidth={1.75} />
      ) : (
        <Moon aria-hidden className="h-5 w-5" strokeWidth={1.75} />
      )}
    </button>
  );
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function OfflineChip() {
  const online = useOnline();
  return online ? null : (
    <span className="inline-flex h-11 items-center whitespace-nowrap rounded-full border border-accent px-3 text-xs font-bold sm:text-sm">
      {/* Short label on narrow screens: the full sentence plus the logo,
          theme toggle and Emergency pill overflowed a 360px header. */}
      <span className="min-[420px]:hidden">Offline</span>
      <span className="hidden min-[420px]:inline">Offline — core still works</span>
    </span>
  );
}

function LogoMark() {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-card bg-primary text-on-primary">
      <Hand aria-hidden className="h-5 w-5" strokeWidth={1.75} />
    </span>
  );
}

const FOOTER_APP_LINKS = [
  { to: '/converse', label: 'Conversation' },
  { to: '/learn', label: 'Learn' },
  { to: '/teach', label: 'Teach' },
  { to: '/dictionary', label: 'Dictionary' },
  { to: '/emergency', label: 'Emergency' },
];

function Layout() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1200px] flex-col px-4 pb-24 sm:px-6 lg:pb-8">
      {/* One sticky row: logo, desktop nav, status + actions. */}
      <header
        className="sticky top-0 z-20 -mx-4 flex items-center gap-2 border-b border-line px-4 py-2 backdrop-blur-md sm:-mx-6 sm:gap-3 sm:px-6"
        style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 85%, transparent)' }}
      >
        <NavLink to="/" className="flex min-h-[44px] min-w-[44px] items-center gap-2.5" aria-label="EchoHands home">
          <LogoMark />
          {/* Wordmark yields below 420px: logo text + toggle + Emergency
              pill (+ the offline chip when offline) exceed the width of
              a 360px header and pushed the Emergency pill off-screen. */}
          <span className="hidden font-display text-xl font-extrabold tracking-tight min-[420px]:inline">
            EchoHands
          </span>
        </NavLink>

        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `transition-state inline-flex min-h-[40px] items-center rounded-card px-3 text-[15px] font-bold ${
                  isActive ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
          <NavLink
            to="/about"
            className={({ isActive }) =>
              `transition-state inline-flex min-h-[40px] items-center rounded-card px-3 text-[15px] font-bold ${
                isActive ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface'
              }`
            }
          >
            About
          </NavLink>
        </nav>

        <div className="flex-1" />
        <OfflineChip />
        <ThemeToggle />
        <EmergencyButton />
      </header>

      <main className="flex-1 pt-5">
        <Suspense
          fallback={
            <p className="flex min-h-[40vh] items-center justify-center text-lg font-bold text-muted">
              Loading…
            </p>
          }
        >
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/converse" element={<Converse />} />
            <Route path="/learn" element={<LearnList />} />
            <Route path="/learn/:id" element={<LearnPractice />} />
            <Route path="/teach" element={<Teach />} />
            <Route path="/dictionary" element={<Dictionary />} />
            <Route path="/emergency" element={<Emergency />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>

      <footer className="mt-12 border-t border-line pt-8 text-sm text-muted">
        <div className="grid gap-8 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <LogoMark />
              <span className="font-display text-lg font-extrabold tracking-tight text-ink">
                EchoHands
              </span>
            </div>
            <p className="mt-3 max-w-xs">
              A two-way bridge between sign language and spoken English.
            </p>
          </div>
          <nav aria-label="App">
            <p className="font-display font-bold text-ink">App</p>
            <ul className="mt-3 flex flex-col gap-2">
              {FOOTER_APP_LINKS.map(({ to, label }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    className="transition-state inline-flex min-h-[44px] items-center hover:text-ink"
                  >
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Project">
            <p className="font-display font-bold text-ink">Project</p>
            <ul className="mt-3 flex flex-col gap-2">
              <li>
                <NavLink
                  to="/about"
                  className="transition-state inline-flex min-h-[44px] items-center hover:text-ink"
                >
                  About
                </NavLink>
              </li>
              <li>
                <NavLink
                  to="/settings"
                  className="transition-state inline-flex min-h-[44px] items-center hover:text-ink"
                >
                  Settings
                </NavLink>
              </li>
              <li>
                <a
                  href="https://github.com/Daimx1214/echohands"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-state inline-flex min-h-[44px] items-center hover:text-ink"
                >
                  GitHub
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <p>
            EchoHands — built with Kiro for Kiroween 2026 (Frankenstein). Open
            source under the MIT license.
          </p>
          <p>Your video never leaves your device.</p>
        </div>
      </footer>

      {/* Mobile bottom tab bar — spec 5.1: 5 tabs, thumb-reachable. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface lg:hidden"
      >
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold min-[420px]:text-xs ${
                isActive ? 'text-accent' : 'text-ink'
              }`
            }
          >
            <Icon aria-hidden className="h-6 w-6" strokeWidth={1.75} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Layout />
    </BrowserRouter>
  );
}

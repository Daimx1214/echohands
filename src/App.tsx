import { useEffect, useState } from 'react';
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
import Home from './features/Home';
import Converse from './features/Converse';
import LearnList from './features/LearnList';
import LearnPractice from './features/LearnPractice';
import Teach from './features/Teach';
import Dictionary from './features/Dictionary';
import Emergency from './features/Emergency';
import Settings from './features/Settings';
import About from './features/About';
import NotFound from './features/NotFound';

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
      className="transition-state inline-flex h-14 w-14 items-center justify-center rounded-card border border-line bg-surface"
    >
      {isDark ? (
        <Sun aria-hidden className="h-6 w-6" strokeWidth={1.75} />
      ) : (
        <Moon aria-hidden className="h-6 w-6" strokeWidth={1.75} />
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
    <span className="inline-flex items-center rounded-full border border-accent px-3 py-1 text-sm font-bold">
      Offline — core features still work
    </span>
  );
}

function Layout() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1200px] flex-col px-4 pb-24 sm:px-6 lg:pb-8">
      <header className="flex items-center gap-3 py-3">
        <NavLink to="/" className="font-serif text-2xl font-black tracking-tight">
          EchoHands
        </NavLink>
        <div className="flex-1" />
        <OfflineChip />
        <ThemeToggle />
        <EmergencyButton />
      </header>

      <nav aria-label="Main" className="mb-4 hidden gap-1 lg:flex">
        {NAV.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `transition-state inline-flex min-h-[48px] items-center rounded-card px-4 font-bold ${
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
            `transition-state inline-flex min-h-[48px] items-center rounded-card px-4 font-bold ${
              isActive ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface'
            }`
          }
        >
          About
        </NavLink>
      </nav>

      <main className="flex-1">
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
      </main>

      <footer className="mt-10 border-t border-line pt-4 pb-2 text-sm text-muted">
        <p>
          EchoHands — built with Kiro for Kiroween 2026 (Frankenstein). Open
          source under the MIT license. Your video never leaves your device.
        </p>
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
              `flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-xs font-bold ${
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

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../components/Button';
import { StatusBanner } from '../components/StatusBanner';
import { useAppStore } from '../app/store';
import { UserSignGallery, downloadSignsBackup } from '../lib/classify/fewshot';
import { clearAllUserData } from '../lib/storage/db';
import type { Prefs } from '../lib/storage/prefs';

/** Spec 5.3 Settings: every option applies immediately. */
export default function Settings() {
  const prefs = useAppStore((s) => s.prefs);
  const setPrefs = useAppStore((s) => s.setPrefs);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const signsGallery = useRef<UserSignGallery | null>(null);
  const [signCount, setSignCount] = useState(0);

  useEffect(() => {
    const g = new UserSignGallery();
    signsGallery.current = g;
    void g.init().then(() =>
      setSignCount(g.list().reduce((sum, s) => sum + s.count, 0)),
    );
  }, []);

  const onDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await clearAllUserData();
    setPrefs({
      emergencyPhone: '',
      theme: 'system',
      captionSize: 40,
      smartSentences: true,
      skeletonVisible: true,
      avatarSpeed: 1,
      contextRole: 'general',
    });
    setConfirmDelete(false);
    setDeleted(true);
  };

  const selectCls =
    'min-h-[48px] w-full rounded-card border border-line bg-surface px-3 text-base text-ink';
  const labelCls = 'flex flex-col gap-1 font-bold';

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-3xl font-black">Settings</h1>
      {deleted && (
        <StatusBanner tone="info" message="All your EchoHands data on this device has been deleted." />
      )}

      <label className={labelCls}>
        Emergency phone number
        <input
          type="tel"
          value={prefs.emergencyPhone}
          onChange={(e) => setPrefs({ emergencyPhone: e.target.value })}
          placeholder="e.g. 0300 1234567"
          className="min-h-[48px] w-full rounded-card border border-line bg-surface px-3 text-base font-normal"
        />
        <span className="text-sm font-normal text-muted">
          Used only by Emergency Mode, stored only on this device.
        </span>
      </label>

      <label className={labelCls}>
        Theme
        <select
          value={prefs.theme}
          onChange={(e) => setPrefs({ theme: e.target.value as Prefs['theme'] })}
          className={selectCls}
        >
          <option value="system">Follow my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>

      <label className={labelCls}>
        Caption size
        <select
          value={prefs.captionSize}
          onChange={(e) =>
            setPrefs({ captionSize: Number(e.target.value) as Prefs['captionSize'] })
          }
          className={selectCls}
        >
          <option value={28}>Medium (28px)</option>
          <option value={40}>Large (40px)</option>
          <option value={56}>Largest (56px)</option>
        </select>
      </label>

      <label className={labelCls}>
        Conversation setting (helps phrase suggestions)
        <select
          value={prefs.contextRole}
          onChange={(e) =>
            setPrefs({ contextRole: e.target.value as Prefs['contextRole'] })
          }
          className={selectCls}
        >
          <option value="general">General</option>
          <option value="doctor">Doctor / clinic</option>
          <option value="pharmacy">Pharmacy</option>
          <option value="school">School</option>
        </select>
      </label>

      <label className="flex min-h-[48px] items-center gap-3 font-bold">
        <input
          type="checkbox"
          checked={prefs.smartSentences}
          onChange={(e) => setPrefs({ smartSentences: e.target.checked })}
          className="h-7 w-7 shrink-0"
        />
        Smart sentences (send signed words — never video — to build smoother
        sentences; off = on-device rules only)
      </label>

      <label className="flex min-h-[48px] items-center gap-3 font-bold">
        <input
          type="checkbox"
          checked={prefs.skeletonVisible}
          onChange={(e) => setPrefs({ skeletonVisible: e.target.checked })}
          className="h-7 w-7 shrink-0"
        />
        Show hand skeleton on the camera view
      </label>

      <label className={labelCls}>
        Avatar speed
        <select
          value={prefs.avatarSpeed}
          onChange={(e) =>
            setPrefs({ avatarSpeed: Number(e.target.value) as Prefs['avatarSpeed'] })
          }
          className={selectCls}
        >
          <option value={0.75}>Slow (0.75×)</option>
          <option value={1}>Normal (1×)</option>
          <option value={1.25}>Fast (1.25×)</option>
        </select>
        <span className="text-sm font-normal text-muted">
          The signing avatar starts at this speed everywhere it plays.
        </span>
      </label>

      <div>
        <h2 className="font-bold">My taught signs</h2>
        <p className="mt-1 text-muted">
          {signCount > 0
            ? `${signCount} recorded sample${signCount === 1 ? '' : 's'} stored on this device.`
            : 'No taught signs stored on this device yet.'}
        </p>
        <Button
          variant="secondary"
          className="mt-3"
          disabled={signCount === 0}
          onClick={() => {
            if (signsGallery.current) downloadSignsBackup(signsGallery.current);
          }}
        >
          <Download aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          Export my signs (JSON backup)
        </Button>
      </div>

      <div className="rounded-card border border-danger p-4">
        <h2 className="font-bold text-danger">Delete my data</h2>
        <p className="mt-1 text-muted">
          Removes your taught signs, settings and learning progress from this
          device. This cannot be undone.
        </p>
        <Button variant="danger" onClick={onDelete} className="mt-3">
          {confirmDelete ? 'Tap again to confirm delete' : 'Delete all my data'}
        </Button>
        {confirmDelete && (
          <Button variant="secondary" onClick={() => setConfirmDelete(false)} className="ml-2 mt-3">
            Keep my data
          </Button>
        )}
      </div>
    </div>
  );
}

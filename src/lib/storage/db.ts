// IndexedDB storage for user-taught signs — spec 6/10.2: samples live only
// on this device, never uploaded. Wrapped so a blocked/full database
// (private mode) degrades to "teach disabled", never a crash.
import { openDB, type IDBPDatabase } from 'idb';

export interface StoredSign {
  label: string;
  /** One normalized 68-dim feature vector per recorded sample. */
  samples: number[][];
  createdAt: number;
}

const DB_NAME = 'echohands';
const STORE = 'custom-signs';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(d) {
        if (!d.objectStoreNames.contains(STORE)) {
          d.createObjectStore(STORE, { keyPath: 'label' });
        }
      },
    });
  }
  return dbPromise;
}

/** True when IndexedDB is usable in this browser/context. */
export async function storageAvailable(): Promise<boolean> {
  try {
    await db();
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomSigns(): Promise<StoredSign[]> {
  try {
    const d = await db();
    return (await d.getAll(STORE)) as StoredSign[];
  } catch {
    return [];
  }
}

export async function saveCustomSign(sign: StoredSign): Promise<boolean> {
  try {
    const d = await db();
    await d.put(STORE, sign);
    return true;
  } catch {
    return false;
  }
}

export async function deleteCustomSign(label: string): Promise<boolean> {
  try {
    const d = await db();
    await d.delete(STORE, label);
    return true;
  } catch {
    return false;
  }
}

export async function clearAllUserData(): Promise<void> {
  try {
    const d = await db();
    await d.clear(STORE);
  } catch {
    // Nothing to clear if the DB is unavailable.
  }
  try {
    localStorage.removeItem('echohands:prefs');
    localStorage.removeItem('echohands:learn-progress');
    localStorage.removeItem('echohands:converse-messages');
  } catch {
    // localStorage may be blocked; prefs fall back to defaults anyway.
  }
}

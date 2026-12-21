// The "Turn off Intra Reimagined" switch in settings, kept in storage.local (this browser, every
// intra site): intra is left exactly as it is, but for a corner button to turn us back on.
interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
const local = ((globalThis as { browser?: { storage: { local: StorageArea } } }).browser ??
  (globalThis as { chrome?: { storage: { local: StorageArea } } }).chrome)?.storage.local;

/** Is it off? undefined = storage couldn't be read. */
async function stored(): Promise<boolean | undefined> {
  try {
    return local && (await local.get('off')).off === true;
  } catch {
    return undefined;
  }
}

async function store(off: boolean): Promise<{ error?: string }> {
  try {
    if (!local) throw new Error('no extension storage');
    await local.set({ off });
    return {};
  } catch {
    return { error: "Couldn't save this setting." };
  }
}

// storage.local is async, so `off` is mirrored to each site's localStorage: pages don't wait on
// the read to be styled, nor flash our design when it's off.
const OFF_LOCAL = 'ir-off';

function offMirror(): boolean {
  try {
    return localStorage.getItem(OFF_LOCAL) === '1';
  } catch {
    return false;
  }
}

/** Updates the mirror; false = this site's localStorage can't be written. */
function mirrorOff(off: boolean): boolean {
  try {
    if (off) localStorage.setItem(OFF_LOCAL, '1');
    else localStorage.removeItem(OFF_LOCAL);
    return true;
  } catch {
    return false;
  }
}

/**
 * Is Intra Reimagined turned off? Answers without waiting (undefined) when this site last saw it on;
 * if it was turned off from another intra site since, the page reloads without us.
 */
export function checkOff(): Promise<boolean> | undefined {
  if (offMirror()) {
    return stored().then((off) => {
      if (off === false) mirrorOff(false); // turned back on from another site
      return off !== false;
    });
  }
  // Only reload once the mirror is written: without it the next load would end up here again.
  void stored().then((off) => off && mirrorOff(true) && location.reload());
  return undefined;
}

/** Turns Intra Reimagined off or back on, and reloads the page to show it. Other open tabs follow on their next load. */
export async function setOff(off: boolean): Promise<{ error?: string }> {
  const r = await store(off);
  if (r.error) return r;
  mirrorOff(off);
  location.reload();
  return r;
}

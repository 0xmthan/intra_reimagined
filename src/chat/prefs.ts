// Your chat settings, kept on our server: whether the chat is off, and whether you've seen that it's in beta.
import { getToken } from '../core/auth';

const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');

export interface ChatPrefs {
  off: boolean;
  introSeen: boolean;
}

interface StorageArea {
  set(items: Record<string, unknown>): Promise<void>;
  onChanged?: { addListener(fn: (changes: Record<string, unknown>) => void): void };
}
const local = ((globalThis as { browser?: { storage: { local: StorageArea } } }).browser ??
  (globalThis as { chrome?: { storage: { local: StorageArea } } }).chrome)?.storage.local;
const CHANGED = 'chatSwitched'; // when it was last turned off or on here: tells the other open tabs

async function request(init: RequestInit = {}): Promise<Response | undefined> {
  const base = IR_API;
  const token = await getToken();
  if (!base || !token) return undefined;
  return fetch(base + '/v1/chat/settings', {
    ...init,
    credentials: 'omit',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
}

/** undefined = no chat on this server, or it isn't answering. */
export async function chatPrefs(): Promise<ChatPrefs | undefined> {
  try {
    const res = await request();
    return res?.ok ? (JSON.parse(await res.text()) as ChatPrefs) : undefined;
  } catch {
    return undefined;
  }
}

export async function saveChatPrefs(changes: Partial<ChatPrefs>): Promise<{ error?: string }> {
  try {
    const res = await request({ method: 'PUT', body: JSON.stringify(changes) });
    if (!res?.ok) return { error: "Couldn't save this setting." };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
  if (changes.off !== undefined) await local?.set?.({ [CHANGED]: Date.now() }).catch(() => {});
  return {};
}

/** Runs when the chat is turned off or on, in any tab of this browser. */
export function onChatSwitch(fn: () => void) {
  local?.onChanged?.addListener((changes) => changes[CHANGED] && fn());
}

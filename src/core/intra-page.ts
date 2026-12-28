// Reads one of intra's own pages (or its JSON) as text, with your intra login. On another intra site
// than the one you're on, the browser only lets the background do it (background.ts, which has a
// fixed list of the pages it may read).
type Runtime = { runtime: { sendMessage(msg: unknown): Promise<unknown> } };
const runtime = ((globalThis as { browser?: Runtime }).browser ?? (globalThis as { chrome?: Runtime }).chrome)?.runtime;

/** Said outright: some pages (clusters) answer with something else than HTML when it isn't. */
export const accept = (url: string) => (/\.json(\?|$)/.test(url) ? 'application/json' : url.endsWith('.svg') ? 'image/svg+xml' : 'text/html');

export async function readIntra(url: string): Promise<string> {
  if (new URL(url).origin === location.origin) {
    const res = await fetch(url, { credentials: 'include', headers: { Accept: accept(url) } });
    if (!res.ok) throw new Error(`intra ${res.status}`);
    return res.text();
  }
  const answer = (await runtime?.sendMessage({ type: 'ir-read-intra', url })) as { text?: string; error?: string } | undefined;
  if (typeof answer?.text !== 'string') throw new Error(answer?.error ?? 'no answer');
  return answer.text;
}

export const parsePage = (html: string) => new DOMParser().parseFromString(html, 'text/html');

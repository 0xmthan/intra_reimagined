// Changes something on intra through the page's own endpoints (evaluation slots), as its pages do.
// Only from a page on the same intra site: intra checks where the request comes from.

// Firefox: the page's own fetch, so intra sees a same-origin request (its CSRF check wants that).
export const pageFetch: typeof fetch = (globalThis as { content?: { fetch?: typeof fetch } }).content?.fetch?.bind(
  (globalThis as { content?: object }).content,
) ?? fetch;

export const csrf = () => document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';

export async function post(url: string, data: Record<string, string>) {
  const res = await pageFetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-CSRF-Token': csrf(), 'X-Requested-With': 'XMLHttpRequest' },
    body: new URLSearchParams(data),
  });
  const json = (await res.json().catch(() => ({}))) as { status?: number; message?: string };
  if (!res.ok || (json.status && json.status !== 200)) throw new Error(json.message?.replace(/<[^>]+>/g, '') || `Error ${res.status}`);
  return json;
}

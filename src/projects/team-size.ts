// How many people a team project takes, for the Holy Graph (holy-graph.ts). Intra only says it on the
// project's own page ("Your team must contain between 2 and 4 students"), so that page is read once,
// for a project you stop on, and the answer kept for a month. Never for all of them at a time.

const KEY = 'ir-team-sizes';
const MONTH = 30 * 24 * 3600 * 1000;

type Kept = Record<string, { size: string; at: number }>;

let kept: Kept | undefined;
const asked = new Map<string, Promise<string | undefined>>();

function read(): Kept {
  if (kept) return kept;
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept;
  } catch {
    kept = {};
  }
  return kept;
}

/** '2' or '2–4', if we've already read it. */
export function knownTeamSize(slug: string): string | undefined {
  const hit = read()[slug];
  return hit && Date.now() - hit.at < MONTH ? hit.size : undefined;
}

/** Reads it on the project's page; undefined when it isn't there (asked once per page load). */
export function askTeamSize(slug: string): Promise<string | undefined> {
  let answer = asked.get(slug);
  if (!answer) asked.set(slug, (answer = fromPage(slug).catch(() => undefined)));
  return answer;
}

async function fromPage(slug: string) {
  const res = await fetch(`/projects/${encodeURIComponent(slug)}`, { credentials: 'include', headers: { Accept: 'text/html' } });
  if (!res.ok) return undefined;
  const text = new DOMParser().parseFromString(await res.text(), 'text/html').body.textContent ?? '';
  const [, min, max] = text.match(/team\s+must\s+contain\s+between\s+(\d+)\s+and\s+(\d+)\s+students/i) ?? [];
  if (!min) return undefined;
  const size = min === max ? min : `${min}–${max}`;
  read()[slug] = { size, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    /* no localStorage: it's asked again on the next page */
  }
  return size;
}

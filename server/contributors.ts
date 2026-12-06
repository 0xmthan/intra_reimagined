// Who built the extension: GitHub's contributor list for the repo, with each person's intra login
// from contributors.json on master (added in their PR, so only people who can merge can change it).
//
//   list()      →  [{ github, avatar, commits, intra? }], most commits first, bots left out
//   has(login)  →  is this intra login linked to someone who actually has commits (the gold badge)
//
// Both come from GitHub (no deploy needed when someone is added), refreshed every 6 hours. If GitHub
// fails, the last good answer stays; a failure with nothing cached is tried again after 5 minutes.
const REPO = process.env.CONTRIBUTORS_REPO || '0xmthan/intra_reimagined';
const TTL = 6 * 3_600_000;
const RETRY = 5 * 60_000;
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const INTRA_LOGIN = /^[a-z0-9-]{1,32}$/;

export type Contributor = { github: string; avatar: string; commits: number; intra?: string };

type GhContributor = { login?: unknown; type?: unknown; contributions?: unknown; avatar_url?: unknown };

export class Contributors {
  #list: Contributor[] = [];
  #linked = new Set<string>();
  #nextAt = 0;
  #loading: Promise<void> | undefined;

  async #fetch(url: string, accept: string, missing?: unknown) {
    const headers: Record<string, string> = { Accept: accept, 'User-Agent': 'intra-reimagined-server' };
    if (process.env.GITHUB_TOKEN && url.startsWith('https://api.github.com/')) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (res.status === 404 && missing !== undefined) return missing;
    if (!res.ok) throw new Error(`GitHub ${res.status} for ${url}`);
    return res.json() as Promise<unknown>;
  }

  async #load() {
    try {
      const [people, links] = await Promise.all([
        this.#fetch(`https://api.github.com/repos/${REPO}/contributors?per_page=100`, 'application/vnd.github+json'),
        // No cache-busting needed: raw.githubusercontent.com caches for ~5 minutes, far under our TTL.
        // Not there (yet): nobody is linked. Any other failure keeps the last good answer.
        this.#fetch(`https://raw.githubusercontent.com/${REPO}/master/contributors.json`, 'application/json', []),
      ]);
      const intraOf = new Map<string, string>();
      for (const e of Array.isArray(links) ? links : []) {
        const github = typeof e?.github === 'string' ? e.github : '';
        const intra = typeof e?.intra === 'string' ? e.intra.toLowerCase() : '';
        if (GITHUB_LOGIN.test(github) && INTRA_LOGIN.test(intra)) intraOf.set(github.toLowerCase(), intra);
      }
      const list: Contributor[] = [];
      for (const p of (Array.isArray(people) ? people : []) as GhContributor[]) {
        if (typeof p.login !== 'string' || !GITHUB_LOGIN.test(p.login) || p.type !== 'User') continue;
        const avatar = typeof p.avatar_url === 'string' && p.avatar_url.startsWith('https://avatars.githubusercontent.com/') ? p.avatar_url : '';
        if (!avatar) continue;
        const intra = intraOf.get(p.login.toLowerCase());
        list.push({ github: p.login, avatar, commits: Number(p.contributions) || 0, ...(intra && { intra }) });
      }
      list.sort((a, b) => b.commits - a.commits);
      this.#list = list;
      this.#linked = new Set(list.flatMap((c) => (c.intra ? [c.intra] : [])));
      this.#nextAt = Date.now() + TTL;
    } catch (e) {
      console.error('contributors:', e instanceof Error ? e.message : e);
      this.#nextAt = Date.now() + RETRY;
    }
  }

  async #fresh() {
    if (Date.now() < this.#nextAt) return;
    this.#loading ??= this.#load().finally(() => (this.#loading = undefined));
    // With something cached, answer with it and refresh behind; the first load is waited for.
    if (!this.#list.length) await this.#loading;
  }

  async list(): Promise<Contributor[]> {
    await this.#fresh();
    return this.#list;
  }

  async has(login: string): Promise<boolean> {
    await this.#fresh();
    return this.#linked.has(login.toLowerCase());
  }
}

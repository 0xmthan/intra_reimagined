// ---------- student photos for /friends ----------
// 42's CDN only serves photos to a 42 session or token, so the /friends page (our own domain, often
// a phone with no intra login) gets them through here. Only links we signed are served, and only
// signed-in users get those: this is not an open mirror of 42's photos.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';
import { DAY, send } from '../http/respond.ts';

const CDN = 'https://cdn.intra.42.fr';
const PHOTO_PATH = /^\/users\/[a-f0-9]{32}\/[a-z0-9_.-]{1,80}\.(jpe?g|png|gif|webp)$/i;

export class PhotoProxy {
  readonly #api: FtApi;
  readonly #secret: string;
  readonly #cache = new TtlCache<{ type: string; data: Buffer }>(400);

  constructor(api: FtApi, secret: string) {
    this.#api = api;
    this.#secret = secret;
  }

  #sig(path: string) {
    return createHmac('sha256', this.#secret).update(`photo:${path}`).digest('base64url').slice(0, 22);
  }

  /** A 42 CDN photo URL as a signed link to /photo, or undefined if it isn't one. */
  link(url: string | undefined): string | undefined {
    if (!url?.startsWith(`${CDN}/`)) return undefined;
    const path = url.slice(CDN.length);
    return PHOTO_PATH.test(path) ? `/photo?${new URLSearchParams({ p: path, s: this.#sig(path) })}` : undefined;
  }

  async serve(url: URL, res: ServerResponse) {
    const path = url.searchParams.get('p') ?? '';
    const sig = Buffer.from(url.searchParams.get('s') ?? '');
    const want = Buffer.from(this.#sig(path));
    if (!PHOTO_PATH.test(path) || sig.length !== want.length || !timingSafeEqual(sig, want)) return send(res, 403, { error: 'forbidden' });
    try {
      let img = this.#cache.get(path);
      if (!img) {
        img = await this.#api.image(`${CDN}${path}`);
        if (!/^image\/(jpeg|png|gif|webp)$/.test(img.type)) return send(res, 502, { error: 'not an image' });
        this.#cache.set(path, img, DAY);
      }
      res.writeHead(200, { 'Content-Type': img.type, 'Content-Length': String(img.data.length), 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      res.end(img.data);
    } catch (e) {
      console.error(e);
      send(res, 502, { error: 'photo unavailable' });
    }
  }
}

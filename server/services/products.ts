// Every campus's shop, for the shop window's "Other campuses" (src/pages/shop.ts): the campuses from
// /v2/campus, then each one's /v2/campus/:id/products. About 60–80 calls a pass, so it runs in the
// background about once a day, at a random time; kept in Postgres so a restart starts from the last
// pass. Callers only ever read what's stored (a campus that fails keeps its previous products).
import type { FtApi } from '../lib/ft-api.ts';
import type { Db } from '../db/db.ts';

const PER_PAGE = 100;
const MAX_PAGES = 5; // 500 products per campus
const DAY_MS = 86_400_000;
const CDN = 'https://cdn.intra.42.fr/';

export interface ShopProduct {
  id: number;
  name: string;
  description: string;
  price: number;
  image: string | null; // on 42's CDN
}

export interface CampusShop {
  id: number;
  name: string;
  country: string;
  products: ShopProduct[];
}

interface ApiCampus {
  id: number;
  name: string;
  country: string | null;
  active: boolean;
}

interface ApiProduct {
  id: number;
  name: string;
  description: string | null;
  price: number;
  image?: { url?: string | null } | null;
}

/** "/uploads/product/image/…" → the CDN address intra's shop uses for it. */
const imageUrl = (path: string | null | undefined) =>
  typeof path === 'string' && path.startsWith('/uploads/') ? CDN + path.slice('/uploads/'.length) : null;

export class CampusShops {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #shops = new Map<number, CampusShop>();
  #refreshedAt = 0;
  #loaded?: Promise<void>;
  #running?: Promise<void>;

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  /** Reads the last pass from Postgres, then refreshes now if it's over two days old, and daily after. */
  start() {
    this.#loaded = (async () => {
      const stored = await this.#db?.getCampusShops().catch((e) => (console.error('campus shops not read', e), undefined));
      for (const s of stored ?? []) {
        this.#shops.set(s.shop.id, s.shop);
        this.#refreshedAt = Math.max(this.#refreshedAt, s.refreshedAt.getTime());
      }
    })();
    void this.#loaded.then(() => {
      if (Date.now() - this.#refreshedAt > 2 * DAY_MS) void this.#refresh();
      this.#schedule();
    });
  }

  /** The next pass in 20–28 hours, so it drifts around the clock. */
  #schedule() {
    const wait = DAY_MS * (0.83 + Math.random() / 3);
    setTimeout(() => void this.#refresh().finally(() => this.#schedule()), wait).unref();
  }

  #refresh(): Promise<void> {
    this.#running ??= (async () => {
      try {
        const campuses: ApiCampus[] = [];
        for (let page = 1; page <= 3; page++) {
          const batch = await this.#api.get<ApiCampus[]>(`/v2/campus?per_page=${PER_PAGE}&page=${page}`);
          campuses.push(...batch);
          if (batch.length < PER_PAGE) break;
        }
        let ok = 0;
        for (const c of campuses.filter((c) => c.active).sort((a, b) => a.id - b.id)) {
          try {
            const products: ShopProduct[] = [];
            for (let page = 1; page <= MAX_PAGES; page++) {
              const batch = await this.#api.get<ApiProduct[]>(`/v2/campus/${c.id}/products?per_page=${PER_PAGE}&page=${page}&sort=price`);
              for (const p of batch) {
                products.push({
                  id: p.id,
                  name: p.name.trim(),
                  description: (p.description ?? '').replace(/\r/g, '').trim(),
                  price: p.price,
                  image: imageUrl(p.image?.url),
                });
              }
              if (batch.length < PER_PAGE) break;
            }
            const shop: CampusShop = { id: c.id, name: c.name, country: c.country ?? '', products };
            this.#shops.set(c.id, shop);
            await this.#db?.saveCampusShop(shop).catch((e) => console.error('campus shop not saved', c.id, e));
            ok++;
          } catch (e) {
            console.error('campus shop refresh failed', c.id, e);
          }
        }
        this.#refreshedAt = Date.now();
        console.log(`campus shops refreshed: ${ok}/${campuses.length}`);
      } catch (e) {
        console.error('campus shops refresh failed', e);
      }
    })().finally(() => (this.#running = undefined));
    return this.#running;
  }

  /**
   * Every campus with products but `except` (the viewer's own), by campus id. Undefined while the
   * very first pass hasn't stored anything yet.
   */
  async list(except: number | null): Promise<{ refreshedAt: number; campuses: CampusShop[] } | undefined> {
    await this.#loaded;
    if (!this.#shops.size) {
      void this.#refresh();
      return undefined;
    }
    const campuses = [...this.#shops.values()].filter((s) => s.id !== except && s.products.length).sort((a, b) => a.id - b.id);
    return { refreshedAt: this.#refreshedAt, campuses };
  }
}

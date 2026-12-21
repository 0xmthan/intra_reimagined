// Each campus's time zone (/v2/campus/:id), so a student's days start at midnight where they study.
// They practically never change: memory → Postgres → 42 API, asked again after a server restart at most.
import type { FtApi } from '../lib/ft-api.ts';
import type { Db } from '../db/db.ts';
import { isTimeZone } from '../lib/zone-days.ts';

const DEFAULT = 'Europe/Paris'; // no campus, or one without a valid zone: 42's own

export class CampusZones {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #zones = new Map<number, Promise<string>>();

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  get(campusId: number | null): Promise<string> {
    if (campusId === null) return Promise.resolve(DEFAULT);
    let zone = this.#zones.get(campusId);
    if (!zone) {
      zone = this.#load(campusId);
      this.#zones.set(campusId, zone);
      zone.catch(() => this.#zones.delete(campusId)); // asked again next time
    }
    return zone;
  }

  async #load(campusId: number): Promise<string> {
    const stored = await this.#db?.getCampusZone(campusId);
    if (isTimeZone(stored)) return stored;
    const { time_zone } = await this.#api.get<{ time_zone?: unknown }>(`/v2/campus/${campusId}`);
    if (!isTimeZone(time_zone)) {
      console.warn(`campus ${campusId}: no usable time zone (${String(time_zone)}), using ${DEFAULT}`);
      return DEFAULT;
    }
    await this.#db?.saveCampusZone(campusId, time_zone);
    return time_zone;
  }
}

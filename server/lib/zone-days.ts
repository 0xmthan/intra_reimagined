// Splits sessions into calendar days of a time zone (logtime.ts), clock changes included: a day starts at
// the first moment of its date there, which isn't always 00:00 nor 24 hours after the one before.
const DAY = 86_400_000;

export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** ms to add to a UTC time to read it as the zone's wall clock. */
function offsets(zone: string) {
  const format = new Intl.DateTimeFormat('en', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const known = new Map<number, number>();
  return (at: number) => {
    let offset = known.get(at);
    if (offset === undefined) {
      const p = Object.fromEntries(format.formatToParts(at).map((x) => [x.type, Number(x.value)]));
      offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
      known.set(at, offset);
    }
    return offset;
  };
}

const isoDay = (wall: number) => new Date(wall).toISOString().slice(0, 10);

/**
 * Seconds per day ("2026-12-21" → 18000; days without any are left out) for sessions [start, end] in ms,
 * oldest first, up to `now`, and which day `now` is there.
 */
export function secondsPerDay(sessions: [number, number][], zone: string, now: number): { today: string; days: Record<string, number> } {
  const offsetAt = offsets(zone);
  const dayOf = (at: number) => isoDay(at + offsetAt(at));
  /** When the date that is `date` (its midnight, as if in UTC) starts in the zone. */
  const startOf = (date: number) => {
    const [before, after] = [date - offsetAt(date - DAY), date - offsetAt(date + DAY)];
    if (before === after) return before;
    // The clocks change around then: the earlier of the two that is on that date already.
    return [Math.min(before, after), Math.max(before, after)].find((at) => dayOf(at) === isoDay(date)) ?? Math.max(before, after);
  };

  const ms = new Map<number, number>();
  for (const [start, stop] of sessions) {
    const end = Math.min(stop, now);
    let date = Date.parse(dayOf(start));
    for (let at = start; at < end; date += DAY) {
      const next = Math.min(startOf(date + DAY), end);
      ms.set(date, (ms.get(date) ?? 0) + Math.max(0, next - at));
      at = Math.max(at, next);
    }
  }
  const days = [...ms].sort((a, b) => a[0] - b[0]).map(([date, t]) => [isoDay(date), Math.round(t / 1000)]);
  return { today: dayOf(now), days: Object.fromEntries(days) };
}

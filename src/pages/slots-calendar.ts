// What our Manage slots window shows: your week, drawn by us, on intra's slot endpoints (the ones its
// own calendar uses). Drag on a day to open a slot, drag a slot to move it, its bottom edge to resize
// it, × to remove it. On a touch screen a drag scrolls, so a tap proposes an hour to confirm.
import { post } from '../core/intra-post';
import { el } from '../profile/cards/achievements';

const MIN = 60_000;
const DAY_MIN = 1440;
const SNAP = 15; // minutes, as intra's calendar
const HOUR_PX = 44;
const px = (min: number) => (min / 60) * HOUR_PX;

type Raw = { id?: number | string; ids?: string; start: string; end: string; className?: string | string[]; title?: string };
type Entry = { id: string; ids: string; start: Date; end: Date; kind: 'open' | 'booked' | 'closed'; title: string };

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const at = (day: Date, min: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min);
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

async function loadWeek(from: Date): Promise<Entry[]> {
  const q = new URLSearchParams({ start: new Date(+from - 120 * MIN).toISOString(), end: new Date(+addDays(from, 7) + 120 * MIN).toISOString() });
  const get = async (path: string) => {
    const res = await fetch(`${path}?${q}`, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`intra ${res.status}`);
    return res.json() as Promise<unknown>;
  };
  const [slots, closed] = await Promise.all([
    get('/slots.json') as Promise<Raw[]>,
    (get('/slots/unavailable.json') as Promise<{ data?: Raw[] }>).then((r) => r.data ?? [], () => []), // only shading
  ]);
  const entry = (r: Raw, kind: Entry['kind']): Entry => ({
    id: String(r.id ?? ''),
    ids: r.ids ?? String(r.id ?? ''),
    start: new Date(r.start),
    end: new Date(r.end),
    kind,
    title: r.title ?? '',
  });
  return [...closed.map((r) => entry(r, 'closed')), ...slots.map((r) => entry(r, String(r.className ?? '').includes('reserved') ? 'booked' : 'open'))];
}

export async function renderSlotsCalendar(body: HTMLElement) {
  let week = monday(new Date());
  let entries: Entry[] = await loadWeek(week);
  let busy = false;
  let asked = 0; // the last week asked for: an older answer that comes late is dropped

  const root = el('div', 'ir-cal');
  const title = el('h3', 'ir-cal-title');
  const button = (label: string, name: string, go: () => void) => {
    const b = el('button', 'ir-cal-btn', label);
    b.type = 'button';
    b.setAttribute('aria-label', name);
    b.addEventListener('click', go);
    return b;
  };
  const today = button('Today', 'This week', () => void move(monday(new Date())));
  const bar = el('div', 'ir-cal-bar');
  bar.append(title, today, button('‹', 'Previous week', () => void move(addDays(week, -7))), button('›', 'Next week', () => void move(addDays(week, 7))));
  const hint = el('div', 'ir-slots-bar');
  const keys = el('div', 'ir-slots-keys');
  for (const [cls, label] of [['open', 'Open'], ['booked', 'Booked'], ['closed', 'Unavailable']]) keys.append(el('span', `ir-key ${cls}`, label));
  hint.append(
    el('p', '', matchMedia('(pointer: coarse)').matches
      ? 'Tap a time to open a slot there. Drag its bottom edge to resize it, × to remove it.'
      : 'Drag on the calendar to open a slot. Drag a slot to move it, its bottom edge to resize it, × to remove it.'),
    keys,
  );
  const message = el('p', 'ir-cal-message');
  message.setAttribute('role', 'status');
  const scroller = el('div', 'ir-cal-scroll');
  root.append(bar, hint, message, scroller);
  body.append(root);

  let messageTimer: ReturnType<typeof setTimeout> | undefined;
  const say = (text: string) => {
    message.textContent = text;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => (message.textContent = ''), 6000);
  };

  async function refresh() {
    const mine = ++asked;
    try {
      const got = await loadWeek(week);
      if (mine === asked) entries = got;
    } catch {
      if (mine === asked) say("Couldn't load your slots. Try again in a moment.");
    }
    if (mine === asked) draw();
  }
  function move(to: Date) {
    week = to;
    entries = [];
    draw();
    return refresh();
  }
  /** Sends a change to intra, then shows what intra has now (its refusals too, in its words). */
  async function change(url: string, data: Record<string, string>) {
    if (busy) return;
    busy = true;
    root.classList.add('busy');
    try {
      await post(url, data);
    } catch (e) {
      say((e as Error).message);
    }
    await refresh();
    busy = false;
    root.classList.remove('busy');
  }
  const create = (start: Date, end: Date) => change('/slots.json', { 'slot[begin_at]': start.toISOString(), 'slot[end_at]': end.toISOString() });
  const url = (e: Entry) => `/slots/${encodeURIComponent(e.id)}.json`;
  const update = (e: Entry, start: Date, end: Date) =>
    change(url(e), { ids: e.ids, _method: 'put', 'slot[begin_at]': start.toISOString(), 'slot[end_at]': end.toISOString() });
  const remove = (e: Entry) => change(url(e), { ids: e.ids, _method: 'delete', confirm: 'false' });

  /** The part of an entry that falls on `day`, in minutes from midnight. */
  const partOn = (e: Entry, day: Date) => {
    const next = addDays(day, 1);
    if (+e.end <= +day || +e.start >= +next) return undefined;
    return { from: +e.start < +day ? 0 : minutesOf(e.start), to: +e.end >= +next ? DAY_MIN : minutesOf(e.end) };
  };
  const place = (b: HTMLElement, from: number, to: number) => {
    b.style.top = `${px(from)}px`;
    b.style.height = `${Math.max(px(to - from), 10)}px`;
  };
  const label = (day: Date, from: number, to: number) => `${clock(at(day, from))} – ${clock(at(day, to))}`;

  /** Follows the pointer until it's let go; `done` gets whether it moved. Escape or a scroll drops it. */
  function follow(e: PointerEvent, on: HTMLElement, moved: (e: PointerEvent) => void, done: (did: boolean) => void) {
    e.preventDefault();
    e.stopPropagation();
    const stop = new AbortController();
    const o = { signal: stop.signal };
    let did = false;
    on.setPointerCapture(e.pointerId);
    const end = (ok: boolean) => {
      stop.abort();
      done(ok && did);
    };
    on.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId || (!did && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4)) return;
      did = true;
      moved(m);
    }, o);
    on.addEventListener('pointerup', () => end(true), o);
    on.addEventListener('pointercancel', () => end(false), o);
  }

  function draw() {
    const top = scroller.scrollTop;
    const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    const now = new Date();
    const last = days[6];
    const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short' });
    title.textContent = `${week.getDate()}${month(week) === month(last) ? '' : ` ${month(week)}`} – ${last.getDate()} ${month(last)} ${last.getFullYear()}`;
    today.disabled = +week === +monday(now);

    const head = el('div', 'ir-cal-head');
    const grid = el('div', 'ir-cal-grid');
    const hours = el('div', 'ir-cal-hours');
    for (let h = 1; h < 24; h++) {
      const s = el('span', '', `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);
      s.style.top = `${px(h * 60)}px`;
      hours.append(s);
    }
    head.append(el('span'));
    grid.append(hours);
    const columns = days.map((day) => {
      const isToday = +day === +addDays(now, 0);
      const h = el('div', `ir-cal-day${isToday ? ' ir-today' : ''}`);
      h.append(el('span', 'ir-dname', day.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase()), el('span', 'ir-dnum', String(day.getDate())));
      head.append(h);
      const col = el('div', `ir-cal-col${isToday ? ' today' : +day < +now ? ' past' : ''}`);
      col.style.height = `${px(DAY_MIN)}px`;
      if (isToday) {
        const line = el('div', 'ir-now');
        line.style.top = `${px(minutesOf(now))}px`;
        col.append(line);
      }
      grid.append(col);
      return col;
    });
    /** Where the pointer is: the day's index and the minute, not snapped. */
    const where = (e: PointerEvent) => {
      const r = columns.map((c) => c.getBoundingClientRect());
      const i = r.findIndex((c) => e.clientX < c.right);
      return { day: i < 0 ? 6 : i, min: clamp(((e.clientY - r[0].top) / HOUR_PX) * 60, 0, DAY_MIN) };
    };

    days.forEach((day, i) => {
      const col = columns[i];
      for (const e of entries) {
        const part = partOn(e, day);
        if (!part) continue;
        const b = el('div', `ir-cal-slot ${e.kind}`);
        place(b, part.from, part.to);
        col.append(b);
        if (e.kind === 'closed') continue;
        const time = el('b', '', `${clock(e.start)} – ${clock(e.end)}`);
        b.append(time);
        if (e.title) b.append(el('span', '', e.title));
        if (e.kind !== 'open') continue;
        const x = el('button', 'ir-cal-x', '×');
        x.type = 'button';
        x.setAttribute('aria-label', `Remove the slot ${time.textContent}`);
        x.addEventListener('pointerdown', (p) => p.stopPropagation());
        x.addEventListener('click', () => void remove(e));
        b.append(x);
        if (+e.start < +day || +e.end > +addDays(day, 1)) continue; // runs past midnight: only × here
        const length = part.to - part.from;
        const handle = el('i', 'ir-cal-resize');
        b.append(handle);
        handle.addEventListener('pointerdown', (p) => {
          if (p.button !== 0 || busy) return;
          let to = part.to;
          follow(p, handle, (m) => {
            to = clamp(Math.round(where(m).min / SNAP) * SNAP, part.from + SNAP, DAY_MIN);
            place(b, part.from, to);
            time.textContent = label(day, part.from, to);
          }, (did) => (did && to !== part.to ? void update(e, e.start, at(day, to)) : draw()));
        });
        b.addEventListener('pointerdown', (p) => {
          if (p.button !== 0 || p.pointerType === 'touch' || busy) return;
          const grab = where(p).min - part.from;
          let from = part.from;
          let on = i;
          follow(p, b, (m) => {
            const w = where(m);
            on = w.day;
            from = clamp(Math.round((w.min - grab) / SNAP) * SNAP, 0, DAY_MIN - length);
            // Moved with a transform, not into the other column: that would let go of the pointer.
            place(b, from, from + length);
            b.style.transform = `translateX(${columns[on].offsetLeft - col.offsetLeft}px)`;
            b.classList.add('moving');
            time.textContent = label(days[on], from, from + length);
          }, (did) => (did && (on !== i || from !== part.from) ? void update(e, at(days[on], from), at(days[on], from + length)) : draw()));
        });
      }

      const onEmpty = (t: EventTarget | null) => t === col || (t instanceof Element && t.matches('.closed, .ir-now'));
      col.addEventListener('pointerdown', (p) => {
        if (p.button !== 0 || p.pointerType === 'touch' || busy || !onEmpty(p.target)) return;
        const start = Math.floor(where(p).min / SNAP) * SNAP;
        let from = start;
        let to = start;
        const draft = el('div', 'ir-cal-slot draft');
        const time = el('b');
        draft.append(time);
        follow(p, col, (m) => {
          const min = where(m).min;
          [from, to] = min >= start ? [start, clamp(Math.ceil(min / SNAP) * SNAP, start + SNAP, DAY_MIN)] : [Math.floor(min / SNAP) * SNAP, start + SNAP];
          to = Math.min(to, DAY_MIN);
          place(draft, from, to);
          time.textContent = label(day, from, to);
          if (!draft.isConnected) col.append(draft);
        }, (did) => {
          if (did && to > from) void create(at(day, from), at(day, to));
          else draft.remove();
        });
      });
      col.addEventListener('click', (c) => {
        if ((c as PointerEvent).pointerType !== 'touch' || busy || !onEmpty(c.target)) return;
        grid.querySelector('.draft')?.remove();
        const from = clamp(Math.floor(where(c as PointerEvent).min / 30) * 30, 0, DAY_MIN - 60);
        const draft = el('div', 'ir-cal-slot draft');
        place(draft, from, from + 60);
        const ok = el('button', 'ir-cal-ok', 'Open');
        ok.type = 'button';
        ok.addEventListener('click', () => void create(at(day, from), at(day, from + 60)));
        draft.append(el('b', '', clock(at(day, from))), ok);
        col.append(draft);
      });
    });
    scroller.replaceChildren(head, grid);
    scroller.scrollTop = top;
  }

  draw();
  scroller.scrollTop = Math.max(0, px(minutesOf(new Date()) - 60)); // an hour before now
  const timer = setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    const line = scroller.querySelector<HTMLElement>('.ir-now');
    if (line) line.style.top = `${px(minutesOf(new Date()))}px`;
  }, MIN);
}

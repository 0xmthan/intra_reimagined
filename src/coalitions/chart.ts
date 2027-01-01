// The Coalitions page's score chart: lines (the total, going up when the points came) or columns (per week),
// with the numbers of the day or week under the pointer.
import { setHTML } from '../core/html';
import type { Series } from './model';

export type Mode = 'total' | 'week';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('en-US');

/** A round number that cuts `max` into at most 5 or so. */
function stepOf(max: number) {
  const ten = 10 ** Math.floor(Math.log10(Math.max(1, max / 5)));
  return Math.max(1, [1, 2, 2.5, 5, 10].map((x) => x * ten).find((s) => max / s <= 5.5) ?? 10 * ten);
}

export function chart(el: HTMLElement, all: Series[], mode: Mode, days: number, date: (day: number) => string) {
  el.onpointermove = el.onpointerleave = null;
  const W = el.clientWidth;
  const H = el.clientHeight;
  if (!W || !H) return;
  const lines = mode === 'total';
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => i * 7);
  const values = all.map((s) => (lines ? s.total : weeks.map((w) => s.days.slice(w, w + 7).reduce((a, v) => a + v, 0))));
  const [left, right, top, bottom] = [52, lines ? 104 : 8, 10, 28];
  const step = stepOf(Math.max(1, ...values.flat()));
  const max = Math.ceil(Math.max(1, ...values.flat()) / step) * step;
  const min = Math.min(0, Math.floor(Math.min(0, ...values.flat()) / step) * step);
  const y = (v: number) => top + ((H - top - bottom) * (max - v)) / (max - min);
  const now = all[0]?.steps.at(-1)?.[0] ?? days; // the lines end at this moment, not at midnight
  const slot = lines ? (W - left - right) / Math.max(0.1, now) : (W - left - right) / weeks.length;
  const x = (i: number) => left + slot * (lines ? i : i + 0.5);
  let svg = '';
  for (let v = min; v <= max; v += step)
    svg += `<line class="grid" x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  const every = Math.max(1, Math.ceil(weeks.length / Math.max(1, (W - left - right) / 80))); // as many dates as fit
  weeks.forEach((d, i) => {
    if (i % every === 0) svg += `<text x="${x(lines ? d : i)}" y="${H - 6}" text-anchor="middle">${date(d)}</text>`;
  });
  if (lines) {
    const ends = all.map((s, i) => ({ s, y: y(values[i][days - 1]) + 4 })).sort((a, b) => a.y - b.y);
    all.forEach((s, i) => {
      svg += `<path d="M${left} ${y(0)}${s.steps.map(([d, v]) => `H${x(d).toFixed(1)}V${y(v).toFixed(1)}`).join('')}" fill="none" style="stroke:${s.color}" stroke-width="2"${s.dashed ? ' stroke-dasharray="2 5"' : ''} stroke-linejoin="round" stroke-linecap="round"/><circle class="dot" cx="${x(now)}" cy="${y(values[i][days - 1])}" r="4.5" style="fill:${s.color}"/>`;
    });
    ends.forEach((e, i) => {
      if (i) e.y = Math.max(e.y, ends[i - 1].y + 17);
      svg += `<text class="end" x="${W - right + 12}" y="${e.y}">${esc(e.s.name)}</text>`;
    });
    svg += `<rect class="band" y="${top}" height="${H - bottom - top}" visibility="hidden"/>`;
  } else {
    const w = Math.max(2, Math.min(22, (slot - 12) / all.length - 2));
    weeks.forEach((_, k) =>
      all.forEach((s, i) => {
        const h = y(0) - y(values[i][k]);
        const r = Math.min(4, Math.abs(h), w / 2) * Math.sign(h);
        const a = Math.abs(r);
        svg += `<path d="M${x(k) - ((w + 2) * all.length) / 2 + i * (w + 2)} ${y(0)}v${-(h - r)}q0 ${-r} ${a} ${-r}h${w - 2 * a}q${a} 0 ${a} ${r}v${h - r}z" style="fill:${s.color}"/>`;
      }),
    );
  }
  setHTML(el, `<svg role="img" aria-label="Points over time">${svg}</svg><div class="tip" hidden></div>`);
  const tip = el.querySelector<HTMLElement>('.tip')!;
  const band = el.querySelector('.band');
  el.onpointermove = (e) => {
    const at = (e.clientX - el.getBoundingClientRect().left - left) / slot;
    const i = Math.max(0, Math.min((lines ? days : weeks.length) - 1, Math.floor(at)));
    const rows = all.map((s, k) => ({ s, v: values[k][i], day: s.days[i] })).sort((a, b) => b.v - a.v);
    setHTML(tip, `<span>${lines ? date(i) : `Week from ${date(weeks[i])}`}</span>${rows.map(({ s, v, day }) => `<div><i class="sw" style="--c:${s.color}"></i>${esc(s.name)}<b>${fmt(Math.round(v))}</b>${lines ? `<em>${day < 0 ? '−' : '+'}${fmt(Math.round(Math.abs(day)))}</em>` : ''}</div>`).join('')}`);
    tip.hidden = false;
    tip.style.left = `${x(i) > W / 2 ? x(i) - tip.offsetWidth - 14 : x(lines ? i + 1 : i) + 14}px`;
    if (!band) return;
    band.setAttribute('x', String(x(i)));
    band.setAttribute('width', String(x(Math.min(i + 1, now)) - x(i))); // the whole day
    band.setAttribute('visibility', 'visible');
  };
  el.onpointerleave = () => {
    tip.hidden = true;
    band?.setAttribute('visibility', 'hidden');
  };
}

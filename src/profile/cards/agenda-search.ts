// The Agenda card's search field: every event at your campus, past ones too, by name then
// description (server: /v1/events/search, which ranks them). While there's a query, the results take
// the place of intra's list, which stays as it was underneath; clearing the field brings it back.
// The rows copy the markup of intra's, so agenda.css (.ir-agenda) dresses both alike.
import { HAS_API, searchCampusEvents, type EventMatch, type Span } from '../data';
import { openEventPanel } from './logtime-events';

const DEBOUNCE_MS = 200;
const MIN_CHARS = 2;
const PENDING_RETRY_MS = 5000; // while the server loads a campus's events for the first time
const ICON = 'M20 20l-3.5-3.5M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z';
const SVG = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** `text` with the parts that matched in <mark>. */
export function marked(tag: 'span' | 'div', cls: string, text: string, hits: Span[]) {
  const e = el(tag, cls);
  let at = 0;
  for (const [start, end] of hits) {
    e.append(text.slice(at, start), el('mark', '', text.slice(start, end)));
    at = end;
  }
  e.append(text.slice(at));
  return e;
}

const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function row(e: EventMatch) {
  const begin = new Date(e.begin);
  const past = (e.end ?? e.begin) < Date.now();
  const item = el('div', `event-item ir-agenda-link${past ? ' ir-past' : ''}`);
  item.dataset.eventKind = 'event';
  item.dataset.eventCategory = e.kind.toLowerCase();
  item.tabIndex = 0;
  item.setAttribute('role', 'button');

  const left = el('div', 'event-left');
  left.append(el('div', 'date-day', String(begin.getDate())), el('div', 'date-month', begin.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)));
  if (past || begin.getFullYear() !== new Date().getFullYear()) left.append(el('div', 'ir-date-year', String(begin.getFullYear())));

  const main = el('div', 'event-main');
  const top = el('div', 'event-top');
  top.append(el('span', 'event-name ir-agenda-kind', e.kind.replace(/_/g, ' ') || 'event'), marked('span', 'event-subname', e.name, e.nameHits));
  const seats = e.subscribers || e.max ? `${e.subscribers}${e.max ? ` / ${e.max}` : ''} subscribed` : '';
  const bottom = el('div', 'event-bottom');
  for (const t of [`${begin.toLocaleDateString('en-GB', { weekday: 'short' })} ${time(begin)}`, e.location, seats]) if (t) bottom.append(el('div', '', t));
  main.append(top, bottom);
  if (e.snippet) main.append(marked('div', 'ir-agenda-snippet', e.snippet.text, e.snippet.hits));
  item.append(left, main);

  item.addEventListener('click', () => void openEventPanel(e.id));
  item.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    void openEventPanel(e.id);
  });
  return item;
}

/**
 * Searches as `input` is typed in. `show` gets a status line, with the events once they're there
 * (undefined while searching), or null when there's nothing to search for. Call the returned
 * function after changing the field's value from code.
 */
export function liveSearch(input: HTMLInputElement, show: (r: { status: string; events?: EventMatch[] } | null) => void): () => void {
  let timer: number | undefined;
  let asked = 0; // only the latest search's answer is shown

  const search = async (q: string) => {
    const mine = ++asked;
    const found = await searchCampusEvents(q);
    if (mine !== asked) return;
    if (found && found !== 'auth' && found !== 'pending') {
      const { total, events } = found;
      const status =
        !total ? 'No events match'
        : total > events.length ? `Best ${events.length} of ${total} events`
        : `${total} event${total === 1 ? '' : 's'}`;
      return show({ status, events });
    }
    show({
      status:
        found === 'auth' ? 'Log in with 42 to search events'
        : found === 'pending' ? 'Getting your campus’s events for the first time…'
        : 'Couldn’t search the events, try again in a moment',
      events: [],
    });
    if (found === 'pending') timer = window.setTimeout(() => void search(q), PENDING_RETRY_MS);
  };

  const update = () => {
    clearTimeout(timer);
    asked++;
    const q = input.value.trim();
    if (q.length < MIN_CHARS) return show(null);
    show({ status: 'Searching…' });
    timer = window.setTimeout(() => void search(q), DEBOUNCE_MS);
  };
  input.addEventListener('input', update);
  return update;
}

/** Adds the search field above the card's list; returns how to clear it (undefined: no server). */
export function addAgendaSearch(box: HTMLElement): (() => void) | undefined {
  if (!HAS_API) return undefined;
  const field = el('div', 'ir-agenda-search');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICON);
  svg.append(path);
  const input = el('input', '');
  input.type = 'text';
  input.placeholder = 'Search all events, past ones too…';
  input.maxLength = 100;
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Search events');
  const x = el('button', '', '✕');
  x.type = 'button';
  x.hidden = true;
  x.setAttribute('aria-label', 'Clear the search');
  field.append(svg, input, x);

  const results = el('div', 'ir-agenda-results');
  results.hidden = true;
  const status = el('div', 'ir-agenda-day');
  status.setAttribute('role', 'status');
  const rows = el('div', 'ir-agenda-rows');
  results.append(status, rows);

  const title = box.querySelector(':scope > h4');
  if (title) title.after(field);
  else box.prepend(field);
  box.append(results);

  const update = liveSearch(input, (r) => {
    x.hidden = !input.value;
    box.classList.toggle('ir-agenda-searching', !!r);
    if (!r) {
      results.hidden = true;
      rows.replaceChildren();
      return;
    }
    if (r.events || results.hidden) status.textContent = r.status; // the last results stay while typing on
    results.hidden = false;
    if (!r.events) return;
    results.scrollTop = 0;
    rows.replaceChildren(...r.events.map(row));
  });
  const clear = () => {
    if (!input.value) return;
    input.value = '';
    update();
  };

  x.addEventListener('click', () => {
    clear();
    input.focus();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      e.stopPropagation();
      clear();
    }
  });
  // ↓ goes into the results, ↑ and ↓ move between them, ↑ from the first comes back.
  box.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || results.hidden) return;
    const items = [...rows.children] as HTMLElement[];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0 && (document.activeElement !== input || e.key === 'ArrowUp')) return;
    e.preventDefault();
    const next = at + (e.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) input.focus();
    else items[next]?.focus();
  });
  return clear;
}

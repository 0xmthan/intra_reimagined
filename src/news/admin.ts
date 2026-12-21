// The admin panel, for the server's ADMIN_LOGINS: a button with the sidebar's tools opens it in
// a window like Clusters' and Milestones'. Tabs on the left, for now only Announcements: write one (poster, title, text, who it's from,
// who gets it, from when until when), preview it, publish it, and the recent ones with a Delete.
// The button is only a convenience: the server checks every request (server/routes/announcements.ts).
import winCss from '../clusters/clusters.css?inline';
import css from './admin.css?inline';
import { BUTTON_LABEL, CARD_CSS, SOURCE_LABEL, announcementCard, announcementPopup, sourceName } from './announcements';
import { setHTML } from '../core/html';
import { popupOpen } from '../ui/popup';
import {
  BANNER_MAX_BYTES,
  BANNER_TYPES,
  deleteAnnouncement,
  fetchAdminPanel,
  fetchAnnouncements,
  publishAnnouncement,
  uploadPoster,
  type AdminAnnouncement,
  type AdminPanel,
  type NewAnnouncement,
} from '../profile/data';
import { liveSearch, marked } from '../profile/cards/agenda-search';
import { dataUrl, prepareImage } from '../profile/header/image';
import { openEventPanel } from '../profile/cards/logtime-events';
import { settingsUrl } from '../pages/settings';
import { MAXIMIZE_BUTTON, setupWindow } from '../ui/window-frame';

const BUTTON_ID = 'ir-admin-tool';
const HASH = '#admin'; // in the address while it's open: a refresh reopens it, Back closes it
const DAY = 86_400_000;
const POSTER_SIDE = 2000;

const ICON = {
  admin:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5c0 4.6 2.9 8.3 7 10 4.1-1.7 7-5.4 7-10V6l-7-3Z"/><path d="m9.2 12 2 2 3.8-4"/></svg>',
  megaphone:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/></svg>',
  image:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m4 18 5-4.5 3.5 3L16 13l5 4.5"/></svg>',
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function addAdminButton() {
  if (!(await fetchAnnouncements()).admin) return;
  const tools = document.getElementById('ir-side-tools');
  if (!tools || document.getElementById(BUTTON_ID)) return;
  const li = document.createElement('li');
  li.className = 'ir-tool';
  li.id = BUTTON_ID;
  setHTML(li, `<a href="#" aria-label="Admin panel">${ICON.admin}<span class="ir-tool-label">Admin panel</span></a>`);
  li.querySelector('a')!.addEventListener('click', (e) => {
    e.preventDefault();
    openAdmin();
  });
  tools.insertBefore(li, tools.querySelector('.ir-help, .ir-account'));
  const sync = () => (location.hash === HASH ? openAdmin() : closeAdmin());
  window.addEventListener('hashchange', sync);
  sync();
}

/** Kept after closing, so a half-written announcement is still there when it opens again. */
let panel: { host: HTMLElement; root: ShadowRoot; refresh: () => void } | undefined;
let disposeWindow: (() => void) | undefined;
let hashBefore = ''; // put back on closing

// Not location.hash = …: that would fire hashchange, which the settings page listens to as well.
const address = (hash: string) => location.pathname + location.search + hash;

function openAdmin() {
  panel ??= build();
  if (panel.host.isConnected) return;
  hashBefore = location.hash === HASH ? '' : location.hash;
  if (location.hash !== HASH) history.pushState(history.state, '', address(HASH));
  panel.host.dataset.mode = document.documentElement.dataset.irMode ?? 'dark'; // the native pickers' colors
  document.body.append(panel.host);
  document.documentElement.classList.add('ir-scroll-lock');
  disposeWindow = setupWindow(panel.root);
  document.addEventListener('keydown', onKey, true);
  panel.refresh();
}

function closeAdmin() {
  if (!panel?.host.isConnected) return;
  if (location.hash === HASH) history.replaceState(history.state, '', address(hashBefore));
  const { host, root } = panel;
  // Opens at its usual size and place next time, like the other windows.
  if (root.querySelector('.bg.maximized')) root.querySelector<HTMLElement>('.maximize')!.click();
  disposeWindow?.();
  disposeWindow = undefined;
  for (const handle of root.querySelectorAll('.resize-handle')) handle.remove();
  root.querySelector('.window-frame')!.removeAttribute('style');
  host.remove();
  document.documentElement.classList.remove('ir-scroll-lock');
  document.removeEventListener('keydown', onKey, true);
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || popupOpen()) return; // the preview closes first
  e.stopPropagation();
  closeAdmin();
}

/** A time as <input type="datetime-local"> wants it, in local time. */
const localInput = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const when = (at: number) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const parseLogins = (s: string) => [...new Set(s.toLowerCase().split(/[\s,;]+/).filter(Boolean))];

function build() {
  const host = document.createElement('div');
  host.id = 'ir-admin';
  const root = host.attachShadow({ mode: 'open' });
  // Typing here isn't for intra's own keyboard shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
  setHTML(
    root,
    `<style>${winCss}${css}${CARD_CSS}</style>
    <div class="bg">
      <div class="window-frame"><section class="win" role="dialog" aria-label="Admin panel">
        <header>
          <h2>${ICON.admin} <span>Admin panel</span></h2>
          <div class="btns">
            ${MAXIMIZE_BUTTON}
            <button class="btn x" type="button" title="Close (Esc)" aria-label="Close">✕</button>
          </div>
        </header>
        <div class="cols">
          <nav><button type="button" aria-current="page">${ICON.megaphone} Announcements</button></nav>
          <main>
            <form novalidate>
              <h3>New announcement</h3>
              <div class="field">
                <span class="name">Poster <em>optional</em></span>
                <input type="file" name="poster" accept="${BANNER_TYPES.join(',')}" hidden>
                <button type="button" class="poster">${ICON.image}<span>Choose an image, or drop it here</span></button>
                <button type="button" class="link unposter" hidden>Remove the poster</button>
              </div>
              <label class="field"><span class="name">Title</span><input name="title" maxlength="120" autocomplete="off"></label>
              <label class="field"><span class="name">Description <em>Markdown works: **bold**, lists, links</em></span><textarea name="body" rows="6" maxlength="4000"></textarea></label>
              <div class="pair">
                <label class="field"><span class="name">From</span>
                  <select name="source">${Object.entries(SOURCE_LABEL).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
                <label class="field" data-for="from-other"><span class="name">Sender's name</span><input name="sender" maxlength="60" autocomplete="off"></label>
              </div>
              <div class="pair">
                <label class="field"><span class="name">Send to</span>
                  <select name="audience">
                    <option value="everyone">Everyone</option>
                    <option value="coalition">A coalition</option>
                    <option value="only">Only these people</option>
                    <option value="except">Everyone except these people</option>
                  </select></label>
                <label class="field" data-for="to-campus"><span class="name">Campus</span>
                  <select name="campus"><option value="mine">My campus</option><option value="all">All campuses</option></select></label>
                <label class="field" data-for="to-coalition"><span class="name">Which coalition</span><select name="toCoalition"></select></label>
              </div>
              <label class="field" data-for="to-list"><span class="name">Logins <em class="count"></em></span>
                <textarea name="logins" rows="3" spellcheck="false" placeholder="Separated by spaces, commas or new lines"></textarea></label>
              <div class="pair">
                <label class="field"><span class="name">Button <em>optional</em></span>
                  <select name="button"><option value="">No button</option><option value="event">To an intra event</option><option value="link">To a link</option></select></label>
                <label class="field" data-for="button-text"><span class="name">Button text</span><input name="buttonText" maxlength="30" autocomplete="off"></label>
              </div>
              <div class="field" data-for="button-event">
                <label><span class="name">Event</span><input name="eventSearch" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Search your campus's events…"></label>
                <div class="events" hidden><p class="none" role="status"></p><div class="found"></div></div>
                <div class="picked" hidden><span></span><button type="button" class="link">Change</button></div>
              </div>
              <label class="field" data-for="button-link"><span class="name">Link</span><input name="link" type="url" maxlength="1000" autocomplete="off" placeholder="https://"></label>
              <div class="pair">
                <label class="field"><span class="name">Starts</span><input type="datetime-local" name="start"></label>
                <label class="field"><span class="name">Ends</span><input type="datetime-local" name="end"></label>
              </div>
              <p class="suggest" hidden><span></span> <button type="button" class="link">End the announcement then</button></p>
              <label class="check"><input type="checkbox" name="important"><span>Important: also show it once as a popup</span></label>
              <p class="msg" role="status" hidden></p>
              <div class="actions"><button type="button" class="ghost preview">Preview</button><button type="submit" class="primary">Publish</button></div>
            </form>
            <div class="past"><h3>Recent announcements</h3><div class="recent"><p class="none">Loading…</p></div></div>
          </main>
        </div>
      </section></div>
    </div>`,
  );
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const form = $<HTMLFormElement>('form');
  const field = <T = HTMLInputElement>(name: string) => form.elements.namedItem(name) as T;
  const value = (name: string) => field(name).value.trim();
  $('.x').addEventListener('click', closeAdmin);
  $('.bg').addEventListener('mousedown', (e) => e.target === e.currentTarget && closeAdmin());

  // ---------- the form ----------
  let poster: { file: File; preview: string } | undefined;
  const msg = $('.msg');
  const say = (text: string, kind: 'error' | 'ok' = 'error') => {
    msg.textContent = text;
    msg.className = `msg ${kind}`;
    msg.hidden = !text;
    if (text) msg.scrollIntoView({ block: 'nearest' });
  };

  /** The event its button goes to. */
  let event: { id: number; name: string; begin: number } | undefined;

  const sync = () => {
    const button = value('button');
    const source = value('source');
    const audience = value('audience');
    const show: Record<string, boolean> = {
      'from-other': source === 'other',
      'to-campus': audience === 'everyone' || audience === 'except',
      'to-coalition': audience === 'coalition',
      'to-list': audience === 'only' || audience === 'except',
      'button-text': !!button,
      'button-event': button === 'event',
      'button-link': button === 'link',
    };
    field('buttonText').placeholder = button === 'link' ? BUTTON_LABEL.link : BUTTON_LABEL.event;
    // An announcement about an event is over when the event starts.
    const begin = button === 'event' ? event?.begin : undefined;
    $('.suggest').hidden = !begin || begin <= Math.max(Date.now(), new Date(value('start')).getTime()) || value('end') === localInput(begin);
    if (begin) $('.suggest span').textContent = `The event starts ${when(begin)}.`;
    for (const el of root.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = !show[el.dataset.for!];
    const n = parseLogins(value('logins')).length;
    $('.count').textContent = n ? `${n} ${n === 1 ? 'person' : 'people'}` : '';
  };
  const resetTimes = () => {
    field('start').value = localInput(Date.now());
    field('end').value = localInput(Date.now() + 7 * DAY);
  };
  form.addEventListener('input', () => {
    sync();
    say('');
  });
  resetTimes();
  sync();

  $('.suggest button').addEventListener('click', () => {
    if (event) field('end').value = localInput(event.begin);
    sync();
  });
  const eventField = field('eventSearch');
  const pickEvent = (e: typeof event) => {
    event = e;
    $('.picked').hidden = !e;
    eventField.hidden = !!e;
    if (e) $('.picked span').textContent = `${e.name} · ${new Date(e.begin).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    eventField.value = '';
    searched(); // the list goes away
    sync();
  };
  // The same search as the Agenda's.
  const searched = liveSearch(eventField, (r) => {
    $('.events').hidden = !r;
    if (!r) return $('.found').replaceChildren();
    $('.events .none').textContent = r.status;
    if (!r.events) return;
    $('.found').replaceChildren(
      ...r.events.map((e) => {
        const b = document.createElement('button');
        b.type = 'button';
        const at = new Date(e.begin).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const info = document.createElement('small');
        info.textContent = [at, e.kind.replace(/_/g, ' '), e.location].filter(Boolean).join(' · ') + (e.begin < Date.now() ? ' · already started' : '');
        b.append(marked('span', '', e.name, e.nameHits), info);
        b.addEventListener('click', () => pickEvent(e));
        return b;
      }),
    );
  });
  eventField.addEventListener('keydown', (e) => e.key === 'Enter' && e.preventDefault()); // doesn't publish
  $('.picked button').addEventListener('click', () => {
    pickEvent(undefined);
    eventField.focus();
  });

  const setPoster = async (file: File | undefined) => {
    say('');
    if (file && !BANNER_TYPES.includes(file.type)) return say('The poster has to be a PNG, JPEG, GIF or WebP image.');
    try {
      const ready = file && (await prepareImage(file, POSTER_SIDE));
      if (ready && ready.size > BANNER_MAX_BYTES) return say('The poster can be up to 10 MB.');
      poster = ready && { file: ready, preview: await dataUrl(ready) };
    } catch {
      return say("That image can't be read. Try another one.");
    }
    setHTML($('.poster'), poster ? `<img alt="The poster" src="${esc(poster.preview)}">` : `${ICON.image}<span>Choose an image, or drop it here</span>`);
    $('.unposter').hidden = !poster;
  };
  const pick = field('poster');
  $('.poster').addEventListener('click', () => pick.click());
  pick.addEventListener('change', () => {
    const file = pick.files?.[0];
    if (file) void setPoster(file);
    pick.value = ''; // picking the same file again counts too
  });
  $('.unposter').addEventListener('click', () => void setPoster(undefined));
  // Anywhere in the window, so a near miss doesn't make the browser open the image instead.
  $('.bg').addEventListener('dragover', (e) => e.preventDefault());
  $('.bg').addEventListener('drop', (e) => {
    e.preventDefault();
    const file = (e as DragEvent).dataTransfer?.files[0];
    if (file) void setPoster(file);
  });

  /** What the form says, or undefined after telling what's missing. The server checks it all again. */
  const read = (): NewAnnouncement | undefined => {
    const button = value('button');
    const source = value('source') as NewAnnouncement['source'];
    const audience = value('audience') as NewAnnouncement['audience'];
    const a: NewAnnouncement = {
      source,
      sourceName: source === 'other' ? value('sender') : null,
      title: value('title'),
      body: value('body'),
      image: null,
      eventId: button === 'event' ? (event?.id ?? null) : null,
      link: button === 'link' ? value('link') : null,
      buttonText: (button && value('buttonText')) || null,
      important: field('important').checked,
      audience,
      allCampuses: value('campus') === 'all',
      logins: audience === 'only' || audience === 'except' ? parseLogins(value('logins')) : [],
      coalition: audience === 'coalition' ? value('toCoalition') : null,
      startsAt: new Date(value('start')).getTime(),
      endsAt: new Date(value('end')).getTime(),
    };
    const wrong =
      !a.title ? 'Give it a title.'
      : !a.body ? 'Write a description.'
      : a.sourceName === '' ? "Write the sender's name."
      : a.coalition === '' ? 'Pick the coalition that gets it.'
      : (audience === 'only' || audience === 'except') && !a.logins.length ? 'Add at least one login to the list.'
      : button === 'event' && !a.eventId ? 'Pick the event the button goes to.'
      : a.link !== null && !/^https?:\/\/[^\s/]+/i.test(a.link) ? "The button's link has to be a full address, like https://example.com."
      : Number.isNaN(a.startsAt) || Number.isNaN(a.endsAt) ? 'Pick when it starts and ends.'
      : a.endsAt <= Math.max(a.startsAt, Date.now()) ? 'It has to end after it starts, and in the future.'
      : '';
    say(wrong);
    return wrong ? undefined : a;
  };

  $('.preview').addEventListener('click', async () => {
    const a = read();
    if (!a) return;
    const image = poster?.preview;
    const result = await announcementPopup({ ...a, image: image ?? null }, settingsUrl());
    if (result === 'note') window.open(settingsUrl(), '_blank', 'noopener'); // the draft stays here
    if (result === 'action' && a.eventId) {
      closeAdmin(); // it's over the event's panel; the draft is kept
      void openEventPanel(a.eventId, image);
    }
  });

  const publish = $<HTMLButtonElement>('.primary');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = read();
    if (!a || publish.disabled) return;
    publish.disabled = true;
    publish.textContent = 'Publishing…';
    try {
      if (poster) {
        const up = await uploadPoster(poster.file);
        if ('error' in up) return say(up.error);
        a.image = up.image;
      }
      const r = await publishAnnouncement(a);
      if ('error' in r) return say(r.error);
      form.reset();
      pickEvent(undefined);
      await setPoster(undefined);
      resetTimes();
      sync();
      say(a.startsAt > Date.now() ? `Scheduled for ${when(a.startsAt)}.` : 'Published.', 'ok');
      void refresh();
    } finally {
      publish.disabled = false;
      publish.textContent = 'Publish';
    }
  });

  // ---------- coalitions and recent ones, from the server ----------
  let retry: ReturnType<typeof setTimeout> | undefined;
  const fillCoalitions = (list: AdminPanel['coalitions']) => {
    const select = field<HTMLSelectElement>('toCoalition');
    const had = select.value;
    setHTML(select, list?.length
      ? `<option value="">Pick one</option>${list.map((c) => `<option value="${esc(c.name)}">${esc(c.name)} (${c.members})</option>`).join('')}`
      : `<option value="">${list ? 'None at your campus' : 'Loading, give it a minute…'}</option>`);
    if (list?.some((c) => c.name === had)) select.value = had;
  };
  const refresh = async () => {
    clearTimeout(retry);
    const data = await fetchAdminPanel();
    if (!data) {
      if (!root.querySelector('.recent .row')) setHTML($('.recent'), `<p class="none">Couldn't load them. Close the panel and open it again.</p>`);
      return;
    }
    fillCoalitions(data.coalitions);
    $('.recent').replaceChildren(...data.announcements.map((a) => row(a, refresh, say)));
    if (!data.announcements.length) setHTML($('.recent'), '<p class="none">Nothing published yet.</p>');
    // The campus's coalitions load in the background the first time.
    if (!data.coalitions && data.campusId !== null) retry = setTimeout(() => host.isConnected && void refresh(), 15_000);
  };
  fillCoalitions(null);
  return { host, root, refresh: () => void refresh() };
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
function sentTo(a: AdminAnnouncement) {
  const everyone = a.allCampuses ? 'Everyone, all campuses' : 'Everyone at my campus';
  switch (a.audience) {
    case 'everyone': return everyone;
    case 'except': return `${everyone}, except ${people(a.logins.length)}`;
    case 'only': return `Only ${people(a.logins.length)}`;
    case 'coalition': return a.coalition ?? '';
  }
}

/** A recent announcement: a line that unfolds into the whole thing. */
function row(a: AdminAnnouncement, refresh: () => void, say: (text: string) => void) {
  const now = Date.now();
  const state = a.endsAt <= now ? 'Ended' : a.startsAt > now ? 'Scheduled' : 'Live';
  const el = document.createElement('details');
  el.className = 'row';
  setHTML(
    el,
    `<summary>
      <span class="state ${state.toLowerCase()}">${state}</span>
      <span class="what"><b>${esc(a.title)}</b><small>${esc(sourceName(a))} → ${esc(sentTo(a))}${a.important ? ' · popup' : ''}<br>${esc(when(a.startsAt))} to ${esc(when(a.endsAt))} · by ${esc(a.author)}</small></span>
      <button type="button" class="ghost del">Delete</button>
    </summary>
    ${a.logins.length ? `<p class="logins">${esc(a.logins.join(', '))}</p>` : ''}`,
  );
  el.append(announcementCard(a));
  const del = el.querySelector<HTMLButtonElement>('.del')!;
  del.addEventListener('click', async (e) => {
    e.preventDefault(); // don't unfold
    if (!del.classList.contains('sure')) {
      del.classList.add('sure');
      del.textContent = 'Sure?';
      setTimeout(() => {
        del.classList.remove('sure');
        del.textContent = 'Delete';
      }, 4000);
      return;
    }
    del.disabled = true;
    const r = await deleteAnnouncement(a.id);
    del.disabled = false;
    if ('error' in r) say(r.error);
    else refresh();
  });
  return el;
}

// Puts made-up students in place of the real ones on an intra page, for our screenshots.
// `makeUp` runs inside the page (scripts/screenshots.mjs sends its source there), so it can't use
// anything from outside itself. It only changes what the open tab shows, and can run again and again:
// whatever the page redraws gets the same made-up person. You get the photo in window.irMyPhoto.

/**
 * Swaps logins, names, photos, the banner, coalition, friends' numbers, announcements and events.
 * With `check`, changes nothing and returns what still shows a real student (kinds, never names).
 */
export const makeUp = (check = false) => {
  const FIRST = 'nova,echo,juno,kiwi,luna,milo,onyx,puma,ruby,sage,tofu,vega,wren,yuzu,zinc,fern,iris,lynx,moka,nori,opal,plum,rook,tide'.split(',');
  const SECOND = 'fox,sky,oak,bit,sun,bay,ice,jet,dot,owl,elm,ray,ash,bee,cub,dew,gem,ivy,lab,map,net,pod'.split(',');
  const NAMES = 'Alex,Sam,Robin,Charlie,Noa,Kim,Jules,Sasha,Andrea,Morgan,Lou,Eden,Remy,Ariel'.split(',');
  const SURNAMES = 'Moon,Rivers,Stone,Vale,Winter,Brook,Hill,Frost,Lane,Marsh,Field,Woods'.split(',');
  const EVENTS = ['Git workshop', 'Intro to Rust', 'Game night', 'Career talk: life after 42', 'Python study group', 'Hackathon kick-off', 'Board games evening', 'Security workshop', 'Open mic', '3D printing basics'];
  const KINDS = ['Workshop', 'Workshop', 'Association', 'Conference', 'Meet up', 'Hackathon'];
  const FOUND = ['Git', 'Security', 'Rust', 'Python', 'Docker']; // search results: "Git workshop", with the word searched for
  const SEATS = ['c1r4s2', 'c2r1s6', 'c1r7s3']; // of the friends shown on campus
  const NEWS = ['Library opening hours', 'Hackathon sign-ups are open'];
  const ME = { login: '0xmthan', name: 'mthan', status: 'one sec.. cooking', coalition: 'Slitherbyte', color: '#22c98b' };
  const WORKING_ON = 'The Answer Protocol'; // shown as your only project in progress
  const BANNER = `radial-gradient(60% 90% at 78% 8%, #1fae8f 0%, transparent 60%), radial-gradient(50% 80% at 30% 0%, #3558b8 0%, transparent 65%),
    radial-gradient(60% 80% at 100% 80%, #6a3fa0 0%, transparent 60%), #0f1a2c`;
  const SNAKE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-linecap="round"><path stroke-width="3.6" d="M16.500 6.500C15 3.800 7.500 3.600 7.500 7.800c0 4.400 9.500 3.400 9.500 8.200 0 4.600-8 4.800-10.500 1.800"/>
    <path stroke-width="1.200" d="M18.300 7.600l1.700 1.400m0 0l1.600-.2m-1.600.2l.1 1.600"/></svg>`;

  // What earlier runs learned: who is real here, and which made-up person each one became.
  const known = (window.irMadeUp ??= { logins: new Set(), numbers: new Map() });
  const number = (key) => (known.numbers.has(key) || known.numbers.set(key, known.numbers.size), known.numbers.get(key));
  const left = [];
  const svg = (s) => `data:image/svg+xml;base64,${btoa(s)}`;

  const roots = [];
  const collect = (root) => {
    roots.push(root);
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) collect(el.shadowRoot);
  };
  collect(document);
  const all = (selector) => roots.flatMap((root) => [...root.querySelectorAll(selector)]);

  const me = document.querySelector('.profile-name .login[data-login]')?.dataset.login;
  const hero = document.querySelector('#ir-hero')?.shadowRoot;
  known.name ??= hero?.querySelector('h1.name')?.textContent.trim();
  if (!me || !known.name) throw new Error("can't tell whose page this is");
  const loginOf = (el) => el?.dataset.login ?? el?.dataset.tooltipLogin;

  known.logins.add(me);
  for (const el of all('[data-login], [data-tooltip-login], a[href*="/users/"]')) {
    const linked = el.getAttribute('href')?.match(/\/users\/([a-z][a-z0-9_-]{2,})(?=$|[/?#])/)?.[1];
    for (const login of [el.dataset.login, el.dataset.tooltipLogin, linked]) if (login) known.logins.add(login);
  }

  const fakeLogin = (login) => {
    if (login === me) return ME.login;
    const n = number(login);
    const pairs = FIRST.length * SECOND.length;
    return FIRST[n % FIRST.length] + SECOND[Math.floor(n / FIRST.length) % SECOND.length] + (n >= pairs ? Math.floor(n / pairs) : '');
  };

  /** A drawn face: the same one for the same `seed`. */
  const face = (seed) => {
    let hash = 7;
    for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const pick = (list, shift) => list[(hash >>> shift) % list.length];
    const back = pick(['#35506b', '#5b4a72', '#3f6b5a', '#7a5a3f', '#6b3f52', '#41617a', '#5a6b3f', '#2f5d62'], 2);
    const skin = pick(['#f1c9a5', '#d9a47a', '#a8724a', '#7b4f32', '#f5d7bd'], 7);
    const hair = pick(['#2b2220', '#5a3a22', '#c08a3e', '#8a3b24', '#3b3b46', '#d9c9a8'], 12);
    const shirt = pick(['#e4e7ea', '#22c98b', '#00babc', '#f2b84b', '#e2685f', '#7f8cf0'], 17);
    const long = (hash >>> 21) % 2 ? `<path d="M25 45a25 27 0 0 1 50 0v28H25z" fill="${hair}"/>` : '';
    return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200"><rect width="100" height="100" fill="${back}"/>${long}
      <path d="M14 104c0-24 16-33 36-33s36 9 36 33z" fill="${shirt}"/><rect x="42" y="58" width="16" height="18" rx="8" fill="${skin}"/>
      <ellipse cx="50" cy="46" rx="18" ry="21" fill="${skin}"/><path d="M30 44c-2-20 9-27 20-27s22 7 20 27c-4-10-9-14-16-15-8 5-18 4-24 15z" fill="${hair}"/></svg>`);
  };

  const photoOf = (person) => (person === ME.login && window.irMyPhoto) || face(person);

  const texts = function* (root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) if (!/^(style|script)$/i.test(node.parentElement?.localName ?? '')) yield node;
  };

  // Logins and your name, wherever they're written.
  for (const root of roots)
    for (const node of texts(root)) {
      const text = node.data
        .split(known.name)
        .join(ME.name)
        .replace(/[a-z][a-z0-9_-]{2,}/gi, (word) => (known.logins.has(word.toLowerCase()) ? fakeLogin(word.toLowerCase()) : word));
      if (text === node.data) continue;
      if (check) left.push('login or name');
      else node.data = text;
    }

  // Photos: every picture from intra's or our server's user folders.
  const isPhoto = (url) => (/\/users?\//.test(url) || /intra\.mthan\.dev|\/v1\//.test(url)) && !/^data:|coalition|achievement|\.svg/.test(url);
  for (const el of all('img, image')) {
    const attr = el.localName === 'img' ? 'src' : 'href';
    const url = el.getAttribute(attr) ?? '';
    if (!isPhoto(url) || el.closest('.coal-flag') || el.id === 'ir-anon') continue;
    if (check) {
      left.push('photo');
      continue;
    }
    const person = loginOf(el.closest('[data-login], [data-tooltip-login]'));
    const mine = el.getRootNode().host?.id === 'ir-hero' || person === me || (!person && el.closest('.main-navbar'));
    el.removeAttribute('srcset');
    el.setAttribute(attr, photoOf(mine ? ME.login : (person ?? url)));
  }
  for (const el of all('.avatar, .user-image, .user-profile-picture, [style*="background-image"]')) {
    const url = getComputedStyle(el).backgroundImage.match(/url\("(.*?)"\)/)?.[1] ?? '';
    if (!isPhoto(url) || el.matches('.cover')) continue;
    if (check) left.push('background photo');
    else el.style.setProperty('background-image', `url("${photoOf(el.matches('.user-image, .user-profile-picture') || el.closest('.center') ? ME.login : url)}")`, 'important');
  }

  // Friends: names, and numbers someone could recognise a person by. The panel also gets a solid
  // background, as Firefox's screenshots leave out the blur behind it.
  const friends = document.querySelector('ir-friends')?.shadowRoot;
  for (const [i, row] of [...(friends?.querySelectorAll('a.row') ?? [])].entries()) {
    if (row.dataset.irMadeUp) continue;
    if (check) {
      left.push('friend');
      continue;
    }
    row.dataset.irMadeUp = '1';
    const name = row.querySelector('.name');
    if (name) name.textContent = `${NAMES[i % NAMES.length]} ${SURNAMES[(i * 5 + 3) % SURNAMES.length]}`;
    let k = 0;
    const between = (from, to) => from + (((i + 3) * 7919 * (++k + 5)) % (to - from));
    for (const node of texts(row)) {
      if (node.parentElement.closest('.name, .top')) continue; // levels and seats: below
      node.data = node.data.replace(/\d[\d,.]*/g, (n) => {
        const value = parseFloat(n.replace(/,/g, ''));
        if (n.includes('.')) return (between(10, 380) / 10).toFixed(1);
        return value > 999 ? between(1000, 1900).toLocaleString('en') : String(value > 99 ? between(100, 990) : between(1, 30));
      });
    }
  }
  if (check) return left;

  // A few of them on campus, and both groups by level, highest first, as friends.ts sorts them.
  const rows = [...(friends?.querySelectorAll('a.row') ?? [])];
  const heading = (text) => Object.assign(document.createElement('h3'), { textContent: text });
  rows.forEach((row, i) => {
    const seat = SEATS[i];
    const rank = seat ? i : i - SEATS.length;
    row.querySelector('.lvl b').textContent = (seat ? [10.84, 6.58, 2.31][rank] : 11.7 / (1 + rank * 0.11)).toFixed(2);
    row.querySelector('.pic').classList.toggle('on', !!seat);
    row.querySelector('.seat')?.remove();
    if (seat) row.querySelector('.top').append(Object.assign(document.createElement('button'), { className: 'seat', textContent: seat }));
    if (seat) row.querySelector('.hours [title^="Last logged in"]')?.remove();
    // The last one on campus, at a low level, is close to the blackhole.
    row.querySelector('.stats > span:nth-child(3)')?.remove();
    if (i === SEATS.length - 1) {
      const days = Object.assign(document.createElement('span'), { className: 'v warn', textContent: '9d' });
      const blackhole = document.createElement('span');
      blackhole.append(Object.assign(document.createElement('i'), { textContent: 'Blackhole' }), days);
      row.querySelector('.stats').append(blackhole);
    }
  });
  if (rows.length > SEATS.length) {
    const [here, away] = [rows.slice(0, SEATS.length), rows.slice(SEATS.length)];
    friends.querySelector('.list').replaceChildren(heading(`On campus · ${here.length}`), ...here, heading(`Off campus · ${away.length}`), ...away);
  }

  if (friends && !friends.querySelector('#ir-made-up')) {
    const style = Object.assign(document.createElement('style'), { id: 'ir-made-up', textContent: '* { backdrop-filter: none !important; }' });
    for (const el of friends.querySelectorAll('*')) if (getComputedStyle(el).backdropFilter !== 'none') el.style.setProperty('background', '#12151b', 'important');
    friends.append(style);
  }

  // Your header: status, title, banner and coalition.
  for (const el of hero.querySelectorAll('.status-text')) el.textContent = ME.status;
  for (const el of hero.querySelectorAll('.avatar-old')) el.remove();
  for (const el of hero.querySelectorAll('.title-text, .title-btn:not(:has(.title-text))')) if (el.firstChild?.nodeType === Node.TEXT_NODE) el.firstChild.data = ME.login;
  for (const el of hero.querySelectorAll('.hero')) el.style.setProperty('--coal', ME.color);
  const cover = hero.querySelector('.bg .cover');
  if (cover) cover.style.cssText = `background: ${BANNER} !important; inset: 0; transform: none;`;
  const coalition = hero.querySelector('.coal-name');
  if (coalition) coalition.textContent = ME.coalition;
  const flag = hero.querySelector('.coal-flag img');
  if (flag) flag.src = svg(SNAKE);

  // Your projects: only WORKING_ON is in progress, in the card and on the Holy Graph.
  const recommended = document.querySelector('#ir-home-recommended');
  const current = [...document.querySelectorAll('[data-ir-card="projects"] .project-item')].filter(
    (el) => recommended && el.compareDocumentPosition(recommended) & Node.DOCUMENT_POSITION_FOLLOWING && !el.parentElement.closest('.project-item'),
  );
  current.forEach((el, i) => {
    if (i) return el.remove();
    const name = [...texts(el)].filter((node) => node.data.trim());
    name.forEach((node, k) => (node.data = k ? '' : WORKING_ON));
  });
  for (const el of recommended?.querySelectorAll('.ir-rec-item') ?? []) if (el.textContent.trim() === WORKING_ON) el.remove();
  for (const el of all('.ir-graph-svg .pr')) {
    const working = el.getAttribute('aria-label') === WORKING_ON;
    if (!working && !el.classList.contains('s-in_progress')) continue;
    el.classList.remove('s-in_progress', 's-available', 's-unavailable');
    el.classList.add(working ? 's-in_progress' : 's-unavailable');
  }

  // Announcements and events: a campus's own can name people.
  for (const titles of all('.bar .titles')) {
    titles.querySelectorAll('.t').forEach((el, i) => (i < NEWS.length ? (el.textContent = NEWS[i]) : el.remove()));
    titles.querySelectorAll('.dot-sep').forEach((el, i) => i >= NEWS.length - 1 && el.remove());
  }
  document.querySelectorAll('[data-ir-card="agenda"] .event-item').forEach((item, i) => {
    const [kind, title] = ['.event-name', '.event-subname'].map((s) => item.querySelector(s));
    const word = title?.querySelector('mark');
    if (word) {
      const at = [...item.parentElement.querySelectorAll('.event-item')].indexOf(item);
      title.replaceChildren(`${FOUND[at % FOUND.length]} `, word);
      word.textContent = word.textContent.toLowerCase();
      item.querySelector('.ir-agenda-snippet')?.remove();
      const facts = item.querySelectorAll('.event-bottom > div'); // when, where (if known), who's going
      for (const fact of [...facts].slice(1)) if (!/subscribed$/.test(fact.textContent)) fact.textContent = 'Event room';
    } else if (title) title.textContent = EVENTS[i % EVENTS.length];
    if (kind) kind.textContent = word ? 'Workshop' : title ? KINDS[i % KINDS.length] : EVENTS[i % EVENTS.length];
    // Where it is: the text next to the place icon, told apart by not being a time or a length.
    for (const node of texts(item)) if (/^\s*(k\d+|cluster.*|.*,.*|.*\d{4} [A-Z].*)\s*$/i.test(node.data) && !node.parentElement.closest('.event-name, .event-subname')) node.data = ' Event room ';
  });
  return left;
};

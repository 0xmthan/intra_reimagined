// The shop (shop.intra.42.fr) in a window over the page, like Clusters (clusters.ts), with #shop in
// the address. Inside the window (the framed shop, html.ir-embed) the page is reworked: intra's side
// column (wallet, categories, Orders) becomes a slim bar above the products, and the products a grid
// of cards (styles.css). Buying stays intra's own: its confirm popup and form, in the frame.
import { bindPopupHash, openFramePopup } from '../clusters/clusters';
import { setHTML } from '../core/html';
import { NEEDS_LOGIN } from '../core/auth';
import { fetchOtherShops, type CampusShop } from '../profile/data';

const SHOP = 'https://shop.intra.42.fr';
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.2 11h11l2-8H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/></svg>';

export function openShop() {
  openFramePopup({ url: `${SHOP}/`, title: 'Shop', icon: ICON, hash: '#shop', stays: (href) => href.startsWith(SHOP) });
}

/** The sidebar's Shop link opens the window (not on the shop itself), and #shop reopens it. */
export function addShopWindow() {
  if (location.origin === SHOP) return;
  const link = document.querySelector<HTMLAnchorElement>(`.main-left-navbar a[href^="${SHOP}"]`);
  link?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // a new tab: let it be
    e.preventDefault();
    openShop();
  });
  bindPopupHash(/^#shop$/, openShop);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const txt = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/**
 * Inside the window: the bar (wallet, the categories as pills, Orders) over the page. The pills
 * click intra's own (hidden) category links, so its filtering does the work.
 */
export function reworkShopPage() {
  if (location.origin !== SHOP || !document.documentElement.classList.contains('ir-embed')) return;
  const content = document.querySelector('.page-content');
  if (!content || document.getElementById('ir-shop-bar')) return;
  document.documentElement.classList.add('ir-shop');
  const wallet = txt(document.querySelector('.shop-wallet .wallet')).replace(/^Wallet\s*/i, '');
  // Every link in the side column but Orders (their javascript: hrefs come later, from intra's script).
  const cats = [...document.querySelectorAll<HTMLAnchorElement>('.shop-sidebar .shop-sidebar-item a')].filter((a) => !a.closest('.shop-manage'));
  const onProducts = !!document.querySelector('.shop-list');
  const bar = document.createElement('div');
  bar.id = 'ir-shop-bar';
  setHTML(bar, `
    ${wallet ? `<span class="ir-shop-wallet" title="Your wallet">${esc(wallet)}</span>` : ''}
    <nav class="ir-shop-cats">${
      onProducts
        ? cats.map((a) => `<button type="button" aria-pressed="${!a.dataset.availableFilter && !a.dataset.categoryId}">${esc(txt(a))}</button>`).join('')
        : `<a href="/">← Products</a>`
    }</nav>
    <a class="ir-shop-orders${location.pathname.startsWith('/orders') ? ' on' : ''}" href="/orders">Orders</a>`);
  content.prepend(bar);
  if (!onProducts) return;
  const funds = Number(wallet.replace(/\D/g, '')) || 0;
  document.querySelectorAll<HTMLElement>('.shop-list .shop-item').forEach((item) => reworkCard(item, funds));
  const pills = [...bar.querySelectorAll<HTMLButtonElement>('.ir-shop-cats button')];
  // Ours, after intra's categories: every other campus's shop, from our server.
  const others = NEEDS_LOGIN ? document.createElement('button') : null;
  if (others) {
    others.type = 'button';
    others.className = 'ir-shop-others-pill';
    others.textContent = 'Other campuses';
    others.setAttribute('aria-pressed', 'false');
    bar.querySelector('.ir-shop-cats')!.append(others);
  }
  const pick = (i: number) => {
    document.documentElement.classList.remove('ir-shop-elsewhere');
    cats[i]?.click();
    pills.forEach((p, j) => p.setAttribute('aria-pressed', String(j === i)));
    others?.setAttribute('aria-pressed', 'false');
  };
  pills.forEach((p, i) => p.addEventListener('click', () => pick(i)));
  others?.addEventListener('click', () => {
    pills.forEach((p) => p.setAttribute('aria-pressed', 'false'));
    others.setAttribute('aria-pressed', 'true');
    document.documentElement.classList.add('ir-shop-elsewhere');
    showOtherCampuses(document.querySelector('.shop-list')!);
    document.scrollingElement?.scrollTo({ top: 0 });
  });
  // Starts as intra does, on All.
}

/** The other campuses' products, under intra's list (which .ir-shop-elsewhere hides): loaded once. */
function showOtherCampuses(list: Element) {
  if (document.getElementById('ir-shop-others')) return;
  const box = document.createElement('div');
  box.id = 'ir-shop-others';
  list.after(box);
  const load = async () => {
    setHTML(box, `<p class="ir-shop-note">Loading other campuses…</p>`);
    const shops = await fetchOtherShops();
    if (shops === 'pending') {
      setHTML(box, `<p class="ir-shop-note">Collecting every campus's shop for the first time, give it a minute…</p>`);
      setTimeout(() => void load(), 30_000);
      return;
    }
    if (shops === 'auth') return setHTML(box, `<p class="ir-shop-note">Connect Intra Reimagined (on your profile) to see other campuses.</p>`);
    if (!shops) return setHTML(box, `<p class="ir-shop-note">Couldn't load other campuses. Try again later.</p>`);
    renderOtherCampuses(box, shops);
  };
  void load();
}

function renderOtherCampuses(box: HTMLElement, shops: CampusShop[]) {
  setHTML(
    box,
    shops
      .map(
        (c) => `
    <section class="ir-shop-campus">
      <h3>${esc(c.name)}<span>${esc(c.country)} · ${c.products.length} product${c.products.length === 1 ? '' : 's'}</span></h3>
      <div class="ir-shop-grid">${c.products
        .map(
          (p) => `
        <div class="ir-cell"><div class="ir-card">
          ${p.image ? `<img class="ir-card-img" loading="lazy" alt="" src="${esc(p.image)}">` : `<div class="ir-card-img"></div>`}
          <div class="ir-card-body">
            <h3 class="ir-card-name">${esc(p.name)}</h3>
            ${p.description ? `<p class="ir-card-desc">${esc(p.description)}</p>` : ''}
            <div class="ir-card-foot"><span class="ir-card-price">${p.price.toLocaleString('en-US')} <small>₳</small></span></div>
          </div>
        </div></div>`,
        )
        .join('')}</div>
    </section>`,
      )
      .join(''),
  );
  box.querySelectorAll<HTMLElement>('.ir-card').forEach(growOnHover);
}

/**
 * One product, rebuilt as a plain card: the photo, then category, name, a short description (intra
 * only showed it over the photo on hover) and a footer with the price and intra's own Buy button,
 * moved over so its confirm popup still opens.
 */
function reworkCard(item: HTMLElement, funds: number) {
  const btn = item.querySelector<HTMLElement>('.shop-item--body .btn');
  if (!btn || item.classList.contains('ir-card')) return;
  const name = txt(item.querySelector('.shop-item--body .name'));
  const desc = txt(item.querySelector('.shop-item--top-description'));
  const cat = txt(item.querySelector('.shop-item--bottom-description')).split(' > ')[0] ?? '';
  const image = item.querySelector<HTMLElement>('.shop-item--image')?.style.backgroundImage ?? '';
  const price = Number(txt(btn).replace(/\D/g, '')) || 0;
  const off = btn.hasAttribute('disabled') || btn.classList.contains('disabled');
  item.classList.add('ir-card');
  item.classList.toggle('off', off);
  setHTML(item, `
    <div class="ir-card-img"></div>
    <div class="ir-card-body">
      ${cat ? `<span class="ir-card-cat">${esc(cat)}</span>` : ''}
      <h3 class="ir-card-name">${esc(name)}</h3>
      ${desc ? `<p class="ir-card-desc">${esc(desc)}</p>` : ''}
      <div class="ir-card-foot"><span class="ir-card-price">${price.toLocaleString('en-US')} <small>₳</small></span></div>
    </div>`);
  item.querySelector<HTMLElement>('.ir-card-img')!.style.backgroundImage = image;
  btn.textContent = off ? (price > funds ? 'Not enough ₳' : 'Unavailable') : 'Buy';
  item.querySelector('.ir-card-foot')!.append(btn);
  growOnHover(item);
}

/**
 * On hover the card grows to the whole description, over the cards below: its cell keeps the
 * card's resting height, so the grid doesn't move.
 */
function growOnHover(item: HTMLElement) {
  const cell = item.parentElement;
  const descEl = item.querySelector<HTMLElement>('.ir-card-desc');
  if (!cell || !descEl) return;
  // The description's max-height animates from two lines to all of it and back; the card leaves
  // its cell (.open) only while it is longer than it.
  let over = false;
  item.addEventListener('mouseenter', () => {
    over = true;
    item.classList.remove('closing');
    if (!item.classList.contains('open')) {
      if (descEl.scrollHeight <= descEl.clientHeight + 1) return; // already all shown
      cell.style.height = `${cell.offsetHeight}px`;
      item.classList.add('open');
    }
    descEl.style.maxHeight = `${descEl.scrollHeight}px`;
  });
  item.addEventListener('mouseleave', () => {
    over = false;
    if (!item.classList.contains('open')) return;
    item.classList.add('closing'); // shrinks quicker than it grows
    descEl.style.maxHeight = '';
    const done = () => {
      if (over) return;
      item.classList.remove('open', 'closing');
      cell.style.height = '';
    };
    descEl.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 250); // in case no transition runs
  });
}

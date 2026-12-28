// The shop in a window over the page, like Clusters (clusters.ts), with #shop in the address. We draw
// it from what intra's shop page holds: a slim bar (wallet, categories, Orders) over a grid of product
// cards (shop.css), plus every other campus's shop, from our server. Nothing is bought here: "Buy"
// opens intra's shop in a new tab, on its own confirm popup for that product (confirmPurchase).
// Intra's shop page itself gets the same look (reworkShopPage); there Buy opens that popup in place.
import { bindPopupHash, openPanel } from '../clusters/clusters';
import { setHTML } from '../core/html';
import { parsePage, readIntra } from '../core/intra-page';
import { NEEDS_LOGIN } from '../core/auth';
import { fetchOtherShops, type CampusShop } from '../profile/data';

const SHOP = 'https://shop.intra.42.fr';
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2l2.2 11h11l2-8H6.2"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/></svg>';

export function openShop() {
  openPanel({ url: `${SHOP}/`, title: 'Shop', icon: ICON, hash: '#shop', render: async (body) => renderShop(body, parsePage(await readIntra(`${SHOP}/`))) });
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

type Product = { name: string; desc: string; category: string; categoryId: string; image: string; price: number; available: boolean; buyId?: string };

/** The products on intra's shop page. */
function parseProducts(page: Document): Product[] {
  return [...page.querySelectorAll<HTMLElement>('.shop-list [data-product-category]')].map((box) => {
    const btn = box.querySelector<HTMLElement>('.shop-item--body .btn');
    return {
      name: txt(box.querySelector('.shop-item--body .name')),
      desc: txt(box.querySelector('.shop-item--top-description')),
      category: txt(box.querySelector('.shop-item--bottom-description')).split(' > ')[0] ?? '',
      categoryId: box.dataset.productCategory ?? '',
      image: box.querySelector<HTMLElement>('.shop-item--image')?.getAttribute('style')?.match(/url\(['"]?(https:\/\/cdn\.intra\.42\.fr\/[^'")]+)/)?.[1] ?? '',
      price: Number(txt(btn).replace(/\D/g, '')) || 0,
      available: box.dataset.available === 'true',
      // Only a product you can buy has a button for its confirm popup.
      buyId: btn?.dataset.target?.match(/^#buy-modal-(\d+)$/)?.[1],
    };
  });
}

const cardHTML = (p: { name: string; desc: string; image: string; price: number; category?: string }, action = '', off = false) => `
  <div class="ir-cell"><div class="ir-card${off ? ' off' : ''}">
    ${p.image ? `<img class="ir-card-img" loading="lazy" alt="" src="${esc(p.image)}">` : `<div class="ir-card-img"></div>`}
    <div class="ir-card-body">
      ${p.category ? `<span class="ir-card-cat">${esc(p.category)}</span>` : ''}
      <h3 class="ir-card-name">${esc(p.name)}</h3>
      ${p.desc ? `<p class="ir-card-desc">${esc(p.desc)}</p>` : ''}
      <div class="ir-card-foot"><span class="ir-card-price">${p.price.toLocaleString('en-US')} <small>₳</small></span>${action}</div>
    </div>
  </div></div>`;

/** Draws the shop in `body` from intra's page; `onPage`: we're on that page, not in our window. */
function renderShop(body: HTMLElement, page: Document, onPage = false) {
  if (!page.querySelector('.shop-list')) throw new Error('not the shop');
  const products = parseProducts(page);
  const wallet = txt(page.querySelector('.shop-wallet .wallet')).replace(/^Wallet\s*/i, '');
  const funds = Number(wallet.replace(/\D/g, '')) || 0;
  const categories = [...page.querySelectorAll<HTMLElement>('.shop-sidebar [data-category-id]')].map((a) => ({ id: a.dataset.categoryId!, name: txt(a) }));
  const pills = [{ id: 'available', name: 'Available Products' }, { id: 'all', name: 'All' }, ...categories];

  body.classList.add('ir-shop');
  setHTML(body, `
    <div id="ir-shop-bar">
      ${wallet ? `<span class="ir-shop-wallet" title="Your wallet">${esc(wallet)}</span>` : ''}
      <nav class="ir-shop-cats">
        ${pills.map((p) => `<button type="button" data-show="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
        ${NEEDS_LOGIN ? '<button type="button" class="ir-shop-others-pill" data-show="others">Other campuses</button>' : ''}
      </nav>
      <a class="ir-shop-orders" href="${SHOP}/orders"${onPage ? '' : ' target="_blank" rel="noopener"'}>Orders</a>
    </div>
    <div class="ir-shop-grid ir-shop-own"></div>`);
  const grid = body.querySelector<HTMLElement>('.ir-shop-own')!;
  const buttons = [...body.querySelectorAll<HTMLButtonElement>('.ir-shop-cats button')];

  const show = (what: string) => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.show === what)));
    body.classList.toggle('ir-shop-elsewhere', what === 'others');
    (onPage ? window : body).scrollTo({ top: 0 });
    if (what === 'others') return showOtherCampuses(grid);
    const shown = products.filter((p) => what === 'all' || (what === 'available' ? p.available : p.categoryId === what));
    setHTML(grid, shown.map((p) => cardHTML(p, action(p, funds, onPage), !p.buyId)).join('') || '<p class="ir-shop-note">Nothing here.</p>');
    grid.querySelectorAll<HTMLElement>('.ir-card').forEach(growOnHover);
  };
  buttons.forEach((b) => b.addEventListener('click', () => show(b.dataset.show!)));
  // As intra does: everything, or what the address asks for (/?category=54, /?available=true).
  const asked = new URLSearchParams(onPage ? location.search : '');
  const first = asked.has('available') ? 'available' : asked.get('category');
  show(pills.some((p) => p.id === first) ? first! : 'all');
}

/**
 * Intra's shop page (/ and /products): our shop in place of its list and side column. Its Orders
 * pages stay intra's, without the side column.
 */
export function reworkShopPage() {
  if (location.origin !== SHOP) return;
  if (/^\/orders(\/|$)/.test(location.pathname)) document.documentElement.classList.add('ir-shop-wide');
  if (!/^\/(products\/?)?$/.test(location.pathname)) return;
  const list = document.querySelector<HTMLElement>('.shop-list');
  if (!list || document.getElementById('ir-shop-page')) return;
  const box = document.createElement('div');
  box.id = 'ir-shop-page';
  renderShop(box, document, true);
  // Intra's list stays, its products hidden: its confirm popups are in it, and its Buy buttons open them.
  list.before(box);
  document.documentElement.classList.add('ir-shop-page', 'ir-shop-wide');
  box.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-buy]')?.dataset.buy;
    if (id) openConfirm(id);
  });
}

const action = (p: Product, funds: number, onPage: boolean) =>
  p.buyId && onPage
    ? `<button type="button" class="btn" data-buy="${p.buyId}">Buy</button>`
  : p.buyId
    ? `<a class="btn" href="${SHOP}/#${BUY}${p.buyId}" target="_blank" rel="noopener" title="Opens intra's shop to confirm">Buy</a>`
    : `<span class="btn" disabled>${p.price > funds ? 'Not enough ₳' : 'Unavailable'}</span>`;

const BUY = 'ir-buy-';

/** Intra's own confirm popup for a product, through its own (hidden) Buy button. */
const openConfirm = (id: string) => document.querySelector<HTMLElement>(`[data-target="#buy-modal-${id}"]`)?.click();

/** On intra's shop, opened by our Buy: shows intra's own confirm popup for that product. */
export function confirmPurchase() {
  const id = location.origin === SHOP ? location.hash.match(/^#ir-buy-(\d+)$/)?.[1] : undefined;
  if (!id) return;
  history.replaceState(history.state, '', location.pathname + location.search); // a refresh doesn't ask again
  const open = () => openConfirm(id);
  if (document.readyState === 'complete') open();
  else window.addEventListener('load', open, { once: true }); // intra's script handles the click
}

/** The other campuses' products, under your own (which .ir-shop-elsewhere hides): loaded once. */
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
      <div class="ir-shop-grid">${c.products.map((p) => cardHTML({ name: p.name, desc: p.description, image: p.image ?? '', price: p.price })).join('')}</div>
    </section>`,
      )
      .join(''),
  );
  box.querySelectorAll<HTMLElement>('.ir-card').forEach(growOnHover);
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

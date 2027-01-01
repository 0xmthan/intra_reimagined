// A coalition master's message. They write Markdown, and intra's page has it as HTML: this copies the formatting,
// and nothing else of it (no scripts, styles, classes or ids).
const KEEP = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'BR', 'HR', 'STRONG', 'B', 'EM', 'I', 'U', 'DEL', 'S', 'CODE', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'A', 'IMG']);
const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'FORM', 'BUTTON', 'TEXTAREA', 'SELECT']);

const safe = (url: string | null, base: string) => {
  const u = url ? URL.parse(url, base) : null;
  return u?.protocol === 'https:' || u?.protocol === 'http:' ? u : undefined;
};

/** The message in `from`, ready to show; `base`: the page its links are relative to. */
export function messageOf(from: Element, base: string): DocumentFragment {
  const out = document.createDocumentFragment();
  for (const n of from.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) out.append(n.textContent ?? '');
    if (!(n.nodeType === Node.ELEMENT_NODE)) continue;
    const el = n as Element;
    const tag = el.tagName.toUpperCase();
    if (DROP.has(tag)) continue;
    const inside = messageOf(el, base);
    if (!KEEP.has(tag)) {
      out.append(inside); // an unknown wrapper: only what's in it
      continue;
    }
    const copy = document.createElement(tag);
    if (copy instanceof HTMLImageElement) {
      const src = safe(el.getAttribute('src'), base);
      if (src?.protocol !== 'https:') continue;
      copy.referrerPolicy = 'no-referrer';
      copy.alt = el.getAttribute('alt') ?? '';
      copy.src = src.href;
    } else {
      copy.append(inside);
      const href = copy instanceof HTMLAnchorElement ? safe(el.getAttribute('href'), base) : undefined;
      if (href && copy instanceof HTMLAnchorElement) {
        copy.href = href.href;
        copy.target = '_blank';
        copy.rel = 'noopener noreferrer';
      }
    }
    out.append(copy);
  }
  return out;
}

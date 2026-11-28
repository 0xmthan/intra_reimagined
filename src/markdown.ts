// A small Markdown renderer for user-written text (project comments). It builds DOM nodes directly,
// never HTML, so nothing in the text can become markup. Supported: paragraphs and line breaks,
// # headings, > quotes, - and 1. lists, ``` code blocks, `code`, **bold**, *italic*, ~~strike~~,
// [links](https://…) and bare https:// links, and ![images](…) from hosts the caller allows (others
// show as a link). Backslash escapes a marker character.

export interface MarkdownOptions {
  /** Whether an image URL may be shown inline (else it's rendered as a link). */
  imageAllowed?: (url: string) => boolean;
}

const INLINE = new RegExp(
  [
    String.raw`\\([\\` + '`' + String.raw`*_{}\[\]()#+\-.!~>|])`, // 1: escaped character
    '(`+)([^`]|[^`][\\s\\S]*?[^`])\\2(?!`)', // 2, 3: code span
    String.raw`!\[([^\]]*)\]\((\S+?)\)`, // 4, 5: image
    String.raw`\[([^\]]+)\]\((\S+?)\)`, // 6, 7: link
    String.raw`(https?:\/\/[^\s<>]*[^\s<>.,:;"')\]!?*_~])`, // 8: bare link
    String.raw`\*\*(\S[\s\S]*?)\*\*|__(\S[\s\S]*?)__`, // 9, 10: bold
    String.raw`~~(\S[\s\S]*?)~~`, // 11: strikethrough
    String.raw`\*(\S(?:[\s\S]*?\S)?)\*|(?<![\p{L}\p{N}])_(\S(?:[\s\S]*?\S)?)_(?![\p{L}\p{N}])`, // 12, 13: italic
  ].join('|'),
  'gu',
);

const safeHref = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
};

function link(href: string, children: Node[]): Node {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer nofollow ugc';
  a.append(...children);
  return a;
}

function inline(text: string, o: MarkdownOptions): Node[] {
  const out: Node[] = [];
  let last = 0;
  const plain = (s: string) => {
    // Single newlines inside a paragraph are line breaks.
    s.split('\n').forEach((part, i) => {
      if (i) out.push(document.createElement('br'));
      if (part) out.push(document.createTextNode(part));
    });
  };
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(last, m.index));
    last = m.index! + m[0].length;
    if (m[1] !== undefined) out.push(document.createTextNode(m[1]));
    else if (m[3] !== undefined) {
      const code = document.createElement('code');
      code.textContent = m[3].replace(/^ (.+) $/, '$1');
      out.push(code);
    } else if (m[5] !== undefined) {
      const href = safeHref(m[5]);
      if (href && o.imageAllowed?.(href)) {
        const img = document.createElement('img');
        img.src = href;
        img.alt = m[4];
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        out.push(link(href, [img]));
      } else if (href) out.push(link(href, [document.createTextNode(m[4] || href)]));
      else plain(m[0]);
    } else if (m[7] !== undefined) {
      const href = safeHref(m[7]);
      out.push(href ? link(href, inline(m[6], o)) : document.createTextNode(m[0]));
    } else if (m[8] !== undefined) {
      const href = safeHref(m[8]);
      out.push(href ? link(href, [document.createTextNode(m[8])]) : document.createTextNode(m[8]));
    } else {
      const inner = m[9] ?? m[10] ?? m[11] ?? m[12] ?? m[13];
      const tag = m[9] !== undefined || m[10] !== undefined ? 'strong' : m[11] !== undefined ? 'del' : 'em';
      const el = document.createElement(tag);
      el.append(...inline(inner, o));
      out.push(el);
    }
  }
  plain(text.slice(last));
  return out;
}

const LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;

/** Renders `src` into a fragment of safe DOM nodes. */
export function renderMarkdown(src: string, o: MarkdownOptions = {}): DocumentFragment {
  const frag = document.createDocumentFragment();
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const p = document.createElement('p');
    p.append(...inline(para.join('\n'), o));
    frag.append(p);
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*(```+|~~~+)\s*([\w+-]*)\s*$/);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) body.push(lines[i]);
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = body.join('\n');
      if (fence[2]) code.dataset.lang = fence[2];
      pre.append(code);
      frag.append(pre);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flush();
      const h = document.createElement(heading[1].length === 1 ? 'h3' : heading[1].length === 2 ? 'h4' : 'h5');
      h.append(...inline(heading[2], o));
      frag.append(h);
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const quoted: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quoted.push(lines[i].replace(/^\s*>\s?/, ''));
      i--;
      const q = document.createElement('blockquote');
      q.append(renderMarkdown(quoted.join('\n'), o));
      frag.append(q);
      continue;
    }
    const item = line.match(LIST);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const list = document.createElement(ordered ? 'ol' : 'ul');
      if (ordered && Number.parseInt(item[2]) !== 1) (list as HTMLOListElement).start = Number.parseInt(item[2]);
      for (; i < lines.length; i++) {
        const m = lines[i].match(LIST);
        if (m && /\d/.test(m[2]) === ordered) {
          const li = document.createElement('li');
          li.append(...inline(m[3], o));
          list.append(li);
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && list.lastElementChild) {
          list.lastElementChild.append(document.createElement('br'), ...inline(lines[i].trim(), o)); // continued item
        } else break;
      }
      i--;
      frag.append(list);
      continue;
    }
    para.push(line);
  }
  flush();
  return frag;
}

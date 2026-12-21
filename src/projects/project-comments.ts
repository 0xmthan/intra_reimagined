// Student comments under a project page (projects.intra.42.fr/projects/<slug>), from our server
// (server/comments.ts). Each comment shows where its author stood on the project when they wrote it
// (validated or failed with the mark, doing it, or never did it) and how many times they had
// evaluated it as a corrector. Markdown, with images uploaded to our server; one level of replies;
// your own comments can be edited and deleted (admins can delete anyone's).
import { connect } from '../core/auth';
import { setHTML } from '../core/html';
import { renderMarkdown } from '../core/markdown';
import { userPhoto } from '../ui/user-tooltip';
import {
  deleteComment,
  editComment,
  fetchComments,
  isCommentImage,
  postComment,
  uploadCommentImage,
  voteComment,
  type CommentsPage,
  type ProjectComment,
  type Standing,
} from '../profile/data';

const HOST = 'ir-project-comments';
const MAX_BODY = 4000; // same as server/comments.ts
const PROFILE = 'https://profile.intra.42.fr/users/';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function ago(at: number) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'just now';
  const steps: [number, string][] = [[60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year']];
  let n = s / 60;
  for (const [size, unit] of steps) {
    if (n < size) {
      const v = Math.max(1, Math.floor(n));
      return `${v} ${unit}${v > 1 ? 's' : ''} ago`;
    }
    n /= size;
  }
  return '';
}

const SVG = 'http://www.w3.org/2000/svg';

/** A small stroke icon: a check (validated) or a cross (failed). */
function icon(kind: 'ok' | 'ko') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', kind === 'ok' ? 'M3.5 8.5l3 3 6-7' : 'M4.5 4.5l7 7m0-7l-7 7');
  svg.append(path);
  return svg;
}

/**
 * Where they stood on the project when they wrote, as plain text for the line with their name:
 * the mark (green or red, like intra's) or "in progress", then how often they had corrected it.
 */
function standingParts(standing: Standing | null, evaluated: number): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (standing?.kind === 'validated' || standing?.kind === 'failed') {
    const ok = standing.kind === 'validated';
    const mark = el('span', `mark ${ok ? 'ok' : 'ko'}`);
    mark.append(icon(ok ? 'ok' : 'ko'), String(standing.mark));
    mark.title = `${ok ? 'Validated' : 'Failed'} with ${standing.mark} when they wrote this`;
    parts.push(mark);
  } else if (standing?.kind === 'doing') {
    const n = el('span', 'note', 'in progress');
    n.title = 'Working on the project when they wrote this';
    parts.push(n);
  } else if (standing) {
    const n = el('span', 'note', 'hasn’t done it');
    n.title = 'Hadn’t done the project when they wrote this';
    parts.push(n);
  }
  if (evaluated > 0) {
    const n = el('span', 'note', `corrected it ${evaluated}×`);
    n.title = `Had evaluated this project ${evaluated} time${evaluated === 1 ? '' : 's'}, as a corrector`;
    parts.push(n);
  }
  return parts;
}

/** Appends `parts` to `line` with a quiet dot between each. */
function joined(line: HTMLElement, parts: (HTMLElement | string)[]) {
  parts.forEach((p, i) => {
    if (i) line.append(el('span', 'sep', '·'));
    line.append(p);
  });
  return line;
}

function hue(login: string) {
  let h = 0;
  for (const c of login) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** Their intra photo (initials until it loads, or if they have none); hovering shows their card. */
function avatar(login: string | null) {
  const a = el(login ? 'a' : 'span', 'avatar', login ? login.slice(0, 2) : '');
  a.style.setProperty('--h', String(login ? hue(login) : 0));
  if (!login || !(a instanceof HTMLAnchorElement)) return a;
  a.href = PROFILE + encodeURIComponent(login);
  a.dataset.tooltipLogin = login; // the student hover card (user-tooltip.ts)
  void userPhoto(login).then((src) => {
    if (!src) return;
    const img = el('img');
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('load', () => a.replaceChildren(img), { once: true });
    img.src = src;
  });
  return a;
}

const markdown = (body: string) => {
  const box = el('div', 'md');
  box.append(renderMarkdown(body, { imageAllowed: isCommentImage }));
  return box;
};

// ---------- the comment box (new comment, reply, edit) ----------

interface ComposerOptions {
  placeholder: string;
  submit: string;
  initial?: string;
  standing?: { standing: Standing | null; evaluated: number }; // what the comment will show about you
  autofocus?: boolean;
  onSubmit: (body: string) => Promise<string | undefined>; // an error message, or nothing when done
  onCancel?: () => void;
}

function composer(o: ComposerOptions) {
  const form = el('form', 'composer');
  const tabs = el('div', 'tabs');
  const write = el('button', '', 'Write');
  const preview = el('button', '', 'Preview');
  for (const b of [write, preview]) b.type = 'button';
  write.setAttribute('aria-pressed', 'true');
  preview.setAttribute('aria-pressed', 'false');
  tabs.append(write, preview);

  const area = el('textarea');
  area.placeholder = o.placeholder;
  area.rows = o.initial ? 4 : 3;
  area.maxLength = MAX_BODY;
  area.value = o.initial ?? '';
  const shown = el('div', 'preview md');
  shown.hidden = true;

  const file = el('input');
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/gif,image/webp';
  file.hidden = true;
  const attach = el('button', 'tool', 'Add image');
  attach.type = 'button';
  attach.title = 'Add an image (or paste / drop one into the box)';
  const hint = el('span', 'hint', 'Markdown: **bold**, *italic*, `code`, ```blocks```, [links](https://…), > quotes, - lists');

  const error = el('div', 'error');
  error.hidden = true;
  const showError = (msg?: string) => {
    error.textContent = msg ?? '';
    error.hidden = !msg;
  };

  const send = el('button', 'post', o.submit);
  send.type = 'submit';
  const update = () => (send.disabled = !area.value.trim() || uploading > 0);
  const actions = el('div', 'under');
  if (o.standing) {
    // What your comment will say about you: it's saved with it.
    const as = el('div', 'as');
    as.title = 'Saved with your comment: where you stand on the project, and how often you corrected it';
    actions.append(joined(as, [el('span', '', 'Shown with your comment'), ...standingParts(o.standing.standing, o.standing.evaluated)]));
  }
  actions.append(el('span', 'grow'));
  if (o.onCancel) {
    const cancel = el('button', 'cancel', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', o.onCancel);
    actions.append(cancel);
  }
  actions.append(send);

  const tools = el('div', 'tools');
  tools.append(attach, hint, file);
  form.append(tabs, area, shown, tools, error, actions);

  const mode = (previewing: boolean) => {
    write.setAttribute('aria-pressed', String(!previewing));
    preview.setAttribute('aria-pressed', String(previewing));
    area.hidden = previewing;
    shown.hidden = !previewing;
    if (previewing) {
      shown.replaceChildren(area.value.trim() ? renderMarkdown(area.value, { imageAllowed: isCommentImage }) : el('p', 'empty', 'Nothing to preview.'));
    } else area.focus();
  };
  write.addEventListener('click', () => mode(false));
  preview.addEventListener('click', () => mode(true));

  // Images: uploaded right away, a placeholder in the text until the link is back.
  let uploading = 0;
  const upload = async (blob: Blob) => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(blob.type)) return showError('Only PNG, JPEG, GIF or WebP images.');
    mode(false);
    const mark = `![Uploading image ${Date.now() % 100000}…]()`;
    const at = area.selectionStart ?? area.value.length;
    const before = area.value.slice(0, at);
    const pad = before && !before.endsWith('\n') ? '\n' : '';
    area.value = `${before}${pad}${mark}\n${area.value.slice(area.selectionEnd ?? at)}`;
    uploading++;
    update();
    showError();
    const r = await uploadCommentImage(blob);
    uploading--;
    if ('error' in r) {
      area.value = area.value.replace(`${mark}\n`, '').replace(mark, '');
      showError(r.error);
    } else area.value = area.value.replace(mark, `![image](${r.url})`);
    update();
  };
  attach.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    for (const f of file.files ?? []) void upload(f);
    file.value = '';
  });
  area.addEventListener('paste', (e) => {
    const images = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    e.preventDefault();
    for (const f of images) void upload(f);
  });
  area.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) e.preventDefault();
  });
  area.addEventListener('drop', (e) => {
    const images = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    e.preventDefault();
    for (const f of images) void upload(f);
  });

  area.addEventListener('input', update);
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit();
    if (e.key === 'Escape' && o.onCancel) o.onCancel();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = area.value.trim();
    if (!body || uploading) return;
    send.disabled = true;
    showError();
    const err = await o.onSubmit(body);
    if (err) showError(err);
    else {
      area.value = '';
      mode(false);
    }
    update();
  });
  update();
  if (o.autofocus) requestAnimationFrame(() => area.focus());
  return form;
}

// ---------- the section ----------

type Sort = 'helpful' | 'new' | 'validated';
const rank = (c: ProjectComment) => ({ validated: 3, failed: 2, doing: 1, none: 0 })[c.standing?.kind ?? 'none'];

export function addProjectComments() {
  if (location.hostname !== 'projects.intra.42.fr') return;
  const slug = location.pathname.match(/^\/projects\/([^/]+)\/?$/)?.[1];
  if (!slug || slug === 'graph' || slug === 'list') return;
  const show = document.querySelector('#project-show');
  if (!show || show.querySelector(HOST)) return;

  const host = document.createElement(HOST);
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <section>
      <header>
        <h4>Student comments <span class="count"></span></h4>
        <div class="sort" role="tablist" hidden>
          <button role="tab" aria-selected="true" data-sort="helpful">Most helpful</button>
          <button role="tab" aria-selected="false" data-sort="new">Newest</button>
          <button role="tab" aria-selected="false" data-sort="validated">Validated first</button>
        </div>
      </header>
      <div class="new"></div>
      <div class="list"><div class="status">Loading comments…</div></div>
    </section>`,
  );
  show.append(host);

  const list = root.querySelector<HTMLElement>('.list')!;
  const count = root.querySelector<HTMLElement>('.count')!;
  const sortBar = root.querySelector<HTMLElement>('.sort')!;
  const newBox = root.querySelector<HTMLElement>('.new')!;
  let page: CommentsPage | undefined;
  let sort: Sort = 'helpful';

  const status = (text: string, action?: [string, () => void]) => {
    const s = el('div', 'status', text);
    if (action) {
      const b = el('button', 'link', action[0]);
      b.addEventListener('click', action[1]);
      s.append(' ', b);
    }
    list.replaceChildren(s);
  };

  const load = async () => {
    const r = await fetchComments(slug);
    if (r === 'auth') return status('Log in with 42 to read and write comments.', ['Log in', () => void connect()]);
    if (!r) return status('Couldn’t load the comments right now.', ['Try again', () => void load()]);
    page = r;
    newBox.replaceChildren(
      composer({
        placeholder: 'Share a tip, a question, or what tripped you up…',
        submit: 'Comment',
        standing: { standing: r.me.standing, evaluated: r.me.evaluated },
        onSubmit: async (body) => {
          const c = await postComment(slug, body);
          if ('error' in c) return c.error;
          page!.comments.push(c);
          setSort('new');
          return undefined;
        },
      }),
    );
    sortBar.hidden = false;
    render();
  };

  const setSort = (s: Sort) => {
    sort = s;
    sortBar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sort === s)));
    render();
  };
  sortBar.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-sort]');
    if (b) setSort(b.dataset.sort as Sort);
  });

  function render() {
    if (!page) return;
    const all = page.comments;
    count.textContent = String(all.filter((c) => !c.deleted).length);
    const tops = all.filter((c) => c.parent === null);
    tops.sort((a, b) =>
      sort === 'new' ? b.at - a.at : sort === 'validated' ? rank(b) - rank(a) || b.helpful - a.helpful || b.at - a.at : b.helpful - a.helpful || b.at - a.at,
    );
    if (!tops.length) return status('No comments yet. Be the first to share a tip.');
    list.replaceChildren(
      ...tops.map((c) => {
        const thread = el('div', 'thread');
        thread.append(item(c));
        const replies = all.filter((r) => r.parent === c.id).sort((a, b) => a.at - b.at);
        if (replies.length) {
          const box = el('div', 'replies');
          box.append(...replies.map((r) => item(r)));
          thread.append(box);
        }
        return thread;
      }),
    );
  }

  function item(c: ProjectComment): HTMLElement {
    const art = el('article', `comment${c.mine ? ' mine' : ''}${c.parent ? ' reply' : ''}`);
    art.append(avatar(c.login));
    const main = el('div', 'main');
    art.append(main);
    if (c.deleted) {
      main.append(el('p', 'deleted', 'This comment was deleted.'));
      return art;
    }
    const meta = el('div', 'meta');
    const who = el('a', 'login', c.login!);
    who.href = PROFILE + encodeURIComponent(c.login!);
    who.dataset.tooltipLogin = c.login!;
    const when = el('time', 'when', ago(c.at));
    when.title = new Date(c.at).toLocaleString('en-GB');
    const parts: HTMLElement[] = [...standingParts(c.standing, c.evaluated), when];
    if (c.editedAt) {
      const ed = el('span', 'when', 'edited');
      ed.title = new Date(c.editedAt).toLocaleString('en-GB');
      parts.push(ed);
    }
    meta.append(who);
    joined(meta, parts);
    const body = markdown(c.body);
    const actions = el('div', 'actions');
    main.append(meta, body, actions);

    const button = (text: string, cls = '') => {
      const b = el('button', cls, text);
      b.type = 'button';
      actions.append(b);
      return b;
    };
    const helpful = button(`▲ Helpful ${c.helpful}`, 'helpful');
    helpful.setAttribute('aria-pressed', String(c.voted));
    if (c.mine) {
      helpful.disabled = true;
      helpful.title = 'Others can mark it helpful';
    } else
      helpful.addEventListener('click', async () => {
        helpful.disabled = true;
        const r = await voteComment(c.id, !c.voted);
        helpful.disabled = false;
        if ('error' in r) return void (helpful.title = r.error);
        c.helpful = r.helpful;
        c.voted = r.voted;
        helpful.textContent = `▲ Helpful ${c.helpful}`;
        helpful.setAttribute('aria-pressed', String(c.voted));
      });

    // Replies always go under the top comment (one level).
    const replyTo = c.parent ?? c.id;
    button('Reply').addEventListener('click', () => {
      const thread = art.closest('.thread')!;
      let box = thread.querySelector<HTMLElement>(':scope > .reply-box');
      if (box) return box.querySelector('textarea')?.focus();
      box = el('div', 'reply-box');
      const close = () => box!.remove();
      box.append(
        composer({
          placeholder: `Reply to ${c.login}…`,
          submit: 'Reply',
          autofocus: true,
          onCancel: close,
          onSubmit: async (text) => {
            const r = await postComment(slug!, text, replyTo);
            if ('error' in r) return r.error;
            page!.comments.push(r);
            render();
            return undefined;
          },
        }),
      );
      thread.append(box);
    });
    if (c.mine)
      button('Edit').addEventListener('click', () => {
        const form = composer({
          placeholder: 'Your comment',
          submit: 'Save',
          initial: c.body,
          autofocus: true,
          onCancel: () => form.replaceWith(body) as void,
          onSubmit: async (text) => {
            const r = await editComment(c.id, text);
            if ('error' in r) return r.error;
            Object.assign(c, { body: r.body, editedAt: r.editedAt });
            render();
            return undefined;
          },
        });
        body.replaceWith(form);
      });
    if (c.mine || page!.me.admin)
      button(c.mine ? 'Delete' : 'Delete (admin)', 'danger').addEventListener('click', async (e) => {
        const b = e.currentTarget as HTMLButtonElement;
        if (b.dataset.sure !== '1') {
          b.dataset.sure = '1';
          b.textContent = 'Delete it?';
          setTimeout(() => {
            b.dataset.sure = '';
            b.textContent = c.mine ? 'Delete' : 'Delete (admin)';
          }, 4000);
          return;
        }
        b.disabled = true;
        const r = await deleteComment(c.id);
        if ('error' in r) {
          b.disabled = false;
          b.textContent = r.error;
          return;
        }
        // Gone, or kept as the place its replies hang from.
        const hasReplies = page!.comments.some((x) => x.parent === c.id && !x.deleted);
        if (hasReplies) Object.assign(c, { deleted: true, login: null, body: '' });
        else page!.comments = page!.comments.filter((x) => x !== c);
        render();
      });
    return art;
  }

  void load();
}

const CSS = `
:host { display: block; grid-column: 1 / -1; width: 100%; box-sizing: border-box; padding: 8px 20px 24px; }
section { font: 16px/1.45 futura-pt, Helvetica, Arial, sans-serif; color: var(--ir-text, #e8eaed); }
[hidden] { display: none !important; }
header { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0 14px; border-top: 1px solid rgba(var(--ir-ink, 255, 255, 255), 0.08); }
h4 { margin: 0; font-size: 20px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
.count:empty { display: none; }
.count { font-size: 13px; font-weight: 600; padding: 1px 8px; border-radius: 999px; background: rgba(var(--ir-ink, 255, 255, 255), 0.08); color: var(--ir-muted, #9aa0a6); }
.sort { margin-left: auto; display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: rgba(var(--ir-ink, 255, 255, 255), 0.05); }
.sort button { font: inherit; font-size: 14px; color: var(--ir-muted, #9aa0a6); background: none; border: 0; border-radius: 8px; padding: 5px 10px; cursor: pointer; }
.sort button[aria-selected="true"] { background: rgba(var(--ir-accent-rgb, 0, 186, 188), 0.18); color: var(--ir-accent, #00babc); }
button { font: inherit; }

.composer { padding: 12px 14px; border-radius: 14px; background: var(--ir-surface-2, #1a1d23); border: 1px solid rgba(var(--ir-ink, 255, 255, 255), 0.08); margin-bottom: 8px; }
.tabs { display: flex; gap: 2px; margin-bottom: 8px; }
.tabs button, .tool, .cancel { font-size: 14px; color: var(--ir-muted, #9aa0a6); background: none; border: 0; border-radius: 8px; padding: 4px 10px; cursor: pointer; }
.tabs button[aria-pressed="true"] { background: rgba(var(--ir-ink, 255, 255, 255), 0.08); color: var(--ir-text, #e8eaed); }
.tool:hover, .cancel:hover { background: rgba(var(--ir-ink, 255, 255, 255), 0.06); color: var(--ir-text, #e8eaed); }
textarea {
  display: block; width: 100%; box-sizing: border-box; resize: vertical; min-height: 64px; font: inherit; color: inherit;
  background: rgba(var(--ir-ink, 255, 255, 255), 0.04); border: 1px solid rgba(var(--ir-ink, 255, 255, 255), 0.1); border-radius: 10px; padding: 9px 12px;
}
textarea:focus { outline: none; border-color: rgba(var(--ir-accent-rgb, 0, 186, 188), 0.6); }
.preview { min-height: 64px; padding: 4px 2px; }
.preview .empty { color: var(--ir-muted, #9aa0a6); }
.tools { display: flex; align-items: center; gap: 8px; margin-top: 6px; flex-wrap: wrap; }
.tools .tool { margin-left: -10px; }
.hint { font-size: 13px; color: var(--ir-muted, #9aa0a6); opacity: 0.8; }
.error { margin-top: 8px; font-size: 14px; color: #f0696b; }
.under { display: flex; align-items: center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.grow { flex: 1; }
.as { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; color: var(--ir-muted, #9aa0a6); }
.post { font-weight: 600; color: #fff; background: var(--ir-accent, #00babc); border: 0; border-radius: 10px; padding: 8px 16px; cursor: pointer; }
.post:disabled { opacity: 0.4; cursor: default; }

.status { color: var(--ir-muted, #9aa0a6); padding: 22px 4px; }
.link { color: var(--ir-accent, #00babc); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.thread { border-bottom: 1px solid rgba(var(--ir-ink, 255, 255, 255), 0.06); padding: 6px 0; }
.thread:last-child { border-bottom: 0; }
.replies, .reply-box { margin-left: 50px; }
.reply-box { padding: 4px 0 10px; }
.comment { display: flex; gap: 12px; padding: 12px 14px; }
.comment.reply { padding: 10px 14px; }
.comment.mine { background: linear-gradient(90deg, rgba(var(--ir-accent-rgb, 0, 186, 188), 0.07), transparent 60%); border-radius: 12px; }
.avatar {
  flex: none; width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center;
  font-size: 14px; font-weight: 600; text-transform: uppercase; text-decoration: none; color: #fff;
  background: hsl(var(--h) 45% 38%);
}
.reply .avatar { width: 32px; height: 32px; font-size: 12px; }
.avatar { overflow: hidden; }
.avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
span.avatar { background: rgba(var(--ir-ink, 255, 255, 255), 0.08); }
.main { flex: 1; min-width: 0; }
.meta { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; margin-bottom: 4px; font-size: 14px; color: var(--ir-muted, #9aa0a6); }
.meta .login { font-size: 16px; margin-right: 2px; }
.sep { opacity: 0.5; }
.mark { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; font-variant-numeric: tabular-nums; }
.mark svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; align-self: center; }
.mark.ok { color: #5cb85c; }
.mark.ko { color: #e0585b; }
.note { white-space: nowrap; }
.login { font-weight: 600; color: inherit; text-decoration: none; }
.login:hover { color: var(--ir-accent, #00babc); }
.when { font-size: 14px; color: var(--ir-muted, #9aa0a6); }
.deleted { margin: 6px 0; color: var(--ir-muted, #9aa0a6); font-style: italic; }
.actions { display: flex; gap: 4px; margin-top: 4px; margin-left: -8px; flex-wrap: wrap; }
.actions button { font-size: 14px; color: var(--ir-muted, #9aa0a6); background: none; border: 0; border-radius: 8px; padding: 4px 8px; cursor: pointer; }
.actions button:hover:not(:disabled) { background: rgba(var(--ir-ink, 255, 255, 255), 0.06); color: var(--ir-text, #e8eaed); }
.actions button:disabled { cursor: default; opacity: 0.6; }
.helpful[aria-pressed="true"] { color: var(--ir-accent, #00babc); }
.actions .danger:hover:not(:disabled), .actions .danger[data-sure="1"] { color: #f0696b; }

.md { overflow-wrap: anywhere; }
.md > :first-child { margin-top: 0; }
.md > :last-child { margin-bottom: 0; }
.md p, .md ul, .md ol, .md pre, .md blockquote { margin: 0 0 8px; }
.md h3, .md h4, .md h5 { margin: 10px 0 6px; font-weight: 600; }
.md h3 { font-size: 19px; } .md h4 { font-size: 17px; } .md h5 { font-size: 16px; }
.md ul, .md ol { padding-left: 22px; }
.md a { color: var(--ir-accent, #00babc); }
.md code { font: 14px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; background: rgba(var(--ir-ink, 255, 255, 255), 0.08); border-radius: 5px; padding: 1px 5px; }
.md pre { background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(var(--ir-ink, 255, 255, 255), 0.08); border-radius: 10px; padding: 10px 12px; overflow-x: auto; }
.md pre code { background: none; padding: 0; white-space: pre; }
.md blockquote { border-left: 3px solid rgba(var(--ir-ink, 255, 255, 255), 0.2); padding-left: 10px; color: var(--ir-muted, #9aa0a6); }
.md img { display: block; max-width: min(100%, 560px); max-height: 380px; border-radius: 10px; margin: 6px 0; }
:focus-visible { outline: 2px solid var(--ir-accent, #00babc); outline-offset: 2px; }
@media (max-width: 600px) { :host { padding: 8px 12px 20px; } .sort { margin-left: 0; } .replies, .reply-box { margin-left: 24px; } .hint { display: none; } }
`;

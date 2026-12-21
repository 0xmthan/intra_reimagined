// Window gestures follow VS Code's modal editor: independent edges/corners, a fixed opposite
// edge, header dragging with center snapping, and double-click to maximize or reset an axis.
// https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/parts/editor/modalEditorPart.ts
import { setHTML } from '../core/html';

type Rect = { left: number; top: number; width: number; height: number };
type Edge = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const EDGES: Edge[] = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const MAXIMIZE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1"/></svg>';
const RESTORE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 8V4h12v12h-4"/><rect x="4" y="8" width="12" height="12" rx="1"/></svg>';

/** The header's maximize button; setupWindow finds it by its class. */
export const MAXIMIZE_BUTTON = `<button class="btn maximize" type="button" title="Maximize" aria-label="Maximize" aria-pressed="false">${MAXIMIZE_ICON}</button>`;

/**
 * Makes a window movable, resizable and maximizable. The shadow root holds .bg > .window-frame >
 * .win with a header (the drag handle) and MAXIMIZE_BUTTON. Returns a function that undoes it.
 */
export function setupWindow(root: ShadowRoot) {
  const bg = root.querySelector<HTMLElement>('.bg')!;
  const frame = root.querySelector<HTMLElement>('.window-frame')!;
  const maximize = root.querySelector<HTMLButtonElement>('.maximize')!;
  const mobile = matchMedia('(max-width: 767px)');
  const events = new AbortController();
  const options = { signal: events.signal };
  let custom: Rect | undefined;
  let drag: { id: number; edge?: Edge; start: Rect; x: number; y: number; moved: boolean } | undefined;
  let suppressClick = false;
  let clickTimer: ReturnType<typeof setTimeout> | undefined;
  const maximized = () => bg.classList.contains('maximized');
  const bounds = () => ({ width: bg.clientWidth, height: bg.clientHeight });
  const read = (): Rect => {
    const r = frame.getBoundingClientRect();
    const b = bg.getBoundingClientRect();
    return { left: r.left - b.left, top: r.top - b.top, width: r.width, height: r.height };
  };
  const layout = (r: Rect) => {
    const b = bounds();
    const width = clamp(r.width, Math.min(400, b.width), b.width);
    const height = clamp(r.height, Math.min(300, b.height), b.height);
    const left = clamp(r.left, 0, b.width - width);
    const top = clamp(r.top, 0, b.height - height);
    custom = { left, top, width, height };
    Object.assign(frame.style, {
      position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
    });
  };
  const finish = () => {
    if (!drag) return;
    const { id, moved } = drag;
    drag = undefined;
    if (frame.hasPointerCapture(id)) frame.releasePointerCapture(id);
    bg.classList.remove('interacting');
    bg.style.removeProperty('--window-cursor');
    if (moved) {
      suppressClick = true;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => (suppressClick = false));
    }
  };
  const toggleMaximize = () => {
    finish();
    const full = bg.classList.toggle('maximized');
    if (!full && custom && !mobile.matches) layout(custom);
    const label = full ? 'Restore window' : 'Maximize';
    maximize.title = label;
    maximize.setAttribute('aria-label', label);
    maximize.setAttribute('aria-pressed', String(full));
    setHTML(maximize, full ? RESTORE_ICON : MAXIMIZE_ICON);
  };
  const interactive = (target: Element) => !!target.closest('button, input, a, select, textarea, [contenteditable]');

  for (const edge of EDGES) {
    const handle = document.createElement('div');
    handle.className = 'resize-handle';
    handle.dataset.edge = edge;
    handle.setAttribute('aria-hidden', 'true');
    frame.appendChild(handle);
  }
  frame.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || mobile.matches || maximized() || drag) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const edge = target.closest<HTMLElement>('.resize-handle')?.dataset.edge as Edge | undefined;
    if (!edge && (!target.closest('header') || interactive(target))) return;
    e.preventDefault();
    e.stopPropagation();
    drag = { id: e.pointerId, edge, start: read(), x: e.clientX, y: e.clientY, moved: false };
    frame.setPointerCapture(e.pointerId);
    bg.classList.add('interacting');
    bg.style.setProperty('--window-cursor', edge ? getComputedStyle(target).cursor : 'grabbing');
  }, options);
  frame.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < (drag.edge ? 1 : 4)) return;
    drag.moved = true;
    const { start: r, edge } = drag;
    const b = bounds();
    if (!edge) {
      let left = r.left + dx;
      let top = r.top + dy;
      const centerLeft = (b.width - r.width) / 2;
      const centerTop = (b.height - r.height) / 2;
      if (Math.abs(left - centerLeft) < 20) left = centerLeft;
      if (Math.abs(top - centerTop) < 20) top = centerTop;
      layout({ ...r, left, top });
      return;
    }
    // Calculate all edges from the starting rectangle, so hitting a limit never moves
    // the opposite edge or introduces a jump when the pointer changes direction.
    const minWidth = Math.min(400, b.width);
    const minHeight = Math.min(300, b.height);
    const left = edge.includes('w') ? clamp(r.left + dx, 0, r.left + r.width - minWidth) : r.left;
    const top = edge.includes('n') ? clamp(r.top + dy, 0, r.top + r.height - minHeight) : r.top;
    const right = edge.includes('e') ? clamp(r.left + r.width + dx, r.left + minWidth, b.width) : r.left + r.width;
    const bottom = edge.includes('s') ? clamp(r.top + r.height + dy, r.top + minHeight, b.height) : r.top + r.height;
    layout({ left, top, width: right - left, height: bottom - top });
  }, options);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    frame.addEventListener(type, (e) => { if (drag?.id === e.pointerId) finish(); }, options);
  }
  frame.addEventListener('click', (e) => {
    if (suppressClick && e.detail > 0) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, { ...options, capture: true });
  frame.addEventListener('dblclick', (e) => {
    const target = root.elementFromPoint(e.clientX, e.clientY); // e.target is the frame: it had the pointer captured
    if (!(target instanceof Element) || interactive(target) || mobile.matches) return;
    const edge = target.closest<HTMLElement>('.resize-handle')?.dataset.edge as Edge | undefined;
    if (edge && !maximized()) {
      const r = read();
      const b = bounds();
      const padding = getComputedStyle(bg);
      if (edge.includes('e') || edge.includes('w')) {
        r.width = Math.min(1400, b.width - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight));
        r.left = (b.width - r.width) / 2;
      }
      if (edge.includes('n') || edge.includes('s')) {
        r.height = Math.min(860, b.height - parseFloat(padding.paddingTop) - parseFloat(padding.paddingBottom));
        r.top = (b.height - r.height) / 2;
      }
      layout(r);
    } else if (target.closest('header')) {
      toggleMaximize();
    }
  }, options);
  maximize.addEventListener('click', toggleMaximize, options);
  window.addEventListener('resize', () => {
    finish();
    if (custom && !mobile.matches && !maximized()) layout(custom);
  }, options);

  return () => {
    finish();
    clearTimeout(clickTimer);
    events.abort();
  };
}

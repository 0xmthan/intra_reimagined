// The poster of an announcement about an event, tucked behind intra's event panel (#smartModal) with
// a part of it sticking out on the left (over the top when there's no room beside it, on phones).
// A click slides it out and brings it to the front, large; another puts it back behind the panel.
// Styles: .ir-event-poster in event-popup.css. logtime-events.ts adds it, and takes it away on closing.

const CLASS = 'ir-event-poster';
const EASE = 'cubic-bezier(.3, .7, .2, 1)';

interface Pose {
  x: number;
  y: number;
  turn: number;
  scale: number;
}
const css = (p: Pose) => `translate(${p.x}px, ${p.y}px) rotate(${p.turn}deg) scale(${p.scale})`;

let cleanUp: (() => void) | undefined;

export function removeEventPoster() {
  cleanUp?.();
  cleanUp = undefined;
}

const frame = () => new Promise(requestAnimationFrame);

export async function tuckEventPoster(modal: HTMLElement, src: string) {
  removeEventPoster();
  const dialog = modal.querySelector<HTMLElement>('.modal-dialog');
  const panel = dialog?.querySelector<HTMLElement>('.modal-content');
  if (!dialog || !panel) return;

  const life = new AbortController();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = CLASS;
  const img = document.createElement('img');
  img.alt = '';
  img.src = src;
  button.append(img);
  cleanUp = () => {
    life.abort();
    button.remove();
  };
  const gone = () => life.signal.aborted;

  await img.decode().catch(() => {});
  if (!img.naturalWidth || !img.naturalHeight) return;
  const ratio = img.naturalWidth / img.naturalHeight;
  // Bootstrap shows the panel a moment later; its size is only known then.
  for (const end = performance.now() + 5000; !gone() && !panel.offsetHeight && performance.now() < end; ) await frame();
  if (gone() || !panel.offsetHeight) return;

  /** Where it goes: positions from the dialog's top-left corner, at the size it has in front. */
  const measure = () => {
    const d = dialog.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(vw * 0.88, 560, vh * 0.86 * ratio);
    const height = width / ratio;
    const front: Pose = { x: vw / 2 - width / 2 - d.left, y: vh / 2 - height / 2 - d.top, turn: 0, scale: 1 };
    // Behind: small enough for the panel to hide the rest of it.
    const small = Math.min(width, 300, d.width * 0.6, Math.max(160, Math.min(400, panel.offsetHeight - 90)) * ratio);
    const beside = d.left >= 60;
    const peek = Math.min(small * 0.45, d.left - 14);
    const scale = small / width;
    const tucked: Pose = beside ? { x: -peek, y: 46, turn: -5, scale } : { x: 22, y: -40, turn: -3, scale };
    const hidden: Pose = beside ? { x: 24, y: 46, turn: 0, scale } : { x: 22, y: 24, turn: 0, scale };
    // All the way out, where it passes from behind the panel to in front of it.
    const out: Pose = beside ? { x: -small * 1.06, y: 30, turn: -8, scale } : { x: 22, y: -(small / ratio) * 1.04, turn: -4, scale };
    return { width, front, tucked, hidden, out };
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let inFront = false;
  let moving = false;
  const settle = () => {
    const m = measure();
    button.style.width = `${m.width}px`;
    button.style.transform = css(inFront ? m.front : m.tucked);
    button.style.zIndex = inFront ? '2' : '0';
    button.setAttribute('aria-pressed', String(inFront));
    button.setAttribute('aria-label', inFront ? 'Put the poster back behind the event' : 'Show the poster');
  };
  const play = async (frames: Keyframe[], duration: number) => {
    moving = true;
    settle(); // where it ends up
    if (!calm) await button.animate(frames, { duration }).finished.catch(() => {});
    moving = false;
  };

  button.addEventListener('click', () => {
    if (moving) return;
    const m = measure();
    inFront = !inFront;
    const [from, to] = inFront ? [m.tucked, m.front] : [m.front, m.tucked];
    const [under, over] = inFront ? ['0', '2'] : ['2', '0'];
    // It changes sides while it's clear of the panel.
    void play(
      [
        { transform: css(from), zIndex: under, easing: EASE },
        { transform: css(m.out), zIndex: under, offset: inFront ? 0.4 : 0.58 },
        { transform: css(m.out), zIndex: over, offset: inFront ? 0.4 : 0.58, easing: EASE },
        { transform: css(to), zIndex: over },
      ],
      680,
    );
  });
  window.addEventListener('resize', () => !moving && settle(), { signal: life.signal });

  dialog.prepend(button);
  const m = measure();
  void play(
    [
      { transform: css(m.hidden), opacity: 0 },
      { transform: css(m.hidden), opacity: 1, offset: 0.45, easing: EASE }, // the panel comes in first
      { transform: css(m.tucked), opacity: 1 },
    ],
    800,
  );
}

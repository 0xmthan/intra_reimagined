// Zoom and pan for the Milestones rings, through the SVG's viewBox: wheel or pinch to zoom, drag to
// pan, double-click to zoom in. A drag doesn't count as a click on a student.
type Box = { x: number; y: number; w: number; h: number };
const MAX = 12;

export function zoomPan(svg: SVGSVGElement, home: Box) {
  const vb = { ...home };
  const apply = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const toSvg = (cx: number, cy: number) => {
    const m = svg.getScreenCTM();
    return m ? new DOMPoint(cx, cy).matrixTransform(m.inverse()) : new DOMPoint(0, 0);
  };
  const scale = () => svg.getScreenCTM()?.a || 1;

  /** Zooms by `f` (>1 = in), keeping the point under (cx, cy) in place. */
  const zoom = (f: number, cx: number, cy: number) => {
    const w = Math.min(home.w * 1.2, Math.max(home.w / MAX, vb.w / f));
    const k = w / vb.w;
    const p = toSvg(cx, cy);
    vb.x = p.x - (p.x - vb.x) * k;
    vb.y = p.y - (p.y - vb.y) * k;
    vb.w = w;
    vb.h *= k;
    apply();
  };

  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoom(Math.exp(-d * 0.0015), e.clientX, e.clientY);
    },
    { passive: false },
  );
  svg.addEventListener('dblclick', (e) => zoom(2, e.clientX, e.clientY));

  const ptrs = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  svg.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) moved = 0;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  svg.addEventListener('pointermove', (e) => {
    const last = ptrs.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    last.x = e.clientX;
    last.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 4 && !svg.hasPointerCapture(e.pointerId)) {
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('drag');
    }
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d;
      return;
    }
    const s = scale();
    vb.x -= dx / s;
    vb.y -= dy / s;
    apply();
  });
  const up = (e: PointerEvent) => {
    ptrs.delete(e.pointerId);
    if (!ptrs.size) svg.classList.remove('drag');
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  // A drag that ends over a student isn't a click on them.
  svg.addEventListener('click', (e) => moved > 4 && (e.preventDefault(), e.stopPropagation()), true);

  return {
    /** Centres the view on (x, y), zoomed in enough to read logins. */
    focus(x: number, y: number) {
      const w = Math.min(vb.w, Math.max(home.w / MAX, 500));
      vb.h *= w / vb.w;
      vb.w = w;
      vb.x = x - w / 2;
      vb.y = y - vb.h / 2;
      apply();
    },
  };
}

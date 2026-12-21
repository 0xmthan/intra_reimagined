// The blackhole on the profile's deadline card while on probation (or the old blackhole system):
// drawn on a canvas behind the card's text, no images. An event horizon with its photon ring, an
// accretion disk seen almost edge-on (inner matter orbits faster, hotter and whiter; the side
// coming towards you brighter), the far side of the disk lensed into a halo over the top of the
// hole (and a faint one under it), and stars drifting in.
// It gets closer as the deadline does: the fewer days left, the bigger the hole, the faster and
// hotter the disk. Once blackholed, you're in it: a huge, slow hole with only embers left.
// One frame for prefers-reduced-motion; paused while off screen or in a hidden tab.
// Drawn with WebGL: the ~2,800 streak segments a frame go out in one instanced draw call (as
// Canvas 2D calls they cost ~50% CPU in Firefox). Without WebGL2, one still Canvas 2D frame.

const DISK_N = 700;
const STAR_N = 46;
const R_IN = 1.45; // disk inner edge, in horizon radii
const R_OUT = 3.7;
const TILT = 0.2; // how flat the disk looks (0 = edge-on)
const ROLL = -0.13; // the disk's slant, radians
const FAR_DAYS = 120; // this far out (or more), the hole is as small as it gets
const FRAME_MS = 1000 / 30;

interface Bit {
  r: number; // in horizon radii
  a: number;
  w: number; // speed jitter
  s: number; // size
  b: number; // brightness jitter
}
interface Star {
  r: number; // 0..1 of the card's diagonal
  a: number;
  s: number;
  t: number; // twinkle phase
}

/** Disk colours, cool (outer) → hot (inner), drawn additively. */
const STOPS: [number, number, number][] = [
  [150, 30, 20],
  [230, 70, 35],
  [255, 130, 50],
  [255, 185, 95],
  [255, 228, 175],
  [255, 250, 235],
];
function color(t: number): [number, number, number] {
  const x = Math.min(0.9999, Math.max(0, t)) * (STOPS.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const [a, b] = [STOPS[i], STOPS[i + 1]];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const newBit = (outer = false): Bit => ({
  // denser towards the inside, like a real disk
  r: outer ? rand(R_OUT - 0.4, R_OUT) : R_IN + (R_OUT - R_IN) * Math.pow(Math.random(), 1.6),
  a: rand(0, Math.PI * 2),
  w: rand(0.85, 1.15),
  s: rand(0.6, 1.4),
  b: rand(0.55, 1),
});
const newStar = (edge = false): Star => ({ r: edge ? rand(0.85, 1) : rand(0.15, 1), a: rand(0, Math.PI * 2), s: rand(0.4, 1.1), t: rand(0, 7) });

// Kept across re-renders of the card, so the disk doesn't restart each time the hero redraws.
const bits: Bit[] = Array.from({ length: DISK_N }, () => newBit());
const stars: Star[] = Array.from({ length: STAR_N }, () => newStar());
let shown = 0; // closeness as drawn: eases towards the target on first show
let stop: ((next?: HTMLCanvasElement | null) => void) | undefined;

/** How close the hole is, 0 (far) … 1 (at the deadline): grows faster as the last days go. */
export function closeness(days: number) {
  return 1 - Math.sqrt(Math.min(1, Math.max(0, days) / FAR_DAYS));
}

/** Starts the blackhole on `canvas` (data-days, data-gone); stops the previous one. */
export function attachBlackhole(canvas: HTMLCanvasElement | null) {
  stop?.(canvas);
  stop = undefined;
  if (!canvas) return;
  const gone = canvas.dataset.gone === '1';
  const target = gone ? 1 : closeness(Number(canvas.dataset.days));
  const gl = glRenderer(canvas);
  // Without WebGL2, one still frame: animated, the Canvas 2D path is what made the card so costly.
  const still = !gl || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const render = gl ?? canvasRenderer(canvas);
  if (!render) return;
  if (still) shown = target;

  let w = 0;
  let h = 0;
  let dpr = 1;
  const size = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };

  let visible = true;
  let raf = 0;
  let last = performance.now() - FRAME_MS;
  const frame = (now: number) => {
    raf = 0;
    if (!canvas.isConnected) return cleanup();
    // An ambient animation: 30 fps is plenty, and a 120 Hz display would otherwise draw 4× as much.
    if (!still && now - last < FRAME_MS - 2) {
      if (visible && !document.hidden) raf = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!w || !h) size();
    if (w && h) {
      shown += (target - shown) * (1 - Math.exp(-dt * 2.2));
      render.draw(scene(w, h, shown, gone, still ? 0 : dt, now / 1000), dpr);
    }
    if (!still && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf && !still && visible && !document.hidden) {
      last = performance.now() - FRAME_MS;
      raf = requestAnimationFrame(frame);
    }
  };

  const ro = new ResizeObserver(() => {
    size();
    if (still || !raf) frame(performance.now());
  });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    kick();
  });
  io.observe(canvas);
  document.addEventListener('visibilitychange', kick);
  // The GPU can drop the context (driver reset, too many contexts): start over once it's back.
  const lost = (e: Event) => {
    e.preventDefault();
    cleanup();
  };
  const restored = () => {
    if (canvas.isConnected) attachBlackhole(canvas);
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  const cleanup = (next?: HTMLCanvasElement | null) => {
    cancelAnimationFrame(raf);
    raf = 0;
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', kick);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
    if (next !== canvas) render.dispose();
  };
  stop = cleanup;
  size();
  frame(performance.now());
}

// ---------- the scene: layout, motion, and the streaks as segments ----------

/** Per segment: x0 y0 x1 y1 (CSS px), width (CSS px), r g b (0…1), alpha. */
const SEG = 9;
let segs = new Float32Array(SEG * 4096);
let nseg = 0;
function push(x0: number, y0: number, x1: number, y1: number, width: number, r: number, g: number, b: number, a: number) {
  if (a <= 0.002) return;
  if ((nseg + 1) * SEG > segs.length) {
    const bigger = new Float32Array(segs.length * 2);
    bigger.set(segs);
    segs = bigger;
  }
  const i = nseg++ * SEG;
  segs[i] = x0;
  segs[i + 1] = y0;
  segs[i + 2] = x1;
  segs[i + 3] = y1;
  segs[i + 4] = width;
  segs[i + 5] = r;
  segs[i + 6] = g;
  segs[i + 7] = b;
  segs[i + 8] = Math.min(1, a);
}

interface Scene {
  w: number;
  h: number;
  cx: number;
  cy: number;
  rh: number;
  gone: boolean;
  /** The glow's alpha at its centre. */
  glow: number;
  /** The photon ring's alpha. */
  ring: number;
  /** Segments [0, back) go behind the hole (stars, far half, lensed halos), [back, nseg) in front. */
  back: number;
}

/** Moves everything by dt and lays out one frame; the segments land in `segs`. */
function scene(w: number, h: number, p: number, gone: boolean, dt: number, t: number): Scene {
  nseg = 0;
  // Where and how big: on the right, far and small; closer, bigger and drifting in.
  const S = Math.min(h, w * 0.62);
  const rh = gone ? S * 0.3 : S * (0.07 + 0.13 * p);
  const cx = gone ? w * 0.84 : w * (0.8 + 0.04 * p);
  const cy = h * (gone ? 0.56 : 0.54);
  const heat = gone ? 0.4 : 0.55 + 0.45 * p; // how hot the disk burns
  const spin = gone ? 0.25 : 0.7 + 1.6 * p;
  const cos = Math.cos(ROLL);
  const sin = Math.sin(ROLL);
  const at = (x: number, y: number): [number, number] => [cx + x * cos - y * sin, cy + x * sin + y * cos];

  // Stars, falling in, faster as it gets closer; they fade out as they near the hole.
  const diag = Math.hypot(w, h);
  for (const s of stars) {
    s.r -= dt * (0.004 + 0.03 * p) / Math.max(0.2, s.r);
    s.a += dt * 0.05 / Math.max(0.2, s.r);
    const d = s.r * diag;
    if (d < rh * 1.6) {
      Object.assign(s, newStar(true));
      continue;
    }
    const fade = Math.min(1, (d - rh * 1.6) / (rh * 2));
    const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + s.t);
    const x = cx + Math.cos(s.a) * d;
    const y = cy + Math.sin(s.a) * d + s.s / 2;
    push(x, y, x + s.s, y, s.s, 1, 236 / 255, 220 / 255, 0.5 * fade * tw);
  }

  // Move the disk: inner orbits faster (Kepler), and everything slowly spirals in.
  for (const b of bits) {
    b.a += dt * spin * b.w * Math.pow(b.r, -1.5) * 2.2;
    b.r -= dt * (0.015 + 0.07 * p) / b.r;
    if (b.r < R_IN * 0.92) Object.assign(b, newBit(true));
  }

  // Each bit is a short streak along its orbit (motion blur), two segments following the curve, so
  // the disk reads as smooth swirling rings; overlapping streaks add up to white where the disk is
  // dense and hot.
  const lw = Math.max(0.7, rh * 0.06);
  const streak = (b: Bit, pt: (a: number) => [number, number], alpha: number, width = 1) => {
    if (alpha <= 0.002) return;
    const hot = (1 - (b.r - R_IN) / (R_OUT - R_IN)) * heat; // 0 outer … 1 inner
    const len = Math.min(0.55, 0.16 + 0.5 * Math.pow(b.r, -1.5)) * (0.6 + 0.4 * spin);
    const [r, g, bl] = color(hot);
    const wd = lw * b.s * width * (0.6 + hot * 0.7);
    const [x0, y0] = pt(b.a - len);
    const [x1, y1] = pt(b.a - len / 2);
    const [x2, y2] = pt(b.a);
    push(x0, y0, x1, y1, wd, r / 255, g / 255, bl / 255, alpha);
    push(x1, y1, x2, y2, wd, r / 255, g / 255, bl / 255, alpha);
  };
  const onDisk = (b: Bit) => (a: number): [number, number] => at(Math.cos(a) * b.r * rh, Math.sin(a) * b.r * rh * TILT);
  // The lensed images ride circles around the hole: over the top, and a thinner one underneath.
  const onHalo = (rad: number, side: -1 | 1) => (a: number): [number, number] => {
    const c = Math.cos(a);
    return at(c * rad, side * Math.sqrt(Math.max(0, 1 - c * c)) * rad);
  };
  // Doppler beaming: the side coming towards you is brighter.
  const beam = (a: number) => 0.72 + 0.38 * Math.cos(a + 0.4);
  const edgeFade = (r: number) => Math.min(1, (R_OUT - r) / 0.6) * Math.min(1, (r - R_IN * 0.92) / 0.25);
  const base = gone ? 0.4 : 0.42 + 0.3 * p;

  // The far half of the disk (behind the hole), and its lensed images.
  for (const b of bits) {
    if (Math.sin(b.a) >= 0) continue;
    const a = base * b.b * beam(b.a) * edgeFade(b.r);
    streak(b, onDisk(b), a);
    streak(b, onHalo(rh * (1.07 + (b.r - R_IN) * 0.3), -1), a * 0.55, 0.7);
    streak(b, onHalo(rh * (1.03 + (b.r - R_IN) * 0.1), 1), a * 0.2, 0.5);
  }
  const back = nseg;
  // The near half, in front of the hole.
  for (const b of bits) {
    if (Math.sin(b.a) < 0) continue;
    streak(b, onDisk(b), base * 1.1 * b.b * beam(b.a) * edgeFade(b.r));
  }

  return { w, h, cx, cy, rh, gone, glow: gone ? 0.1 : 0.16 + 0.18 * p, ring: gone ? 0.35 : 0.55 + 0.35 * p, back };
}

// ---------- WebGL2 ----------

interface Renderer {
  draw(s: Scene, dpr: number): void;
  dispose(): void;
}

// A segment is a quad around it, a pixel wider all round, antialiased in the fragment shader.
const SEG_VS = `#version 300 es
in vec2 corner; // x: 0 at the start … 1 at the end; y: -1 … 1 across
in vec4 seg;
in float width;
in vec4 col;
uniform vec2 res; // CSS px
uniform float dpr;
out vec2 uv;
out float len;
out float wid;
out vec4 c;
void main() {
  vec2 p0 = seg.xy * dpr;
  vec2 d = seg.zw * dpr - p0;
  float L = length(d);
  vec2 u = L > 1e-4 ? d / L : vec2(1.0, 0.0);
  vec2 n = vec2(-u.y, u.x);
  float w = width * dpr;
  float hw = max(w, 1.0) * 0.5 + 1.0;
  float along = mix(-1.0, L + 1.0, corner.x);
  vec2 pos = p0 + u * along + n * (corner.y * hw);
  uv = vec2(along, corner.y * hw);
  len = L;
  wid = w;
  c = col;
  vec2 clip = pos / (res * dpr) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;
const SEG_FS = `#version 300 es
precision highp float;
in vec2 uv;
in float len;
in float wid;
in vec4 c;
out vec4 o;
void main() {
  // coverage across (thinner than a pixel: fainter) and at the two ends
  float across = clamp(max(wid, 1.0) * 0.5 + 0.5 - abs(uv.y), 0.0, 1.0) * min(wid, 1.0);
  float ends = clamp(min(uv.x, len - uv.x) + 0.5, 0.0, 1.0);
  float a = c.a * across * ends;
  o = vec4(c.rgb * a, a);
}`;
// Full-card effects: a radial gradient (glow, dark, the horizon's shadow) or the photon ring.
const FX_VS = `#version 300 es
in vec2 corner;
void main() {
  gl_Position = vec4(corner.x * 2.0 - 1.0, corner.y, 0.0, 1.0);
}`;
const FX_FS = `#version 300 es
precision highp float;
uniform int kind; // 0: gradient, 1: ring
uniform vec2 center; // CSS px
uniform float dpr;
uniform float height; // device px
uniform vec4 col0; // gradient: colour at rad.x … col1 at rad.y (straight alpha)
uniform vec4 col1;
uniform vec2 rad;
uniform vec4 ring; // radius, line width (CSS px), blur sigma (device px), alpha
out vec4 o;
float erf(float x) {
  float s = sign(x);
  x = abs(x);
  float t = 1.0 + x * (0.278393 + x * (0.230389 + x * (0.000972 + x * 0.078108)));
  t *= t;
  t *= t;
  return s * (1.0 - 1.0 / t);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, height - gl_FragCoord.y) / dpr;
  float d = distance(p, center);
  if (kind == 0) {
    vec4 k = mix(col0, col1, clamp((d - rad.x) / (rad.y - rad.x), 0.0, 1.0));
    o = vec4(k.rgb * k.a, k.a);
  } else {
    // The stroke, and its shadow: the stroke's band blurred by a gaussian (Canvas 2D's shadowBlur).
    float dd = abs(d - ring.x) * dpr;
    float w = ring.y * dpr;
    float s = max(ring.z, 0.001) * 1.41421356;
    float glow = 0.5 * (erf((dd + w * 0.5) / s) - erf((dd - w * 0.5) / s)) * 0.9 * ring.w;
    float line = clamp(max(w, 1.0) * 0.5 + 0.5 - dd, 0.0, 1.0) * min(w, 1.0) * ring.w;
    o = vec4(vec3(1.0, 160.0 / 255.0, 90.0 / 255.0) * glow + vec3(1.0, 225.0 / 255.0, 190.0 / 255.0) * line, glow + line);
  }
}`;

function glRenderer(canvas: HTMLCanvasElement): Renderer | undefined {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return undefined;
  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
      gl.deleteShader(sh);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.warn('[intra-reimagined] blackhole shader:', gl.getProgramInfoLog(p));
    return p;
  };
  const segP = program(SEG_VS, SEG_FS);
  const fxP = program(FX_VS, FX_FS);
  const u = (p: WebGLProgram, names: string[]) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const segU = u(segP, ['res', 'dpr']);
  const fxU = u(fxP, ['kind', 'center', 'dpr', 'height', 'col0', 'col1', 'rad', 'ring']);

  // The quad's corners, as a triangle strip.
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const inst = gl.createBuffer();

  const fxVao = gl.createVertexArray();
  gl.bindVertexArray(fxVao);
  const fxCorner = gl.getAttribLocation(fxP, 'corner');
  gl.enableVertexAttribArray(fxCorner);
  gl.vertexAttribPointer(fxCorner, 2, gl.FLOAT, false, 0, 0);

  const segVao = gl.createVertexArray();
  gl.bindVertexArray(segVao);
  const segCorner = gl.getAttribLocation(segP, 'corner');
  gl.enableVertexAttribArray(segCorner);
  gl.vertexAttribPointer(segCorner, 2, gl.FLOAT, false, 0, 0);
  const attrs = (['seg', 'width', 'col'] as const).map((n) => gl.getAttribLocation(segP, n));
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  for (const a of attrs) {
    gl.enableVertexAttribArray(a);
    gl.vertexAttribDivisor(a, 1);
  }
  /** Points the per-segment attributes at segment `first` of the buffer. */
  const from = (first: number) => {
    const o = first * SEG * 4;
    gl.vertexAttribPointer(attrs[0], 4, gl.FLOAT, false, SEG * 4, o);
    gl.vertexAttribPointer(attrs[1], 1, gl.FLOAT, false, SEG * 4, o + 16);
    gl.vertexAttribPointer(attrs[2], 4, gl.FLOAT, false, SEG * 4, o + 20);
  };
  gl.bindVertexArray(null);

  const segments = (first: number, count: number, sc: Scene, dpr: number) => {
    if (count <= 0) return;
    gl.useProgram(segP);
    gl.uniform2f(segU.res, sc.w, sc.h);
    gl.uniform1f(segU.dpr, dpr);
    gl.bindVertexArray(segVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    from(first);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  };
  const fx = (sc: Scene, dpr: number, set: () => void) => {
    gl.useProgram(fxP);
    gl.uniform2f(fxU.center, sc.cx, sc.cy);
    gl.uniform1f(fxU.dpr, dpr);
    gl.uniform1f(fxU.height, canvas.height);
    set();
    gl.bindVertexArray(fxVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const gradient = (sc: Scene, dpr: number, c0: number[], c1: number[], r0: number, r1: number) =>
    fx(sc, dpr, () => {
      gl.uniform1i(fxU.kind, 0);
      gl.uniform4fv(fxU.col0, c0);
      gl.uniform4fv(fxU.col1, c1);
      gl.uniform2f(fxU.rad, r0, r1);
    });
  const OVER = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // source-over (premultiplied)
  const ADD = () => gl.blendFunc(gl.ONE, gl.ONE); // 'lighter'

  return {
    draw(sc, dpr) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, segs.subarray(0, nseg * SEG), gl.STREAM_DRAW);

      // The glow it casts on the card, and the dark it pulls in around itself.
      OVER();
      gradient(sc, dpr, [1, 120 / 255, 60 / 255, sc.glow], [1, 80 / 255, 60 / 255, 0], sc.rh * 0.8, sc.rh * (sc.gone ? 4.2 : 4.8));
      if (sc.gone) gradient(sc, dpr, [0, 0, 0, 0.5], [0, 0, 0, 0], sc.rh, Math.hypot(sc.w, sc.h));
      // Stars, the far half of the disk and its lensed images.
      ADD();
      segments(0, sc.back, sc, dpr);
      // The event horizon: black, with a thin photon ring hugging it.
      OVER();
      gradient(sc, dpr, [0, 0, 0, 1], [0, 0, 0, 0], sc.rh * 0.9, sc.rh * 1.04);
      ADD();
      fx(sc, dpr, () => {
        gl.uniform1i(fxU.kind, 1);
        // shadowBlur is in device pixels (unaffected by the transform); its sigma is half of it
        gl.uniform4f(fxU.ring, sc.rh * 1.05, Math.max(0.8, sc.rh * 0.045), (sc.rh * 0.35) / 2, sc.ring);
      });
      // The near half, in front of the hole.
      segments(sc.back, nseg - sc.back, sc, dpr);
    },
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteBuffer(corners);
      gl.deleteBuffer(inst);
      gl.deleteVertexArray(fxVao);
      gl.deleteVertexArray(segVao);
      gl.deleteProgram(segP);
      gl.deleteProgram(fxP);
      // Free the context now rather than at GC: a page may only hold so many.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// ---------- Canvas 2D fallback (one still frame) ----------

function canvasRenderer(canvas: HTMLCanvasElement): Renderer | undefined {
  const g = canvas.getContext('2d');
  if (!g) return undefined;
  return {
    draw(sc, dpr) {
      const { w, h, cx, cy, rh } = sc;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.clearRect(0, 0, w, h);
      const glow = g.createRadialGradient(cx, cy, rh * 0.8, cx, cy, rh * (sc.gone ? 4.2 : 4.8));
      glow.addColorStop(0, `rgba(255, 120, 60, ${sc.glow.toFixed(3)})`);
      glow.addColorStop(1, 'rgba(255, 80, 60, 0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      if (sc.gone) {
        const dark = g.createRadialGradient(cx, cy, rh, cx, cy, Math.hypot(w, h));
        dark.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
        dark.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = dark;
        g.fillRect(0, 0, w, h);
      }
      const segments = (first: number, end: number) => {
        g.globalCompositeOperation = 'lighter';
        g.lineCap = 'round';
        for (let i = first * SEG; i < end * SEG; i += SEG) {
          g.globalAlpha = segs[i + 8];
          g.strokeStyle = `rgb(${(segs[i + 5] * 255) | 0},${(segs[i + 6] * 255) | 0},${(segs[i + 7] * 255) | 0})`;
          g.lineWidth = segs[i + 4];
          g.beginPath();
          g.moveTo(segs[i], segs[i + 1]);
          g.lineTo(segs[i + 2], segs[i + 3]);
          g.stroke();
        }
        g.globalAlpha = 1;
      };
      segments(0, sc.back);
      g.globalCompositeOperation = 'source-over';
      const shadow = g.createRadialGradient(cx, cy, rh * 0.9, cx, cy, rh * 1.04);
      shadow.addColorStop(0, '#000');
      shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = shadow;
      g.beginPath();
      g.arc(cx, cy, rh * 1.04, 0, Math.PI * 2);
      g.fill();
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = Math.max(0.8, rh * 0.045);
      g.shadowColor = 'rgba(255, 160, 90, 0.9)';
      g.shadowBlur = rh * 0.35;
      g.strokeStyle = `rgba(255, 225, 190, ${sc.ring.toFixed(3)})`;
      g.beginPath();
      g.arc(cx, cy, rh * 1.05, 0, Math.PI * 2);
      g.stroke();
      g.shadowBlur = 0;
      segments(sc.back, nseg);
      g.globalCompositeOperation = 'source-over';
    },
    dispose() {},
  };
}

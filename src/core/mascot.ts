// The picture on the setup popup (gate.ts): the planet from our logo (public/icon.svg) with a face,
// floating among a few stars. Fills its box, whatever the shape; the planet stays in the middle.
export const MASCOT = `<svg class="mascot" viewBox="0 0 300 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#2d3340"/><stop offset="1" stop-color="#171a21"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#ff7a6b" stop-opacity=".3"/><stop offset="1" stop-color="#ff7a6b" stop-opacity="0"/></radialGradient>
    <linearGradient id="ball" x1="0.2" y1="0.05" x2="0.8" y2="0.95"><stop offset="0" stop-color="#ff9384"/><stop offset="0.45" stop-color="#ff7a6b"/><stop offset="1" stop-color="#e85c50"/></linearGradient>
    <mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="420">
      <rect width="300" height="420" fill="#fff"/>
      <path d="M264 214A114 28 0 0 1 36 214" fill="none" stroke="#000" stroke-width="23"/>
    </mask>
  </defs>
  <rect width="300" height="420" fill="url(#sky)"/>
  <circle cx="150" cy="210" r="172" fill="#fff" opacity=".025"/>
  <circle cx="150" cy="210" r="126" fill="#fff" opacity=".03"/>
  <circle cx="150" cy="210" r="150" fill="url(#glow)"/>
  <g fill="#fff">
    <circle cx="52" cy="142" r="2.5" opacity=".8"/><circle cx="250" cy="300" r="3" opacity=".7"/><circle cx="96" cy="318" r="2" opacity=".7"/>
    <circle cx="206" cy="108" r="2" opacity=".8"/><circle cx="36" cy="268" r="2" opacity=".6"/><circle cx="266" cy="196" r="2" opacity=".6"/>
    <path d="M78 92q2 12 14 14q-12 2-14 14q-2-12-14-14q12-2 14-14Z" opacity=".9"/>
    <path d="M214 318q1.5 9 10.5 10.5q-9 1.5-10.5 10.5q-1.5-9-10.5-10.5q9-1.5 10.5-10.5Z" opacity=".8"/>
  </g>
  <g transform="translate(150 210) scale(.88) translate(-150 -210)"><g class="float">
    <circle cx="236" cy="128" r="13" fill="#d5dae4"/><circle cx="232" cy="125" r="3" fill="#aab2c2"/><circle cx="240" cy="132" r="2" fill="#aab2c2"/>
    <g transform="rotate(-16 150 210)" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round">
      <path d="M36 214A114 28 0 0 1 264 214"/>
      <g mask="url(#gap)" stroke="none"><circle cx="150" cy="210" r="71" fill="#23272f"/><circle cx="150" cy="210" r="70" fill="url(#ball)"/></g>
      <path d="M264 214A114 28 0 0 1 36 214"/>
    </g>
    <g transform="rotate(-6 150 190)">
      <g fill="#2b1512"><ellipse cx="127" cy="186" rx="6.5" ry="8.5"/><ellipse cx="171" cy="186" rx="6.5" ry="8.5"/></g>
      <g fill="#fff"><circle cx="129.5" cy="182.5" r="2.3"/><circle cx="173.5" cy="182.5" r="2.3"/></g>
      <g fill="#ffc4b8" opacity=".6"><ellipse cx="114" cy="201" rx="7" ry="4.5"/><ellipse cx="184" cy="201" rx="7" ry="4.5"/></g>
      <path d="M140 199q9 9 18 0" fill="none" stroke="#2b1512" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g></g>
</svg>`;

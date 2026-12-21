// Project pages (projects.intra.42.fr/projects/<slug>): intra's stats charts (team lifespan, marks by
// campus, flag distribution) fold away under "Useless random graphs", closed on every page load.
// Highcharts sizes a chart from its container, so opening the fold fires a resize: they redraw to fit.

export function foldProjectCharts() {
  if (location.hostname !== 'projects.intra.42.fr') return;
  const item = document.querySelector('#project-show [id^="project-chart-"]')?.closest<HTMLElement>('.project-desc-item');
  if (!item || item.querySelector(':scope > details.ir-charts')) return;

  const details = document.createElement('details');
  details.className = 'ir-charts';
  const summary = document.createElement('summary');
  summary.textContent = 'Useless random graphs';
  details.append(summary, ...item.childNodes);
  item.append(details);

  details.addEventListener('toggle', () => {
    if (details.open) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  });
}

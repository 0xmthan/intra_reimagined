// A student's page for a project (projects.intra.42.fr/projects/<slug>/projects_users/<id>): intra
// never says which evaluations flagged it "Outstanding project". From our server (the same data as
// the ★ on the home page's marks): a ★ per flag under the mark, saying who gave them, and a tag on
// each of those evaluators' evaluations. The server counts flags per project, over all its retries.
import { addTooltip } from '../ui/tooltip';
import { fetchOutstanding } from '../profile/data';

export async function addProjectOutstanding() {
  if (location.hostname !== 'projects.intra.42.fr') return;
  const slug = location.pathname.match(/^\/projects\/([^/]+)\/projects_users\/\d+\/?$/)?.[1];
  const show = document.querySelector('#project-show');
  // Whose page it is: the header's "<login>'s" link to their profile.
  const owner = show?.querySelector<HTMLAnchorElement>('.project-header h3 a[href*="/users/"]')?.href.match(/\/users\/([a-z0-9-]{1,32})\/?$/i)?.[1];
  if (!slug || !show || !owner || show.querySelector('.ir-outstanding')) return;

  const flags = (await fetchOutstanding(owner))?.[decodeURIComponent(slug)];
  if (!flags?.n) return;
  const { n, by } = flags;
  const what = `${n} outstanding flag${n === 1 ? '' : 's'}`;

  const box = show.querySelector('.project-status-box');
  if (box && !box.querySelector('.ir-outstanding')) {
    const stars = document.createElement('div');
    stars.className = 'ir-outstanding ir-outstanding-box';
    stars.textContent = '★'.repeat(Math.min(n, 5));
    stars.setAttribute('aria-label', by.length ? `${what} from ${by.join(', ')}` : what);
    addTooltip(stars, by.length ? [`${what} from`, by.join(', ')] : what, { style: 'v3' });
    box.append(stars);
  }

  for (const item of show.querySelectorAll('.correction-item')) {
    const link = item.querySelector<HTMLElement>('.corrected-header a[data-tooltip-login]');
    const login = link?.dataset.tooltipLogin;
    if (!login || !by.includes(login) || item.querySelector('.ir-outstanding-tag')) continue;
    const tag = document.createElement('span');
    tag.className = 'ir-outstanding-tag';
    tag.textContent = '★ Outstanding';
    tag.title = `${login} flagged this project outstanding`;
    link!.closest('b')?.after(tag);
  }
}

// Project pages (projects.intra.42.fr/projects/<slug>): what intra asks for before you can take it, said
// the way the Holy Graph does (holy-graph-rules.ts). Intra's own lines show when you point at it.

import { reasonsBlock, reasonsOnPage } from './holy-graph-rules';

export function explainProjectRules() {
  const slug = location.pathname.match(/^\/projects\/([^/]+)\/?$/)?.[1];
  if (location.hostname !== 'projects.intra.42.fr' || !slug) return;
  // An open or closed lock before each, green or red.
  const locks = [...document.querySelectorAll<HTMLElement>('#project-show .project-summary-item > span[class*="iconf-lock"]')];
  const item = locks[0]?.parentElement;
  if (!item || item.classList.contains('ir-project-rules')) return;
  const rules = locks.map((lock) => ({ sentence: lock.textContent!.trim(), met: lock.classList.contains('text-success') }));
  const reasons = reasonsOnPage(slug, rules);
  if (!reasons) return;
  const original = document.createElement('div');
  original.className = 'ir-project-rules-original';
  original.append(...item.childNodes);
  item.classList.add('ir-project-rules');
  item.tabIndex = 0; // for the keyboard, and a tap
  item.append(reasonsBlock(reasons), original);
}

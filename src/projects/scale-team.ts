// Evaluation form (projects.intra.42.fr/scale_teams/<id>/edit):
// - the team's photos link to each profile, so they open it and show the hover card;
// - the Git repository box shows the whole URL (selectable) with a visible copy icon;
// - an "OK all" text link above the questions answers every Yes/No question with Yes. It clicks
//   intra's own Yes labels, so intra's form logic runs as if each was picked by hand. Ratings,
//   flags and the comment stay manual.

const PROFILE = 'https://profile.intra.42.fr/users/';

export function addScaleTeam() {
  if (location.hostname !== 'projects.intra.42.fr' || !/^\/scale_teams\/\d+\/edit/.test(location.pathname)) return;
  linkTeamPhotos();
  tidyRepo();
  addOkAll();
}

function linkTeamPhotos() {
  for (const photo of document.querySelectorAll<HTMLElement>('.scale-section-infos .team-user-item > .bg-image-item')) {
    const login = photo.dataset.originalTitle || photo.getAttribute('title');
    if (!login || !/^[a-z0-9-]{1,32}$/i.test(login) || photo.parentElement instanceof HTMLAnchorElement) continue;
    const a = document.createElement('a');
    a.className = 'ir-team-photo';
    a.href = PROFILE + login;
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', login);
    // Our hover card replaces intra's login tooltip.
    photo.removeAttribute('data-toggle');
    photo.removeAttribute('title');
    photo.dataset.originalTitle = '';
    photo.replaceWith(a);
    a.append(photo);
    const name = document.createElement('span');
    name.className = 'ir-team-login';
    name.textContent = login;
    a.append(name);
  }
}

function tidyRepo() {
  const box = document.querySelector<HTMLElement>('.scale-section-infos .project-repo');
  const input = box?.querySelector<HTMLInputElement>('input.repo-url');
  const copy = box?.querySelector<HTMLElement>('.copy');
  if (!box || !input || !copy || box.classList.contains('ir-repo')) return;
  box.classList.add('ir-repo');
  // Disabled fields can't be selected; read-only ones can, and it has no name, so the form's the same.
  input.disabled = false;
  input.readOnly = true;
  input.addEventListener('focus', () => input.select());
  copy.title = 'Copy';
  copy.setAttribute('aria-label', 'Copy');
  copy.setAttribute('role', 'button');
  copy.tabIndex = 0;
  const doCopy = () => {
    void navigator.clipboard.writeText(input.value).then(() => {
      copy.classList.add('done'); // the icon turns green for a moment
      setTimeout(() => {
        copy.classList.remove('done');
      }, 1500);
    });
  };
  copy.addEventListener('click', doCopy);
  copy.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      doCopy();
    }
  });
}

function addOkAll() {
  const answers = document.querySelector<HTMLElement>('.scale-section-answers');
  if (!answers || answers.querySelector('.ir-ok-all')) return;
  const a = document.createElement('a');
  a.className = 'ir-ok-all';
  a.href = '#';
  a.textContent = 'OK all';
  a.title = 'Answer Yes to every question';
  a.addEventListener('click', (e) => {
    e.preventDefault();
    for (const input of answers.querySelectorAll<HTMLInputElement>('.scale-question-answers input.checkbox-input[value="1"]')) {
      if (!input.checked) document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(input.id)}"]`)?.click();
    }
  });
  answers.prepend(a);
}

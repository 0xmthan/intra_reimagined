// The one popup for whoever isn't all set, over the intra page they're on: use the classic profile,
// then log in with 42. Each page shows where they are, so it carries on after V3 is switched off.
// Accepting the terms comes after the login (terms.ts). "Not now" holds until the browser restarts (gate.ts); a corner button brings it back.
import { connect, getToken, wasLoggedIn } from './auth';
import { DEFAULT_API, getApiBase, setApiBase } from './api';
import { LOGIN, ask, dismiss, dismissed, loginPill, setupPill } from './gate';
import { justVisitingV3, leaveV3, openClassic } from './leave-v3';

const V3_SWITCH = '/v3_early_access';
const KEY = 'setup';
const SWITCH = 'Switch to classic';
const THANKS = 'Thank you for installing Intra Reimagined!';

/** `visiting`: on a V3 page with V3 switched off, so going to the classic one is all it takes. */
const steps = (classic: boolean, loggedIn: boolean, visiting = false) => [
  {
    title: 'Use the classic profile',
    text: classic ? "You're on it." : visiting ? "The redesign doesn't work on Profile V3." : "The redesign doesn't work on Profile V3. You can switch back any time in the intra's settings.",
    done: classic,
    button: visiting ? SWITCH : 'Turn off Profile V3',
    run: () => (visiting ? openClassic() : void leaveV3()),
  },
  {
    title: 'Log in with 42',
    text: loggedIn ? "You're logged in." : 'Turns on the redesign, with comments, friends and stats.',
    done: loggedIn,
    button: LOGIN,
    run: () => void connect(),
  },
];

interface Runtime {
  runtime: { sendMessage(msg: unknown): Promise<{ renewed?: boolean } | undefined> };
}
const ext = ((globalThis as { browser?: Runtime }).browser ?? (globalThis as { chrome?: Runtime }).chrome) as Runtime | undefined;

/** A login that ran out is renewed without asking, when 42 allows it (renew.ts). */
const renewed = async () => (await ext?.runtime.sendMessage({ type: 'ir-renew-login' }).catch(() => undefined))?.renewed === true;

/** A server picked in Settings that isn't the default: the popup says so and offers the way back (it may not be running, and Settings is out of reach without a login). */
const serverReset = () =>
  getApiBase() === DEFAULT_API
    ? undefined
    : { label: `Using ${getApiBase()}. Go back to the default server`, run: () => void setApiBase(DEFAULT_API).then(() => location.reload()) };

/** On the classic intra, without a login. */
export async function setUpLogin() {
  if (location.pathname.startsWith(V3_SWITCH)) return loginPill(popup); // they're here to turn V3 off: don't cover it
  if ((await wasLoggedIn()) && (await renewed())) return location.reload();
  if (await dismissed(KEY)) return loginPill(popup);
  return popup();
}

async function popup() {
  document.querySelector('intra-reimagined-login')?.remove();
  const again = await wasLoggedIn();
  const going = await ask({
    title: again ? 'Log in again' : 'Set up Intra Reimagined',
    body: again ? 'Thank you for using Intra Reimagined! Your login has ended, so log in with 42 to get the redesign back.' : `${THANKS} One step left, and your intra gets its new look.`,
    steps: again ? undefined : steps(true, false),
    primary: again ? LOGIN : undefined,
    secondary: 'Not now',
    reset: serverReset(),
  });
  if (going) return again ? void connect() : undefined; // a step's button does its own thing
  void dismiss(KEY);
  loginPill(popup);
}

/**
 * On profile-v3, which we don't redesign. intra sends everyone with "Profile V3" switched on here
 * from every classic page except its settings, so the first step goes there and switches it off (leave-v3.ts). The
 * login works from here too, and comes back here.
 */
export async function setUpClassic() {
  if (await dismissed(KEY)) return classicPill();
  return classicPopup();
}

const classicPill = async () => setupPill(classicPopup, (await getToken()) ? SWITCH : 'Set up');

async function classicPopup() {
  document.querySelector('intra-reimagined-login')?.remove();
  const [token, visiting] = await Promise.all([getToken(), justVisitingV3()]);
  const loggedIn = !!token;
  const going = await ask({
    title: 'Set up Intra Reimagined',
    body: `${THANKS} ${loggedIn ? 'One quick step' : 'Two quick steps'}, and your intra gets its new look.`,
    steps: steps(false, loggedIn, visiting),
    secondary: 'Not now',
    reset: serverReset(),
  });
  if (going) return; // a step's button does its own thing
  void dismiss(KEY);
  void classicPill();
}

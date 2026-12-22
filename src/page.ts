// Runs in the page's own world ("world": "MAIN" in the manifest), where intra's own objects are within
// reach, in Firefox and Chrome alike; the content script only shares the DOM with them. No extension
// APIs here. Only on the pages that need it: the Holy Graph.
import { PAGE_READY } from './core/page-script';
import { addHolyGraphInfo } from './projects/holy-graph';

document.addEventListener(PAGE_READY, addHolyGraphInfo, { once: true });

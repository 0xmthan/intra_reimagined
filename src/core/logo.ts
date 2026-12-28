// The logo, from its one source: public/icon.svg (also the server's: server/web/logo.ts). Only the
// files a browser or GitHub needs as they are stay apart: public/icon-*.png and docs/icon-dark.svg.
import svg from '../../public/icon.svg?raw';

export const LOGO = svg.trim().replace('<svg ', '<svg aria-hidden="true" ');

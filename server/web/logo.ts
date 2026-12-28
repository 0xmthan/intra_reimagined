// The logo on our pages, from its one source: the extension's public/icon.svg. The Docker image gets
// that file at /public/icon.svg (Dockerfile), the same place next to /app as in the repo.
import { readFileSync } from 'node:fs';

export const LOGO = readFileSync(new URL('../../public/icon.svg', import.meta.url), 'utf8').trim();

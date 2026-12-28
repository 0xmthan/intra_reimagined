// Who agreed to the Terms and the Privacy Policy, to which version and when (src/core/terms.ts asks).
//   GET /v1/me/terms                →  { version, agreed, before }: the current version, whether you agreed to it, and the one you agreed to before (or null)
//   PUT /v1/me/terms { version }    →  { version, agreed: true }; 409 when that isn't the current version anymore
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { send } from '../http/respond.ts';
import { BannerError, readBody } from '../lib/banners.ts';
import { TERMS_VERSION } from '../web/legal.ts';

const PATH = '/v1/me/terms';
export const isTermsWrite = (path: string, method: string | undefined) => path === PATH && method === 'PUT';

export async function termsRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname !== PATH) return false;
  const me = guard(ctx, req, res);
  if (!me) return true;
  const { db } = ctx;
  if (!db) {
    req.resume();
    send(res, 503, { error: 'this needs the database' });
    return true;
  }
  try {
    if (req.method !== 'PUT') {
      const before = await db.getTermsVersion(me);
      send(res, 200, { version: TERMS_VERSION, agreed: before === TERMS_VERSION, before }, { 'Cache-Control': 'no-store' });
      return true;
    }
    let version: unknown;
    try {
      version = (JSON.parse((await readBody(req, 256)).toString('utf8')) as { version?: unknown } | null)?.version;
    } catch (e) {
      if (e instanceof BannerError) {
        res.on('finish', () => req.socket.destroy()); // too big: the rest is never read
        send(res, e.status, { error: e.message }, { Connection: 'close' });
      } else send(res, 400, { error: 'expected JSON' });
      return true;
    }
    if (version !== TERMS_VERSION) {
      send(res, 409, { error: 'not the current version', version: TERMS_VERSION });
      return true;
    }
    await db.agreeToTerms(me, version);
    send(res, 200, { version, agreed: true });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'could not save' });
  }
  return true;
}

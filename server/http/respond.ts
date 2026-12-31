// Small helpers every route answers with.
import type { IncomingMessage, ServerResponse } from 'node:http';

export const DAY = 86_400_000;

export function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extra });
  res.end(JSON.stringify(body));
}

export function cors(req: IncomingMessage, res: ServerResponse, allowedOrigins: string[]) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    // Chrome asks before an https page may reach a server on this machine (127.0.0.1): the extension's
    // "Localhost" server in Settings. Only ever agreed to for a loopback address.
    if (req.headers['access-control-request-private-network'] === 'true' && /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host ?? ''))
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
}

// Behind Cloudflare (tunnel) the real client is in CF-Connecting-IP; other proxies set X-Forwarded-For.
export const clientIp = (req: IncomingMessage) =>
  (process.env.TRUST_PROXY
    ? String(req.headers['cf-connecting-ip'] ?? '') || String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
    : '') ||
  req.socket.remoteAddress ||
  'unknown';

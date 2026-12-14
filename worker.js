/**
 * J.A.R.V.I.S. // Affise Sentinel - прокси на Cloudflare Workers с логином.
 *
 * Страница на GitHub Pages публичная, но без входа она пустая:
 * все данные идут только через этот Worker и только с действующим токеном.
 *
 * Переменные Worker (Settings → Variables and Secrets), тип Secret для паролей/ключей:
 *   ALLOWED_ORIGIN  (text)   адрес страницы, напр. https://username.github.io  (можно несколько через запятую)
 *   AFFISE_BASE     (text)   напр. https://api-yournetwork.affise.com
 *   AFFISE_KEY      (secret) админский API-ключ Affise
 *   JARVIS_USER     (text)   логин
 *   JARVIS_PASS     (secret) пароль
 *   TOKEN_SECRET    (secret) любая длинная случайная строка (40+ символов)
 *   TOKEN_DAYS      (text)   необязательно, сколько дней живет вход (по умолчанию 30)
 */
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}
async function safeEqual(a, b) {
  // сравнение через хеши: одинаковое время независимо от совпадения
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
  const u = new Uint8Array(x), v = new Uint8Array(y); let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}
async function makeToken(env, user) {
  const days = Number(env.TOKEN_DAYS) || 30;
  const payload = b64u(enc.encode(JSON.stringify({ u: user, exp: Date.now() + days * 864e5 })));
  return payload + '.' + b64u(await hmac(env.TOKEN_SECRET, payload));
}
async function checkToken(env, token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return false;
  const good = b64u(await hmac(env.TOKEN_SECRET, payload));
  if (!(await safeEqual(good, sig))) return false;
  try { const p = JSON.parse(new TextDecoder().decode(fromB64u(payload))); return p.exp > Date.now() && p.u === env.JARVIS_USER; }
  catch { return false; }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': okOrigin ? origin : 'null',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Affise-Key',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (code, obj) => new Response(JSON.stringify(obj), { status: code, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (!okOrigin) return json(403, { status: 2, error: 'Origin не разрешен (ALLOWED_ORIGIN)' });
    for (const k of ['JARVIS_USER', 'JARVIS_PASS', 'TOKEN_SECRET']) if (!env[k]) return json(500, { status: 2, error: `В Worker не задана переменная ${k}` });

    const url = new URL(request.url);

    // ---- вход ----
    if (url.pathname === '/auth' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      const okU = await safeEqual(body.user || '', env.JARVIS_USER);
      const okP = await safeEqual(body.pass || '', env.JARVIS_PASS);
      if (!(okU && okP)) {
        await new Promise(r => setTimeout(r, 1500)); // тормозим перебор
        return json(401, { status: 2, auth: false, error: 'Неверный логин или пароль' });
      }
      return json(200, { status: 1, token: await makeToken(env, env.JARVIS_USER), hasKey: !!env.AFFISE_KEY, hasBase: !!env.AFFISE_BASE });
    }

    // ---- прокси в Affise ----
    if (request.method !== 'GET' || !url.pathname.startsWith('/3.0/')) return json(404, { status: 2, error: 'Не найдено' });
    const auth = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!(await checkToken(env, auth))) return json(401, { status: 2, auth: false, error: 'Нужен вход' });

    const key = env.AFFISE_KEY || (request.headers.get('X-Affise-Key') || '').trim();
    if (!key) return json(400, { status: 2, error: 'Нет API-ключа: задай AFFISE_KEY в Worker или ключ в настройках' });
    let base;
    try { base = new URL(env.AFFISE_BASE); } catch { return json(500, { status: 2, error: 'В Worker не задан AFFISE_BASE' }); }
    if (base.protocol !== 'https:') return json(500, { status: 2, error: 'AFFISE_BASE должен быть https' });

    try {
      const r = await fetch(`https://${base.hostname}${url.pathname}${url.search}`, { headers: { 'API-Key': key, 'Accept': 'application/json', 'User-Agent': 'JARVIS-Affise-Sentinel/1.1' } });
      return new Response(r.body, { status: r.status === 401 ? 502 : r.status, headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'no-store' } });
    } catch (e) {
      return json(502, { status: 2, error: 'Нет связи с Affise: ' + e.message });
    }
  },
};

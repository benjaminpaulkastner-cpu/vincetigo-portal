import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { GUEST_EMAIL, readMonthlyBilling } from './square.mjs';

// The legacy demo password was already public. Only this read-only sandbox identity
// accepts it. Setting GUEST_PASSWORD_HASH replaces the demo verifier completely.
const demoVerifier = 'pbkdf2-sha256$100000$vOb2eXA3-WryllVBVCxtzQ$_30ETLS0y-3JyPEetF1Rkfy20cjRgeUKQBMr5Icx8g4';
const identity = Object.freeze({ id: 'square-test-guest', role: 'guest', email: GUEST_EMAIL });
const lifetime = 3600;

function cookie(c) {
  const secure = new URL(c.req.url).protocol === 'https:';
  return { name: secure ? '__Host-vincetigo-test' : 'vincetigo-test', secure, path: '/', sameSite: 'Strict', httpOnly: true };
}
function verifier(env) {
  return env.GUEST_PASSWORD_HASH || demoVerifier;
}
async function sessionKey(value, env) {
  const bytes = new TextEncoder().encode(verifier(env) + ':' + value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
const now = () => Math.floor(Date.now() / 1000);
function token(c) {
  return getCookie(c, cookie(c).name);
}

export async function guestLogin(c, password, verifyPassword) {
  if (c.env.GUEST_DISABLED === 'true') return c.json({ error: 'Guest testing is paused.' }, 403);
  if (!await verifyPassword(password, verifier(c.env))) {
    return c.json({ error: 'Invalid email or password.' }, 401);
  }
  // A separate opaque session cannot be used as a resident/admin bearer token.
  const value = crypto.randomUUID() + crypto.randomUUID();
  const digest = await sessionKey(value, c.env);
  const db = c.env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS guest_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)').run();
  await db.batch([
    db.prepare('DELETE FROM guest_sessions WHERE expires <= ? OR digest = ?').bind(now(), await sessionKey(token(c) || '', c.env)),
    db.prepare('INSERT INTO guest_sessions (digest, expires) VALUES (?, ?)').bind(digest, now() + lifetime),
  ]);
  const { name, ...options } = cookie(c);
  setCookie(c, name, value, { ...options, maxAge: lifetime });
  return c.json({ user: identity, expiresIn: lifetime });
}

export async function guestSession(c) {
  const value = token(c);
  if (c.env.GUEST_DISABLED === 'true' || !value || value.length !== 72) return null;
  const row = await c.env.DB.prepare('SELECT expires FROM guest_sessions WHERE digest = ? AND expires > ?')
    .bind(await sessionKey(value, c.env), now()).first();
  return row ? identity : null;
}

export function guestRoutes(app) {
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    if (c.req.method === 'POST' && ['/api/login', '/api/guest/logout'].includes(c.req.path)) {
      const origin = c.req.header('Origin');
      if ((origin && origin !== new URL(c.req.url).origin) ||
          c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return c.json({ error: 'Use the resident portal to sign in.' }, 403);
      }
    }
    if (token(c) && !c.req.header('Authorization') &&
        !['/api/login', '/api/auth/me', '/api/guest/logout', '/api/guest/billing', '/api/health'].includes(c.req.path)) {
      return c.json({ error: 'Guest sessions only support test billing.' }, 403);
    }
    await next();
  });
  app.post('/api/guest/logout', async c => {
    const value = token(c);
    const { name, ...options } = cookie(c);
    deleteCookie(c, name, options);
    if (value && value.length === 72) {
      await c.env.DB.prepare('DELETE FROM guest_sessions WHERE digest = ?').bind(await sessionKey(value, c.env)).run();
    }
    return c.json({ ok: true });
  });
  app.get('/api/guest/billing', async c => {
    if (!await guestSession(c)) return c.json({ error: 'Sign in to your test account.' }, 401);
    try {
      return c.json(await readMonthlyBilling(c.env));
    } catch {
      return c.json({ state: 'unavailable', error: 'Square could not be verified. Try again or check the sandbox settings.' }, 502);
    }
  });
}

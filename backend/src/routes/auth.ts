import { Hono } from 'hono';
import { z } from 'zod';
import { AppVariables, Env } from '../env';
import {
  hashPassword,
  randomToken,
  sha256Hex,
  signJwt,
  verifyPassword,
} from '../lib/crypto';
import { requireAuth } from '../middleware/auth';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  deviceLabel: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceLabel: z.string().max(80).optional(),
});

async function issueTokens(
  env: Env,
  user: { id: string; name: string; email: string; system_role: 'owner' | 'member' },
  deviceLabel?: string
) {
  const accessToken = await signJwt(
    {
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.system_role,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24, // 24h for desktop convenience
    },
    env.JWT_SECRET
  );

  const refreshToken = randomToken(32);
  const refreshHash = await sha256Hex(refreshToken);
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 30).toISOString();

  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, refresh_token_hash, device_label, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(sessionId, user.id, refreshHash, deviceLabel ?? 'Story Studio Desktop', expiresAt, now.toISOString())
    .run();

  return { accessToken, refreshToken };
}

authRoutes.post('/register', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'بيانات التسجيل غير صالحة (كلمة المرور 8 أحرف على الأقل)' }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) {
    return c.json({ error: 'هذا البريد الإلكتروني مسجل بالفعل' }, 409);
  }

  // First user registered becomes system owner automatically
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) as total FROM users').first<{ total: number }>();
  const systemRole: 'owner' | 'member' = (countRow?.total ?? 0) === 0 ? 'owner' : 'member';

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, system_role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(id, parsed.data.name.trim(), email, passwordHash, systemRole, now)
    .run();

  const tokens = await issueTokens(
    c.env,
    { id, name: parsed.data.name.trim(), email, system_role: systemRole },
    parsed.data.deviceLabel
  );

  return c.json(
    {
      user: { id, name: parsed.data.name.trim(), email, systemRole },
      ...tokens,
    },
    201
  );
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'أدخل البريد الإلكتروني وكلمة المرور بشكل صحيح' }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = await c.env.DB.prepare(
    'SELECT id, name, email, password_hash, system_role FROM users WHERE email = ?'
  )
    .bind(email)
    .first<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      system_role: 'owner' | 'member';
    }>();

  if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
    return c.json({ error: 'بيانات الدخول غير صحيحة' }, 401);
  }

  const tokens = await issueTokens(c.env, user, parsed.data.deviceLabel);
  return c.json({
    user: { id: user.id, name: user.name, email: user.email, systemRole: user.system_role },
    ...tokens,
  });
});

authRoutes.post('/refresh', async (c) => {
  const body = await c.req.json<{ refreshToken?: string }>().catch(() => ({} as { refreshToken?: string }));
  const refreshToken = body.refreshToken ?? '';
  if (!refreshToken) return c.json({ error: 'Refresh token مفقود' }, 400);

  const hash = await sha256Hex(refreshToken);
  const session = await c.env.DB.prepare(
    `SELECT s.id, s.expires_at, u.id as user_id, u.name, u.email, u.system_role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.refresh_token_hash = ?`
  )
    .bind(hash)
    .first<{
      id: string;
      expires_at: string;
      user_id: string;
      name: string;
      email: string;
      system_role: 'owner' | 'member';
    }>();

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً' }, 401);
  }

  const accessToken = await signJwt(
    {
      sub: session.user_id,
      name: session.name,
      email: session.email,
      role: session.system_role,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    },
    c.env.JWT_SECRET
  );

  return c.json({
    accessToken,
    user: {
      id: session.user_id,
      name: session.name,
      email: session.email,
      systemRole: session.system_role,
    },
  });
});

authRoutes.post('/logout', async (c) => {
  const body = await c.req.json<{ refreshToken?: string }>().catch(() => ({} as { refreshToken?: string }));
  if (body.refreshToken) {
    const hash = await sha256Hex(body.refreshToken);
    await c.env.DB.prepare('DELETE FROM sessions WHERE refresh_token_hash = ?').bind(hash).run();
  }
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (c) => {
  return c.json({ user: c.get('user') });
});

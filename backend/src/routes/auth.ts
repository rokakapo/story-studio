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

// Public: preview an invitation link before the invited user sets their password
authRoutes.get('/invite/:token', async (c) => {
  const token = c.req.param('token').trim();
  if (!token) return c.json({ error: 'رابط الدعوة غير صالح' }, 400);
  const hash = await sha256Hex(token);

  const inv = await c.env.DB.prepare(
    `SELECT i.id, i.name, i.email, i.role, i.expires_at, i.accepted_at, p.title as project_title
     FROM invitations i
     JOIN projects p ON p.id = i.project_id
     WHERE i.token_hash = ?`
  )
    .bind(hash)
    .first<{
      id: string;
      name: string;
      email: string;
      role: string;
      expires_at: string;
      accepted_at: string | null;
      project_title: string;
    }>();

  if (!inv) return c.json({ error: 'رابط الدعوة غير موجود أو غير صالح' }, 404);
  if (inv.accepted_at) return c.json({ error: 'تم استخدام رابط الدعوة هذا بالفعل' }, 410);
  if (new Date(inv.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'انتهت صلاحية رابط الدعوة' }, 410);
  }

  return c.json({
    invitation: {
      name: inv.name,
      email: inv.email,
      role: inv.role,
      projectTitle: inv.project_title,
      expiresAt: inv.expires_at,
    },
  });
});

// Public: invited user confirms their name, sets their own password, and joins the project
const acceptInviteSchema = z.object({
  token: z.string().min(10),
  name: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  deviceLabel: z.string().max(80).optional(),
});

authRoutes.post('/accept-invite', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = acceptInviteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'تأكد من الاسم وكلمة المرور (8 أحرف على الأقل)' }, 400);
  }

  const hash = await sha256Hex(parsed.data.token.trim());
  const inv = await c.env.DB.prepare(
    `SELECT id, project_id, email, role, expires_at, accepted_at
     FROM invitations WHERE token_hash = ?`
  )
    .bind(hash)
    .first<{
      id: string;
      project_id: string;
      email: string;
      role: string;
      expires_at: string;
      accepted_at: string | null;
    }>();

  if (!inv) return c.json({ error: 'رابط الدعوة غير صالح' }, 404);
  if (inv.accepted_at) return c.json({ error: 'تم قبول هذه الدعوة مسبقاً — يرجى تسجيل الدخول' }, 409);
  if (new Date(inv.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'انتهت صلاحية رابط الدعوة' }, 410);
  }

  const now = new Date().toISOString();
  const cleanName = parsed.data.name.trim();
  const email = inv.email.trim().toLowerCase();

  const existingUser = await c.env.DB.prepare(
    'SELECT id, name, email, system_role FROM users WHERE email = ?'
  )
    .bind(email)
    .first<{ id: string; name: string; email: string; system_role: 'owner' | 'member' }>();

  if (existingUser) {
    // Attach the existing account to the project with the invited role, then ask them to sign in
    // with their own password so an invite link can never bypass password auth for existing accounts.
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO project_members (project_id, user_id, role, added_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`
      ).bind(inv.project_id, existingUser.id, inv.role, now),
      c.env.DB.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').bind(now, inv.id),
    ]);
    return c.json(
      {
        error: 'هذا البريد مسجل بالفعل — تمت إضافتك للمشروع، يرجى تسجيل الدخول بكلمة مرورك الحالية.',
        alreadyRegistered: true,
      },
      409
    );
  }

  const newId = crypto.randomUUID();
  const passwordHash = await hashPassword(parsed.data.password);
  await c.env.DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, system_role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(newId, cleanName, email, passwordHash, 'member', now)
    .run();
  const user: { id: string; name: string; email: string; system_role: 'owner' | 'member' } = {
    id: newId,
    name: cleanName,
    email,
    system_role: 'member',
  };

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO project_members (project_id, user_id, role, added_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`
    ).bind(inv.project_id, user.id, inv.role, now),
    c.env.DB.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').bind(now, inv.id),
  ]);

  const tokens = await issueTokens(c.env, user, parsed.data.deviceLabel);
  return c.json({
    user: { id: user.id, name: user.name, email: user.email, systemRole: user.system_role },
    projectId: inv.project_id,
    ...tokens,
  });
});

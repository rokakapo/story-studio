import { Hono } from 'hono';
import { z } from 'zod';
import { AppVariables, Env, ProjectRole } from '../env';
import { verifyJwt, randomToken, sha256Hex } from '../lib/crypto';
import { requireAuth } from '../middleware/auth';
import { cleanData, extractImages, recordActivity, saveExistingProject, storeImages, withTeam } from '../lib/projectStore';

export const projectRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// WebSocket endpoint authenticates via ?token= query param (browsers cannot set WS Authorization headers)
projectRoutes.get('/:id/ws', async (c) => {
  const token = c.req.query('token') ?? '';
  const payload = await verifyJwt(token, c.env.JWT_SECRET);
  if (!payload) {
    return c.json({ error: 'غير مصرح للاتصال بغرفة المشروع' }, 401);
  }
  const projectId = c.req.param('id');
  const member = await c.env.DB.prepare(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, payload.sub)
    .first();
  if (!member) {
    return c.json({ error: 'غير مصرح لك بالوصول لهذا المشروع' }, 403);
  }
  const id = c.env.PROJECT_ROOM.idFromName(projectId);
  const stub = c.env.PROJECT_ROOM.get(id);
  return stub.fetch(c.req.raw);
});

projectRoutes.use('*', requireAuth);

const ROLE_ENUM = z.enum([
  'owner',
  'director',
  'producer',
  'creative_director',
  'writer',
  'prompt_engineer',
  'character_designer',
  'storyboard_artist',
  'concept_artist',
  'cinematographer',
  'ai_video_artist',
  'motion_graphics',
  'vfx_artist',
  'colorist',
  'editor',
  'sound_designer',
  'voice_artist',
  'viewer',
]);

async function getMemberRole(
  env: Env,
  projectId: string,
  userId: string
): Promise<ProjectRole | null> {
  const row = await env.DB.prepare(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, userId)
    .first<{ role: ProjectRole }>();
  return row?.role ?? null;
}

async function broadcastUpdate(env: Env, projectId: string, event: Record<string, unknown>) {
  try {
    const id = env.PROJECT_ROOM.idFromName(projectId);
    const stub = env.PROJECT_ROOM.get(id);
    await stub.fetch('https://room.internal/broadcast', {
      method: 'POST',
      body: JSON.stringify(event),
    });
  } catch {
    // Non-blocking broadcast
  }
}

// List projects the current user belongs to
projectRoutes.get('/', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.title, p.subtitle, p.version, p.archived, p.updated_at, p.data_json, pm.role as my_role
     FROM projects p
     JOIN project_members pm ON pm.project_id = p.id
     WHERE pm.user_id = ?
     ORDER BY p.updated_at DESC`
  )
    .bind(user.id)
    .all<{
      id: string;
      title: string;
      subtitle: string;
      version: number;
      archived: number;
      updated_at: string;
      data_json: string;
      my_role: ProjectRole;
    }>();

  const rows = await Promise.all(
    (results ?? []).map(async (r) => ({
      ...r,
      parsed: await withTeam(c.env, r.id, JSON.parse(r.data_json) as Record<string, unknown>),
    }))
  );

  return c.json({
    projects: rows.map((r) => {
      const parsedData = r.parsed;
      const canManage = ROLE_MANAGERS.includes(r.my_role);
      if (!canManage && Array.isArray(parsedData.team)) {
        parsedData.team = parsedData.team.map((member) => {
          if (member && typeof member === 'object') {
            const { inviteUrl: _hidden, ...rest } = member as Record<string, unknown>;
            return rest;
          }
          return member;
        });
      }
      return {
        id: r.id,
        title: r.title,
        subtitle: r.subtitle,
        version: r.version,
        archived: Boolean(r.archived),
        updatedAt: r.updated_at,
        myRole: r.my_role,
        data: parsedData,
      };
    }),
  });
});

// Upsert / sync a full project snapshot. Updates are three-way merged against `base`,
// the last server snapshot the client edited, so nobody's work is overwritten.
const upsertSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional().default(''),
  archived: z.boolean().optional().default(false),
  data: z.record(z.unknown()),
  base: z.record(z.unknown()).optional(),
  source: z.enum(['app', 'mcp']).optional().default('app'),
});

function visibleData(data: Record<string, unknown>, role: string) {
  if (ROLE_MANAGERS.includes(role) || !Array.isArray(data.team)) return data;
  return {
    ...data,
    team: data.team.map((member) => {
      const { inviteUrl: _hidden, ...rest } = member as Record<string, unknown>;
      return rest;
    }),
  };
}

projectRoutes.put('/:id', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = upsertSchema.safeParse({ ...body, id: projectId });
  if (!parsed.success) {
    return c.json({ error: 'بيانات المشروع غير صالحة' }, 400);
  }
  const { base, source, title, subtitle, archived } = parsed.data;
  const incoming = { ...parsed.data.data, id: projectId, title, subtitle, archived };

  const existing = await c.env.DB.prepare('SELECT id FROM projects WHERE id = ?')
    .bind(projectId)
    .first();

  if (!existing) {
    const now = new Date().toISOString();
    const images = new Map();
    const data = (await extractImages(projectId, cleanData(incoming), images)) as Record<string, unknown>;
    await c.env.DB.batch([
      c.env.DB.prepare(
        'INSERT INTO projects (id, owner_id, title, subtitle, data_json, version, archived, updated_at, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)'
      ).bind(projectId, user.id, title, subtitle, JSON.stringify(data), archived ? 1 : 0, now, now),
      c.env.DB.prepare(
        'INSERT INTO project_members (project_id, user_id, role, added_at) VALUES (?, ?, ?, ?)'
      ).bind(projectId, user.id, 'owner', now),
    ]);
    await storeImages(c.env, projectId, user.id, images);
    await recordActivity(c.env, projectId, user.id, source, [
      { action: 'add', kind: 'project', id: 'project', name: title, fields: [] },
    ]);
    return c.json({ ok: true, id: projectId, version: 1, updatedAt: now, data, conflicts: [] }, 201);
  }

  const role = await getMemberRole(c.env, projectId, user.id);
  if (!role || role === 'viewer') {
    return c.json({ error: 'ليست لديك صلاحية لتعديل هذا المشروع' }, 403);
  }
  // Older app versions would overwrite other people's work
  if (!base) {
    return c.json({ error: 'حدّث التطبيق لآخر إصدار لحفظ التعديلات' }, 428);
  }

  const saved = await saveExistingProject(c.env, projectId, user.id, source, incoming, base, role);
  if (!saved) return c.json({ error: 'المشروع غير موجود' }, 404);

  if (saved.changed) {
    await broadcastUpdate(c.env, projectId, {
      type: 'project.updated',
      projectId,
      version: saved.version,
      by: user.name,
      updatedAt: saved.updatedAt,
    });
  }

  return c.json({
    ok: true,
    id: projectId,
    version: saved.version,
    updatedAt: saved.updatedAt,
    data: visibleData(saved.data, role),
    conflicts: saved.conflicts,
    rejected: saved.rejected,
  });
});

projectRoutes.get('/:id/activity', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const role = await getMemberRole(c.env, projectId, user.id);
  if (!role) return c.json({ error: 'غير مصرح لك بعرض سجل هذا المشروع' }, 403);

  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.action, a.details_json, a.created_at, a.user_id, u.name AS user_name
     FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.project_id = ? AND a.action != 'project.updated'
     ORDER BY a.created_at DESC LIMIT 60`
  )
    .bind(projectId)
    .all<{ id: string; action: string; details_json: string; created_at: string; user_id: string; user_name: string }>();

  return c.json({
    activity: (results ?? []).map((r) => ({
      id: r.id,
      action: r.action,
      at: r.created_at,
      userId: r.user_id,
      userName: r.user_name ?? '',
      ...(JSON.parse(r.details_json || '{}') as Record<string, unknown>),
      entryId: r.id,
    })),
  });
});

const ROLE_MANAGERS = ['owner', 'director', 'producer', 'creative_director'];
projectRoutes.get('/:id/members', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const role = await getMemberRole(c.env, projectId, user.id);
  if (!role) return c.json({ error: 'غير مصرح لك بعرض فريق هذا المشروع' }, 403);

  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, pm.role, pm.added_at
     FROM project_members pm
     JOIN users u ON u.id = pm.user_id
     WHERE pm.project_id = ?
     ORDER BY pm.added_at ASC`
  )
    .bind(projectId)
    .all();

  return c.json({ members: results ?? [], myRole: role });
});

// Add member or update role (owner / director / producer only)
const memberSchema = z.object({
  email: z.string().email(),
  role: ROLE_ENUM,
});

projectRoutes.post('/:id/members', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const myRole = await getMemberRole(c.env, projectId, user.id);
  if (!myRole || !ROLE_MANAGERS.includes(myRole)) {
    return c.json({ error: 'إدارة الأدوار متاحة فقط للمالك أو المخرج أو المنتج أو المخرج الإبداعي' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = memberSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'بيانات العضو أو الدور غير صالحة' }, 400);

  const target = await c.env.DB.prepare('SELECT id, name, email FROM users WHERE email = ?')
    .bind(parsed.data.email.trim().toLowerCase())
    .first<{ id: string; name: string; email: string }>();

  if (!target) {
    return c.json({ error: 'المستخدم غير مسجل بعد — اطلب منه إنشاء حساب من نافذة تسجيل الدخول أولاً' }, 404);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO project_members (project_id, user_id, role, added_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(project_id, user_id) DO UPDATE SET role = excluded.role`
  )
    .bind(projectId, target.id, parsed.data.role, now)
    .run();

  return c.json({
    ok: true,
    member: { id: target.id, name: target.name, email: target.email, role: parsed.data.role, added_at: now },
  });
});

projectRoutes.delete('/:id/members/:memberId', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const memberId = c.req.param('memberId');
  const myRole = await getMemberRole(c.env, projectId, user.id);
  if (!myRole || !ROLE_MANAGERS.includes(myRole)) {
    return c.json({ error: 'غير مصرح لك بحذف الأعضاء' }, 403);
  }
  if (memberId === user.id) {
    return c.json({ error: 'لا يمكنك حذف نفسك من المشروع' }, 400);
  }
  await c.env.DB.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?')
    .bind(projectId, memberId)
    .run();
  return c.json({ ok: true });
});

// Create a referral/onboarding invitation link for a team member
const inviteSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  role: ROLE_ENUM,
});

projectRoutes.post('/:id/invitations', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('id');
  const myRole = await getMemberRole(c.env, projectId, user.id);
  if (!myRole || !ROLE_MANAGERS.includes(myRole)) {
    return c.json({ error: 'إنشاء روابط الدعوة متاح فقط للمالك أو المخرج أو المنتج أو المخرج الإبداعي' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'تأكد من إدخال الاسم والبريد الإلكتروني والدور بشكل صحيح' }, 400);
  }

  const rawToken = randomToken(24);
  const tokenHash = await sha256Hex(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7).toISOString(); // 7 days
  const email = parsed.data.email.trim().toLowerCase();

  await c.env.DB.prepare(
    `INSERT INTO invitations (id, project_id, name, email, role, token_hash, invited_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, projectId, parsed.data.name.trim(), email, parsed.data.role, tokenHash, user.id, expiresAt, now.toISOString())
    .run();

  const inviteUrl = `https://story-studio-web.pages.dev/?invite=${encodeURIComponent(rawToken)}`;

  return c.json(
    {
      ok: true,
      id,
      token: rawToken,
      inviteUrl,
      name: parsed.data.name.trim(),
      email,
      role: parsed.data.role,
      expiresAt,
    },
    201
  );
});

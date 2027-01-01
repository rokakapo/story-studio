import { Hono } from 'hono';
import { AppVariables, Env } from '../env';
import { requireAuth } from '../middleware/auth';
import { canEdit } from '../../../src/lib/permissions';

export const assetRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

assetRoutes.use('*', requireAuth);

const MAX_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per asset

assetRoutes.post('/:projectId', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('projectId');

  const member = await c.env.DB.prepare(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, user.id)
    .first<{ role: string }>();

  if (!member || !canEdit(member.role, 'files')) {
    return c.json({ error: 'غير مصرح لك برفع ملفات لهذا المشروع' }, 403);
  }

  const form = await c.req.formData();
  const file = form.get('file') as File | string | null;
  if (!file || typeof file === 'string') {
    return c.json({ error: 'لم يتم إرفاق ملف' }, 400);
  }
  if (file.size > MAX_SIZE_BYTES) {
    return c.json({ error: 'حجم الملف يتجاوز الحد الأقصى (50 ميجا)' }, 413);
  }

  const category = String(form.get('category') ?? 'مستندات وإنتاج');
  const sceneId = form.get('sceneId') ? String(form.get('sceneId')) : null;
  const characterId = form.get('characterId') ? String(form.get('characterId')) : null;
  const assetId = crypto.randomUUID();
  const safeName = file.name.replace(/[^\w.\-\u0600-\u06FF]/g, '_');
  const r2Key = `projects/${projectId}/${assetId}-${safeName}`;

  await c.env.ASSETS.put(r2Key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'application/octet-stream' },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO assets (id, project_id, uploaded_by, r2_key, filename, category, mime_type, size_bytes, scene_id, character_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      assetId,
      projectId,
      user.id,
      r2Key,
      file.name,
      category,
      file.type || 'application/octet-stream',
      file.size,
      sceneId,
      characterId,
      now
    )
    .run();

  return c.json({ ok: true, id: assetId, r2Key, filename: file.name, sizeBytes: file.size }, 201);
});

assetRoutes.get('/:projectId/:assetId', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('projectId');
  const assetId = c.req.param('assetId');

  const member = await c.env.DB.prepare(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, user.id)
    .first();
  if (!member) return c.json({ error: 'غير مصرح لك بتحميل هذا الملف' }, 403);

  const meta = await c.env.DB.prepare(
    'SELECT r2_key, filename, mime_type FROM assets WHERE id = ? AND project_id = ?'
  )
    .bind(assetId, projectId)
    .first<{ r2_key: string; filename: string; mime_type: string }>();

  if (!meta) return c.json({ error: 'الملف غير موجود' }, 404);

  const obj = await c.env.ASSETS.get(meta.r2_key);
  if (!obj) return c.json({ error: 'تعذر العثور على الملف في R2' }, 404);

  return new Response(obj.body, {
    headers: {
      'Content-Type': meta.mime_type,
      'Content-Disposition': `inline; filename="${encodeURIComponent(meta.filename)}"`,
    },
  });
});

assetRoutes.delete('/:projectId/:assetId', async (c) => {
  const user = c.get('user');
  const projectId = c.req.param('projectId');
  const assetId = c.req.param('assetId');

  const member = await c.env.DB.prepare(
    'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
  )
    .bind(projectId, user.id)
    .first<{ role: string }>();
  if (!member || !canEdit(member.role, 'files')) {
    return c.json({ error: 'غير مصرح لك بحذف ملفات هذا المشروع' }, 403);
  }

  const meta = await c.env.DB.prepare(
    'SELECT r2_key FROM assets WHERE id = ? AND project_id = ?'
  )
    .bind(assetId, projectId)
    .first<{ r2_key: string }>();

  if (!meta) return c.json({ ok: true, deleted: false });

  await c.env.ASSETS.delete(meta.r2_key).catch(() => undefined);
  await c.env.DB.prepare('DELETE FROM assets WHERE id = ? AND project_id = ?')
    .bind(assetId, projectId)
    .run();

  return c.json({ ok: true, deleted: true });
});

import { ActivityChange, diffProjects, MergeConflict, mergeProjects, sameValue } from '../../../src/lib/merge';
import { enforcePermissions } from '../../../src/lib/permissions';
import { Env } from '../env';

type Obj = Record<string, unknown>;

const DATA_IMAGE = /^data:(image\/[a-z+.-]+);base64,/i;

interface PendingImage {
  id: string;
  mime: string;
  bytes: ArrayBuffer;
}

// Replace inline data-URL images with "asset:<id>" references. Ids are content
// hashes, so the same image always maps to the same asset (safe to retry).
export async function extractImages(
  projectId: string,
  value: unknown,
  found: Map<string, PendingImage>
): Promise<unknown> {
  if (typeof value === 'string') {
    const match = DATA_IMAGE.exec(value);
    if (!match) return value;
    const bytes = await (await fetch(value)).arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const id = `img-${hash.slice(0, 32)}-${projectId}`;
    found.set(id, { id, mime: match[1].toLowerCase(), bytes });
    return `asset:${id}`;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(await extractImages(projectId, item, found));
    return out;
  }
  if (value && typeof value === 'object') {
    const out: Obj = {};
    for (const [k, v] of Object.entries(value)) out[k] = await extractImages(projectId, v, found);
    return out;
  }
  return value;
}

export async function storeImages(
  env: Env,
  projectId: string,
  userId: string,
  images: Map<string, PendingImage>
) {
  for (const img of images.values()) {
    const exists = await env.DB.prepare('SELECT id FROM assets WHERE id = ?').bind(img.id).first();
    if (exists) continue;
    const ext = img.mime.split('/')[1].replace('jpeg', 'jpg').replace('+xml', '');
    const key = `projects/${projectId}/${img.id}.${ext}`;
    await env.ASSETS.put(key, img.bytes, { httpMetadata: { contentType: img.mime } });
    await env.DB.prepare(
      `INSERT OR IGNORE INTO assets (id, project_id, uploaded_by, r2_key, filename, category, mime_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(img.id, projectId, userId, key, `${img.id}.${ext}`, 'مراجع صور', img.mime, img.bytes.byteLength, new Date().toISOString())
      .run();
  }
}

// Client-only fields that must never be stored
export function cleanData(data: Obj): Obj {
  const { myRole: _role, version: _version, ...rest } = data;
  return rest;
}

const COALESCE_MS = 5 * 60 * 1000;

// Autosave fires every second while typing, so repeated edits of one item are merged into one entry
export async function recordActivity(
  env: Env,
  projectId: string,
  userId: string,
  source: string,
  changes: ActivityChange[]
) {
  const now = new Date();
  const since = new Date(now.getTime() - COALESCE_MS).toISOString();
  for (const change of changes.slice(0, 40)) {
    const action = `${change.kind}.${change.action}`;
    const recent = await env.DB.prepare(
      `SELECT id, details_json FROM activity_logs
       WHERE project_id = ? AND user_id = ? AND action IN (?, ?) AND created_at > ?
         AND json_extract(details_json, '$.id') = ?
       ORDER BY created_at DESC LIMIT 1`
    )
      .bind(projectId, userId, action, `${change.kind}.add`, since, change.id)
      .first<{ id: string; details_json: string }>();

    if (recent && change.action === 'edit') {
      const old = JSON.parse(recent.details_json) as { fields: string[] };
      const fields = [...new Set([...old.fields, ...change.fields])];
      await env.DB.prepare('UPDATE activity_logs SET details_json = ?, created_at = ? WHERE id = ?')
        .bind(JSON.stringify({ id: change.id, name: change.name, fields, source }), now.toISOString(), recent.id)
        .run();
      continue;
    }
    await env.DB.prepare(
      'INSERT INTO activity_logs (id, project_id, user_id, action, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(
        crypto.randomUUID(),
        projectId,
        userId,
        action,
        JSON.stringify({ id: change.id, name: change.name, fields: change.fields, source }),
        now.toISOString()
      )
      .run();
  }
}

export interface SaveResult {
  version: number;
  updatedAt: string;
  data: Obj;
  conflicts: MergeConflict[];
  changed: boolean;
  rejected: string[];
}

// Role labels stored in data.team, as used by the app
const ROLE_BY_LABEL: Record<string, string> = {
  'مخرج': 'director',
  'منتج': 'producer',
  'مخرج إبداعي': 'creative_director',
  'كاتب سيناريو': 'writer',
  'مهندس أوامر (AI Prompts)': 'prompt_engineer',
  'مصمم شخصيات': 'character_designer',
  'رسام ستوري بورد': 'storyboard_artist',
  'مصمم مفاهيم (Concept Artist)': 'concept_artist',
  'مدير تصوير': 'cinematographer',
  'فنان فيديو بالذكاء الاصطناعي': 'ai_video_artist',
  'موشن جرافيك': 'motion_graphics',
  'مؤثرات بصرية (VFX)': 'vfx_artist',
  'مصحح ألوان (Colorist)': 'colorist',
  'مونتير': 'editor',
  'مصمم صوت ومؤثرات': 'sound_designer',
  'تعليق صوتي (Voice / AI)': 'voice_artist',
  'مشاهد': 'viewer',
};

const LABEL_BY_ROLE = Object.fromEntries(Object.entries(ROLE_BY_LABEL).map(([label, role]) => [role, label]));

// The team list always mirrors who really has access: members plus pending invitations.
// Stored entries only contribute display extras (id, color, invite link).
export async function withTeam(env: Env, projectId: string, data: Obj): Promise<Obj> {
  type Row = { id: string; name: string; email: string; role: string };
  const members = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, m.role FROM project_members m JOIN users u ON u.id = m.user_id
     WHERE m.project_id = ? AND m.user_id != (SELECT owner_id FROM projects WHERE id = ?)
     ORDER BY m.added_at`
  )
    .bind(projectId, projectId)
    .all<Row>();
  const invites = await env.DB.prepare(
    'SELECT id, name, email, role FROM invitations WHERE project_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY created_at DESC'
  )
    .bind(projectId, new Date().toISOString())
    .all<Row>();

  const stored = (data.team as Obj[]) ?? [];
  const key = (email: unknown) => String(email ?? '').trim().toLowerCase();
  const entries = new Map<string, Obj>();
  const add = (row: Row, status: string) => {
    const email = key(row.email);
    if (entries.has(email)) return;
    const old = stored.find((m) => key(m.email) === email);
    const { inviteUrl, ...extras } = old ?? {};
    entries.set(email, {
      color: '#38bdf8',
      permissions: '',
      ...extras,
      ...(status === 'مدعو' && inviteUrl ? { inviteUrl } : {}),
      id: old?.id ?? `tm-${row.id}`,
      name: row.name,
      email: old?.email ?? email,
      role: LABEL_BY_ROLE[row.role] ?? 'مشاهد',
      status,
    });
  };
  (members.results ?? []).forEach((m) => add(m, 'نشط'));
  (invites.results ?? []).forEach((m) => add(m, 'مدعو'));

  const order = stored.map((m) => key(m.email)).filter((e) => entries.has(e));
  const team = [...new Set([...order, ...entries.keys()])].map((e) => entries.get(e)!);
  return { ...data, team };
}

// The app adds its own entry right after creating an invitation; keep one per email
function uniqueTeam(team: Obj[]): Obj[] {
  const byEmail = new Map<string, Obj>();
  for (const m of team) {
    const email = String(m.email ?? m.id).trim().toLowerCase();
    if (!byEmail.has(email) || m.inviteUrl) byEmail.set(email, m);
  }
  return [...byEmail.values()];
}

// Role changes and removals in the team list must change real access, not just the label
async function syncMembers(env: Env, projectId: string, before: Obj, after: Obj) {
  const byEmail = (data: Obj) =>
    new Map(
      ((data.team as Obj[]) ?? [])
        .filter((m) => typeof m.email === 'string' && m.email)
        .map((m) => [String(m.email).trim().toLowerCase(), String(m.role)])
    );
  const old = byEmail(before);
  const next = byEmail(after);
  const notOwner = 'user_id != (SELECT owner_id FROM projects WHERE id = ?)';
  const userByEmail = 'user_id IN (SELECT id FROM users WHERE lower(email) = ?)';

  for (const [email, label] of old) {
    const updated = next.get(email);
    if (updated === undefined) {
      await env.DB.prepare(`DELETE FROM project_members WHERE project_id = ? AND ${userByEmail} AND ${notOwner}`)
        .bind(projectId, email, projectId)
        .run();
      await env.DB.prepare('DELETE FROM invitations WHERE project_id = ? AND lower(email) = ?')
        .bind(projectId, email)
        .run();
    } else if (updated !== label && ROLE_BY_LABEL[updated]) {
      await env.DB.prepare(`UPDATE project_members SET role = ? WHERE project_id = ? AND ${userByEmail} AND ${notOwner}`)
        .bind(ROLE_BY_LABEL[updated], projectId, email, projectId)
        .run();
      await env.DB.prepare('UPDATE invitations SET role = ? WHERE project_id = ? AND lower(email) = ?')
        .bind(ROLE_BY_LABEL[updated], projectId, email)
        .run();
    }
  }
}

export async function saveExistingProject(
  env: Env,
  projectId: string,
  userId: string,
  source: string,
  incoming: Obj,
  base: Obj,
  role: string
): Promise<SaveResult | null> {
  const images = new Map<string, PendingImage>();
  const mine = (await extractImages(projectId, cleanData(incoming), images)) as Obj;
  const old = (await extractImages(projectId, cleanData(base), images)) as Obj;

  // Compare-and-swap on version; retry if someone else saved in between
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await env.DB.prepare('SELECT data_json, version, updated_at FROM projects WHERE id = ?')
      .bind(projectId)
      .first<{ data_json: string; version: number; updated_at: string }>();
    if (!row) return null;

    const stored = JSON.parse(row.data_json) as Obj;
    const theirs = await withTeam(env, projectId, (await extractImages(projectId, stored, images)) as Obj);
    const merged = mergeProjects(old, mine, theirs);
    const data = merged.data;
    if (Array.isArray(data.team)) data.team = uniqueTeam(data.team as Obj[]);
    const rejected = enforcePermissions(role, theirs, data);
    const conflicts = merged.conflicts.filter((c) => !rejected.includes(c.path.split('.')[1]));
    const changes = diffProjects(theirs, data);
    const json = JSON.stringify(data);

    // Removing a member may not change the stored JSON, so compare against the live view
    if (!/"data:image\//.test(row.data_json) && sameValue(theirs, data)) {
      return { version: row.version, updatedAt: row.updated_at, data, conflicts, changed: false, rejected };
    }

    await storeImages(env, projectId, userId, images);
    // Keep the original snapshot before images are moved out of it
    if (/"data:image\//.test(row.data_json)) {
      await env.ASSETS.put(`backups/${projectId}/v${row.version}.json`, row.data_json);
    }

    const now = new Date().toISOString();
    const result = await env.DB.prepare(
      'UPDATE projects SET title = ?, subtitle = ?, data_json = ?, version = ?, archived = ?, updated_at = ? WHERE id = ? AND version = ?'
    )
      .bind(
        String(data.title ?? ''),
        String(data.subtitle ?? ''),
        json,
        row.version + 1,
        data.archived ? 1 : 0,
        now,
        projectId,
        row.version
      )
      .run();

    if (result.meta.changes) {
      await syncMembers(env, projectId, theirs, data);
      await recordActivity(env, projectId, userId, source, changes);
      return { version: row.version + 1, updatedAt: now, data, conflicts, changed: true, rejected };
    }
  }
  throw new Error('تعذر الحفظ بسبب تعديلات متزامنة كثيرة');
}

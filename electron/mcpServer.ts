import { nativeImage } from 'electron';
import * as http from 'node:http';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  createFolder,
  deleteFolder,
  deleteShot,
  folderPath,
  itemLocation,
  listFolders,
  moveToFolder,
  removeItemEverywhere,
  requireFolder,
  sceneFolderOf,
  shotFolderOf,
  shotsInFolder,
  updateFolder,
} from './mcpFolders';

export const MCP_PORT = 47821;
export const MCP_HOST = '127.0.0.1';
export const MCP_URL = `http://${MCP_HOST}:${MCP_PORT}/mcp`;

type JsonObj = Record<string, unknown>;

interface McpServerOptions {
  dataFile: () => string;
  appVersion: () => string;
  onDataChanged: (nextDb: JsonObj) => void;
}

const MANAGER_ROLES = new Set(['owner', 'director', 'producer', 'creative_director']);

const ROLE_TO_API: Record<string, string> = {
  مخرج: 'director',
  منتج: 'producer',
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
  مونتير: 'editor',
  'مصمم صوت ومؤثرات': 'sound_designer',
  'تعليق صوتي (Voice / AI)': 'voice_artist',
  مشاهد: 'viewer',
};

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function readDb(dataFile: string): Promise<JsonObj> {
  try {
    const raw = await fs.readFile(dataFile, 'utf-8');
    const parsed = JSON.parse(raw) as JsonObj;
    return parsed && typeof parsed === 'object' ? parsed : { projects: [] };
  } catch {
    return { projects: [] };
  }
}

async function writeDb(dataFile: string, db: JsonObj, onDataChanged: (d: JsonObj) => void) {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  await fs.writeFile(dataFile, JSON.stringify(db, null, 2), 'utf-8');
  onDataChanged(db);
}

function getProjects(db: JsonObj): JsonObj[] {
  return Array.isArray(db.projects) ? (db.projects as JsonObj[]) : [];
}

function findProject(db: JsonObj, projectId?: string): JsonObj {
  const projects = getProjects(db);
  const id = projectId || (typeof db.activeProjectId === 'string' ? db.activeProjectId : '');
  const found = projects.find((p) => p.id === id) ?? projects[0];
  if (!found) {
    throw new Error('لا توجد مشاريع في الحساب الحالي. أنشئ مشروعاً أولاً.');
  }
  return found;
}

function getAuth(db: JsonObj): { accessToken: string; user: JsonObj } | null {
  const auth = db.auth as JsonObj | undefined;
  if (!auth || typeof auth.accessToken !== 'string') return null;
  return { accessToken: auth.accessToken, user: (auth.user as JsonObj) ?? {} };
}

function getWorkerUrl(db: JsonObj): string {
  const cf = db.cloudflare as JsonObj | undefined;
  const raw =
    cf && typeof cf.workerUrl === 'string'
      ? cf.workerUrl
      : 'https://story-studio-api.t-adelsolimann.workers.dev';
  return raw.trim().replace(/\/+$/, '');
}

function assertAuthenticated(db: JsonObj) {
  const auth = getAuth(db);
  if (!auth) {
    throw new Error('يرجى تسجيل الدخول داخل تطبيق Story Studio أولاً.');
  }
  return auth;
}

function assertCanEdit(project: JsonObj) {
  const role = typeof project.myRole === 'string' ? project.myRole : 'owner';
  if (role === 'viewer') {
    throw new Error('ليست لديك صلاحية التعديل في هذا المشروع (دورك: مشاهد).');
  }
}

function assertCanManageTeam(project: JsonObj) {
  const role = typeof project.myRole === 'string' ? project.myRole : 'owner';
  if (!MANAGER_ROLES.has(role)) {
    throw new Error('إدارة الفريق وروابط الدعوة متاحة فقط للمالك أو المخرج أو المنتج أو المخرج الإبداعي.');
  }
}

// Sends the last server snapshot as `base` so the server merges instead of overwriting,
// then adopts the merged result (images come back as "asset:<id>" references).
async function pushProjectToCloud(db: JsonObj, project: JsonObj): Promise<JsonObj | null> {
  const auth = getAuth(db);
  if (!auth) return null;
  const id = String(project.id);
  const sync = (db.sync ?? {}) as Record<string, { base?: JsonObj; dirty?: boolean }>;
  db.sync = sync;
  sync[id] = { ...sync[id], dirty: true };

  const workerUrl = getWorkerUrl(db);
  const res = await fetch(`${workerUrl}/api/projects/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.accessToken}`,
    },
    body: JSON.stringify({
      id,
      title: project.title,
      subtitle: project.subtitle ?? '',
      archived: Boolean(project.archived),
      data: project,
      base: sync[id]?.base,
      source: 'mcp',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as JsonObj;
  if (!res.ok) {
    throw new Error(String(data.error ?? `فشل الحفظ السحابي (${res.status})`));
  }
  if (data.data) {
    const remote = { ...(data.data as JsonObj), myRole: project.myRole, updatedAt: data.updatedAt };
    for (const key of Object.keys(project)) delete project[key];
    Object.assign(project, remote);
    sync[id] = { base: remote, dirty: false };
  }
  if (Array.isArray(data.rejected) && data.rejected.length) {
    throw new Error(`دورك لا يسمح بتعديل: ${data.rejected.join('، ')} — لم يُحفظ هذا الجزء.`);
  }
  return data;
}

function arrayOf(obj: JsonObj, key: string): JsonObj[] {
  return Array.isArray(obj[key]) ? (obj[key] as JsonObj[]) : [];
}

// The server moves frames to R2; this only keeps the upload request reasonably small.
const MAX_SHOT_IMAGE_BYTES = 600 * 1024;
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const UPLOAD_TYPES: Record<string, { mime: string; category: string }> = {
  png: { mime: 'image/png', category: 'مراجع صور' },
  jpg: { mime: 'image/jpeg', category: 'مراجع صور' },
  jpeg: { mime: 'image/jpeg', category: 'مراجع صور' },
  webp: { mime: 'image/webp', category: 'مراجع صور' },
  gif: { mime: 'image/gif', category: 'مراجع صور' },
  mp3: { mime: 'audio/mpeg', category: 'صوت وموسيقى' },
  wav: { mime: 'audio/wav', category: 'صوت وموسيقى' },
  mp4: { mime: 'video/mp4', category: 'فيديو' },
  mov: { mime: 'video/quicktime', category: 'فيديو' },
  txt: { mime: 'text/plain', category: 'نصوص' },
  md: { mime: 'text/markdown', category: 'نصوص' },
  fountain: { mime: 'text/plain', category: 'نصوص' },
  pdf: { mime: 'application/pdf', category: 'مستندات وإنتاج' },
};

async function loadShotImage(imagePath: string): Promise<string> {
  if (!path.isAbsolute(imagePath)) throw new Error('imagePath لازم يكون مسار كامل (absolute).');
  if (!/\.(png|jpe?g)$/i.test(imagePath)) throw new Error('صور اللقطات المدعومة: PNG أو JPG فقط.');
  const source = nativeImage.createFromBuffer(await fs.readFile(imagePath));
  if (source.isEmpty()) throw new Error(`تعذر قراءة الصورة: ${imagePath}`);

  const { width } = source.getSize();
  for (const maxWidth of [1920, 1600, 1280, 960]) {
    const image = width > maxWidth ? source.resize({ width: maxWidth, quality: 'best' }) : source;
    for (const quality of [90, 80, 70]) {
      const jpeg = image.toJPEG(quality);
      if (jpeg.length <= MAX_SHOT_IMAGE_BYTES) {
        return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
      }
    }
  }
  throw new Error('تعذر ضغط الصورة للحجم المطلوب.');
}

// Keep base64 frames out of tool responses
function publicShot(shot: JsonObj): JsonObj {
  const { imageDataUrl, ...rest } = shot;
  return { ...rest, hasImage: Boolean(imageDataUrl) };
}

function publicCharacter(character: JsonObj): JsonObj {
  const hasImage = Boolean(characterImage(character));
  if (!character.sheet || typeof character.sheet !== 'object') {
    return { ...character, hasImage };
  }
  const sheet = { ...(character.sheet as JsonObj) };
  for (const key of ['fullSheetImage', 'heroImage']) {
    if (typeof sheet[key] === 'string' && String(sheet[key]).startsWith('data:')) {
      delete sheet[key];
    }
  }
  return { ...character, sheet, hasImage };
}

function assertSceneExists(project: JsonObj, sceneId: string) {
  if (!arrayOf(project, 'scenes').some((s) => s.id === sceneId)) {
    throw new Error('المشهد غير موجود.');
  }
}

function folderPathString(project: JsonObj, folderId: string): string {
  if (!folderId) return '';
  return folderPath(arrayOf(project, 'shotFolders') as Array<{ id: string; name: string; parentId?: string }>, folderId).join(' / ');
}

function categorizeFiles(files: JsonObj[]) {
  const images: JsonObj[] = [];
  const videos: JsonObj[] = [];
  const audio: JsonObj[] = [];
  const other: JsonObj[] = [];
  for (const f of files) {
    if (f.category === 'مراجع صور') images.push(f);
    else if (f.category === 'فيديو') videos.push(f);
    else if (f.category === 'صوت وموسيقى') audio.push(f);
    else other.push(f);
  }
  return { images, videos, audio, other };
}

function isImageFile(file: JsonObj): boolean {
  if (!file.assetId) return false;
  return typeof file.mimeType === 'string' ? file.mimeType.startsWith('image/') : file.category === 'مراجع صور';
}

function resolvePromptRefs(project: JsonObj, refs: unknown): JsonObj[] {
  if (!Array.isArray(refs)) return [];
  const shots = arrayOf(project, 'shots');
  const characters = arrayOf(project, 'characters');
  const files = arrayOf(project, 'files');
  const withImageHint = (item: JsonObj, kind: string, sourceId: string, hasImage: boolean): JsonObj =>
    hasImage ? { ...item, imageTool: 'get_ref_image', imageArgs: { kind, sourceId } } : item;
  return (refs as JsonObj[]).map((ref) => {
    const kind = String(ref.kind ?? '');
    const sourceId = String(ref.sourceId ?? '');
    if (kind === 'shot') {
      const s = shots.find((x) => x.id === sourceId);
      const hasImage = Boolean(s?.imageDataUrl);
      return withImageHint(
        { ...ref, name: s ? String(s.title) : undefined, exists: Boolean(s), hasImage },
        kind,
        sourceId,
        hasImage
      );
    }
    if (kind === 'character') {
      const c = characters.find((x) => x.id === sourceId);
      const hasImage = Boolean(c && characterImage(c));
      return withImageHint(
        { ...ref, name: c ? String(c.name) : undefined, exists: Boolean(c), hasImage },
        kind,
        sourceId,
        hasImage
      );
    }
    if (kind === 'file') {
      const f = files.find((x) => x.id === sourceId);
      const hasImage = Boolean(f && isImageFile(f));
      return withImageHint(
        { ...ref, name: f ? String(f.name) : undefined, category: f?.category, exists: Boolean(f), hasImage },
        kind,
        sourceId,
        hasImage
      );
    }
    return ref;
  });
}

function enrichPrompt(project: JsonObj, prompt: JsonObj): JsonObj {
  return {
    ...prompt,
    location: itemLocation(project, ['prompt'], String(prompt.id)),
    refs: resolvePromptRefs(project, prompt.refs),
  };
}

function enrichFile(project: JsonObj, file: JsonObj): JsonObj {
  return {
    ...file,
    location: itemLocation(project, ['audio', 'file'], String(file.id)),
  };
}

function promptsForShot(project: JsonObj, shot: JsonObj): JsonObj[] {
  const shotId = String(shot.id);
  const itemIds = new Set(
    (Array.isArray(shot.items) ? (shot.items as JsonObj[]) : [])
      .filter((i) => i.kind === 'prompt')
      .map((i) => String(i.refId))
  );
  return arrayOf(project, 'prompts')
    .filter((p) => p.shotId === shotId || itemIds.has(String(p.id)))
    .map((p) => enrichPrompt(project, p));
}

function filesForShot(project: JsonObj, shot: JsonObj): JsonObj[] {
  const itemIds = new Set(
    (Array.isArray(shot.items) ? (shot.items as JsonObj[]) : [])
      .filter((i) => i.kind === 'file' || i.kind === 'audio')
      .map((i) => String(i.refId))
  );
  return arrayOf(project, 'files')
    .filter((f) => itemIds.has(String(f.id)))
    .map((f) => enrichFile(project, f));
}

function enrichShot(project: JsonObj, shot: JsonObj, includeLinked = false): JsonObj {
  const effectiveFolderId = shotFolderOf(project, shot);
  const prompts = promptsForShot(project, shot);
  const files = filesForShot(project, shot);
  const base: JsonObj = {
    ...publicShot(shot),
    effectiveFolderId: effectiveFolderId || null,
    folderPath: folderPathString(project, effectiveFolderId),
    promptCount: prompts.length,
    itemCount: Array.isArray(shot.items) ? shot.items.length : 0,
  };
  if (includeLinked) {
    base.prompts = prompts;
    base.files = categorizeFiles(files);
  }
  return base;
}

async function uploadAsset(
  db: JsonObj,
  projectId: string,
  filePath: string,
  category?: string,
  sceneId?: string
): Promise<JsonObj> {
  if (!path.isAbsolute(filePath)) throw new Error('filePath لازم يكون مسار كامل (absolute).');
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const type = UPLOAD_TYPES[ext];
  if (!type) throw new Error(`نوع الملف غير مدعوم: ${ext || '(بدون امتداد)'}`);
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error('المسار ليس ملفاً.');
  if (stat.size > MAX_UPLOAD_BYTES) throw new Error('حجم الملف يتجاوز الحد الأقصى (50 ميجا)');

  const auth = assertAuthenticated(db);
  const finalCategory = category || type.category;
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(await fs.readFile(filePath))], { type: type.mime }),
    path.basename(filePath)
  );
  form.append('category', finalCategory);
  if (sceneId) form.append('sceneId', sceneId);

  const res = await fetch(`${getWorkerUrl(db)}/api/assets/${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth.accessToken}` },
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as JsonObj;
  if (res.status === 401) {
    throw new Error('انتهت جلسة الدخول. افتح تطبيق Story Studio لتجديدها ثم أعد المحاولة.');
  }
  if (!res.ok || !data.id) throw new Error(String(data.error ?? `فشل رفع الملف (${res.status})`));

  return {
    id: uid('file'),
    assetId: data.id,
    name: path.basename(filePath),
    category: finalCategory,
    mimeType: type.mime,
    sizeBytes: stat.size,
    ext,
    ...(sceneId ? { sceneId } : {}),
    syncState: 'متزامن مع R2',
    addedAt: new Date().toISOString().slice(0, 10),
  };
}

// Tool results that are already MCP content blocks (e.g. images)
class McpContent {
  constructor(readonly blocks: JsonObj[]) {}
}

async function fetchAsset(db: JsonObj, projectId: string, assetId: string): Promise<{ data: Buffer; mime: string }> {
  const auth = assertAuthenticated(db);
  const res = await fetch(
    `${getWorkerUrl(db)}/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    { headers: { Authorization: `Bearer ${auth.accessToken}` } }
  );
  if (res.status === 401) {
    throw new Error('انتهت جلسة الدخول. افتح تطبيق Story Studio لتجديدها ثم أعد المحاولة.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as JsonObj;
    throw new Error(String(body.error ?? `فشل تنزيل الملف (${res.status})`));
  }
  return {
    data: Buffer.from(await res.arrayBuffer()),
    mime: res.headers.get('content-type') ?? 'application/octet-stream',
  };
}

// Never overwrites: an explicit path that exists is an error
async function saveDownload(data: Buffer, fileName: string, savePath?: string): Promise<string> {
  if (savePath && !path.isAbsolute(savePath)) throw new Error('savePath لازم يكون مسار كامل (absolute).');
  const target =
    savePath ??
    path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'story-studio-')), path.basename(fileName));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data, { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'EEXIST') throw new Error(`الملف موجود بالفعل: ${target}`);
    throw err;
  });
  return target;
}

// A stored image is either "asset:<id>" (already in R2) or a not-yet-synced data URL
async function imageResult(
  db: JsonObj,
  projectId: string,
  ref: string,
  baseName: string,
  savePath: unknown,
  info: JsonObj,
  imagesOnly = false
): Promise<McpContent> {
  let image: { data: Buffer; mime: string };
  if (ref.startsWith('asset:')) {
    image = await fetchAsset(db, projectId, ref.slice('asset:'.length));
  } else {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(ref);
    if (!match) throw new Error('صيغة الصورة غير مدعومة.');
    image = { mime: match[1], data: Buffer.from(match[2], 'base64') };
  }
  if (imagesOnly && !image.mime.toLowerCase().startsWith('image/')) {
    throw new Error(`الملف المرجعي ليس صورة (${image.mime}).`);
  }
  const ext = image.mime.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  const savedTo = await saveDownload(
    image.data,
    `${baseName}.${ext}`,
    typeof savePath === 'string' ? savePath : undefined
  );
  return new McpContent([
    { type: 'image', data: image.data.toString('base64'), mimeType: image.mime },
    {
      type: 'text',
      text: JSON.stringify({ ...info, path: savedTo, mimeType: image.mime, sizeBytes: image.data.length }),
    },
  ]);
}

function characterImage(character: JsonObj): { slotId: string; ref: string } | null {
  const sheet = (character.sheet ?? {}) as JsonObj;
  for (const slotId of ['fullSheetImage', 'heroImage']) {
    const ref = sheet[slotId];
    if (typeof ref === 'string' && ref) return { slotId, ref };
  }
  return null;
}

// Same shape the app's reference picker writes; only things that have an image or a file qualify
function buildRefs(project: JsonObj, input: unknown): JsonObj[] {
  if (!Array.isArray(input)) throw new Error('refs لازم تكون قائمة.');
  const seen = new Set<string>();
  const out: JsonObj[] = [];
  for (const raw of input as JsonObj[]) {
    const kind = String(raw?.kind);
    const sourceId = String(raw?.sourceId);
    let slotId: string | undefined;
    if (kind === 'shot') {
      const shot = arrayOf(project, 'shots').find((s) => s.id === sourceId);
      if (!shot?.imageDataUrl) throw new Error(`اللقطة غير موجودة أو ليس لها صورة: ${sourceId}`);
    } else if (kind === 'character') {
      const character = arrayOf(project, 'characters').find((c) => c.id === sourceId);
      const image = character ? characterImage(character) : null;
      if (!image) throw new Error(`الشخصية غير موجودة أو ليس لها صورة: ${sourceId}`);
      slotId = image.slotId;
    } else if (kind === 'file') {
      const file = arrayOf(project, 'files').find((f) => f.id === sourceId);
      if (!file?.assetId) throw new Error(`الملف غير موجود أو غير مرفوع: ${sourceId}`);
    } else {
      throw new Error(`نوع مرجع غير معروف: ${kind}`);
    }
    const key = `${kind}:${sourceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: uid('ref'), kind, sourceId, ...(slotId ? { slotId } : {}) });
  }
  return out;
}

async function buildShot(project: JsonObj, args: JsonObj): Promise<JsonObj> {
  if (!args.sceneId || !args.title) throw new Error('كل لقطة تحتاج sceneId و title.');
  assertSceneExists(project, String(args.sceneId));
  const shot: JsonObj = {
    id: uid('shot'),
    sceneId: String(args.sceneId),
    title: String(args.title),
    shotType: String(args.shotType ?? 'لقطة متوسطة (Medium)'),
    cameraMovement: String(args.cameraMovement ?? 'ثابتة (Static)'),
    lens: String(args.lens ?? '35mm'),
    durationSec: typeof args.durationSec === 'number' ? args.durationSec : 4,
    description: String(args.description ?? ''),
    audioNote: String(args.audioNote ?? ''),
    status: String(args.status ?? 'مسودة'),
  };
  if (typeof args.folderId === 'string' && args.folderId) {
    requireFolder(project, args.folderId);
    shot.folderId = args.folderId;
  }
  if (typeof args.imagePath === 'string') shot.imageDataUrl = await loadShotImage(args.imagePath);
  return shot;
}

const REFS_SCHEMA = {
  type: 'array',
  description:
    'Reference images/files of the prompt (replaces the current list). kind "shot" = shotId, "character" = characterId, "file" = fileId.',
  items: {
    type: 'object',
    required: ['kind', 'sourceId'],
    properties: {
      kind: { type: 'string', enum: ['shot', 'character', 'file'] },
      sourceId: { type: 'string' },
    },
  },
};

const TOOL_DEFINITIONS = [
  {
    name: 'get_studio_status',
    description: 'Check Story Studio desktop status, signed-in account, version, and MCP URL.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_projects',
    description: 'List all film projects accessible to the currently signed-in user.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_project',
    description: 'Get the full details of a film project (defaults to the active project).',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
  {
    name: 'create_project',
    description: 'Create a new film project and sync it to the cloud.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        projectType: { type: 'string', enum: ['film', 'series'] },
        aspectRatio: { type: 'string', enum: ['16:9', '2.39:1', '4:3', '9:16'] },
      },
    },
  },
  {
    name: 'update_project',
    description: 'Update a project title, subtitle, or type (film / series).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        projectType: { type: 'string', enum: ['film', 'series'] },
      },
    },
  },
  {
    name: 'archive_project',
    description: 'Archive or restore a film project.',
    inputSchema: {
      type: 'object',
      required: ['archived'],
      properties: {
        projectId: { type: 'string' },
        archived: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_idea',
    description: 'Get a project idea, logline, genre, tone, and synopsis.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
  {
    name: 'update_idea',
    description: 'Update a project idea, logline, genre, tone, synopsis, aspectRatio, targetDuration, or visualKeywords.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        logline: { type: 'string' },
        genre: { type: 'string' },
        tone: { type: 'string' },
        synopsis: { type: 'string' },
        aspectRatio: { type: 'string', enum: ['16:9', '2.39:1', '4:3', '9:16'] },
        targetDuration: { type: 'string' },
        visualKeywords: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'list_characters',
    description: 'List all characters in a project with scene counts.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
  {
    name: 'create_character',
    description: 'Create a new character in a project.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        projectId: { type: 'string' },
        name: { type: 'string' },
        role: { type: 'string' },
        age: { type: 'string' },
        color: { type: 'string' },
        appearance: { type: 'string' },
        motivation: { type: 'string' },
        arc: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'update_character',
    description: 'Update an existing character profile.',
    inputSchema: {
      type: 'object',
      required: ['characterId'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
        name: { type: 'string' },
        role: { type: 'string' },
        age: { type: 'string' },
        color: { type: 'string' },
        appearance: { type: 'string' },
        motivation: { type: 'string' },
        arc: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_character',
    description: 'Delete a character from a project.',
    inputSchema: {
      type: 'object',
      required: ['characterId'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
      },
    },
  },
  {
    name: 'get_character_sheet',
    description: 'Get the visual character sheet structure (turnaround, head details, expressions, poses, details, colors, materials).',
    inputSchema: {
      type: 'object',
      required: ['characterId'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
      },
    },
  },
  {
    name: 'update_character_sheet',
    description: 'Update the character sheet labels, color palette, or slots.',
    inputSchema: {
      type: 'object',
      required: ['characterId', 'sheet'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
        sheet: { type: 'object' },
      },
    },
  },
  {
    name: 'list_scenes',
    description: 'List all scenes in order with folder paths and shot/character counts.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
  {
    name: 'get_scene',
    description:
      'Get the full interconnected context of a scene in one call: project info, folder path, scene details, characters, ordered shots with their prompts and categorized files (images/videos/audio/other), folder contents, and scene-linked files. Prompt refs return metadata only — use get_ref_image to view a ref image.',
    inputSchema: {
      type: 'object',
      required: ['sceneId'],
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
      },
    },
  },
  {
    name: 'get_shot',
    description:
      'Get the full interconnected context of a shot in one call: project info, scene summary, folder path, shot details, characters from its scene, linked prompts (with resolved refs), and categorized files (images/videos/audio/other). Prompt refs return metadata only — use get_ref_image to view a ref image.',
    inputSchema: {
      type: 'object',
      required: ['shotId'],
      properties: {
        projectId: { type: 'string' },
        shotId: { type: 'string' },
      },
    },
  },
  {
    name: 'create_scene',
    description: 'Create a new scene (or opening Hook scene if tag is هووك (Hook)).',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        projectId: { type: 'string' },
        title: { type: 'string' },
        tag: { type: 'string', enum: ['هووك (Hook)', 'مشهد عادي', 'ذروة (Climax)', 'خاتمة (Ending)'] },
        setting: { type: 'string', enum: ['داخلي', 'خارجي', 'داخلي/خارجي'] },
        timeOfDay: { type: 'string', enum: ['نهار', 'ليل', 'مغيب', 'فجر'] },
        location: { type: 'string' },
        lighting: { type: 'string' },
        summary: { type: 'string' },
        action: { type: 'string' },
        dialogue: { type: 'string' },
        props: { type: 'array', items: { type: 'string' } },
        characterIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'update_scene',
    description: 'Update fields of an existing scene.',
    inputSchema: {
      type: 'object',
      required: ['sceneId'],
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        title: { type: 'string' },
        tag: { type: 'string', enum: ['هووك (Hook)', 'مشهد عادي', 'ذروة (Climax)', 'خاتمة (Ending)'] },
        setting: { type: 'string', enum: ['داخلي', 'خارجي', 'داخلي/خارجي'] },
        timeOfDay: { type: 'string', enum: ['نهار', 'ليل', 'مغيب', 'فجر'] },
        location: { type: 'string' },
        lighting: { type: 'string' },
        summary: { type: 'string' },
        action: { type: 'string' },
        dialogue: { type: 'string' },
        props: { type: 'array', items: { type: 'string' } },
        characterIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'reorder_scenes',
    description: 'Reorder scenes by passing the ordered array of sceneIds.',
    inputSchema: {
      type: 'object',
      required: ['sceneIds'],
      properties: {
        projectId: { type: 'string' },
        sceneIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'delete_scene',
    description: 'Delete a scene from a project.',
    inputSchema: {
      type: 'object',
      required: ['sceneId'],
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
      },
    },
  },
  {
    name: 'list_shots',
    description: 'List storyboard shots (optionally filtered by sceneId or folderId, including subfolders).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        folderId: { type: 'string' },
      },
    },
  },
  {
    name: 'get_shot_image',
    description:
      'Get the frame image of a storyboard shot: returns the image itself and the local path of a saved copy.',
    inputSchema: {
      type: 'object',
      required: ['shotId'],
      properties: {
        projectId: { type: 'string' },
        shotId: { type: 'string' },
        savePath: { type: 'string', description: 'Absolute local path. Omitted = a new temp file. Never overwrites.' },
      },
    },
  },
  {
    name: 'create_shot',
    description: 'Create a new storyboard shot.',
    inputSchema: {
      type: 'object',
      required: ['sceneId', 'title'],
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        folderId: { type: 'string', description: 'Folder of the shot. Empty string = follow its scene.' },
        title: { type: 'string' },
        shotType: { type: 'string' },
        cameraMovement: { type: 'string' },
        lens: { type: 'string' },
        durationSec: { type: 'number' },
        description: { type: 'string' },
        audioNote: { type: 'string' },
        status: { type: 'string', enum: ['مسودة', 'قيد المراجعة', 'معتمد'] },
        imagePath: {
          type: 'string',
          description: 'Absolute local path of a PNG/JPG to use as the shot frame (compressed automatically).',
        },
      },
    },
  },
  {
    name: 'create_shots',
    description:
      'Create up to 30 shots in one call with a single cloud sync. Top-level sceneId / folderId apply to shots that omit them. All or nothing.',
    inputSchema: {
      type: 'object',
      required: ['shots'],
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        folderId: { type: 'string' },
        shots: {
          type: 'array',
          items: {
            type: 'object',
            required: ['title'],
            properties: {
              sceneId: { type: 'string' },
              folderId: { type: 'string' },
              title: { type: 'string' },
              shotType: { type: 'string' },
              cameraMovement: { type: 'string' },
              lens: { type: 'string' },
              durationSec: { type: 'number' },
              description: { type: 'string' },
              audioNote: { type: 'string' },
              status: { type: 'string', enum: ['مسودة', 'قيد المراجعة', 'معتمد'] },
              imagePath: { type: 'string', description: 'Absolute local path of a PNG/JPG.' },
            },
          },
        },
      },
    },
  },
  {
    name: 'set_character_image',
    description: 'Set or remove the character sheet image of a character.',
    inputSchema: {
      type: 'object',
      required: ['characterId'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
        imagePath: { type: 'string', description: 'Absolute local path of a PNG/JPG (compressed automatically).' },
        removeImage: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_character_image',
    description: 'Get the character sheet image: returns the image itself and the local path of a saved copy.',
    inputSchema: {
      type: 'object',
      required: ['characterId'],
      properties: {
        projectId: { type: 'string' },
        characterId: { type: 'string' },
        savePath: { type: 'string', description: 'Absolute local path. Omitted = a new temp file. Never overwrites.' },
      },
    },
  },
  {
    name: 'get_ref_image',
    description:
      'Visually inspect a prompt reference image (character, shot, or image file): returns an MCP image block and the local path of a saved copy. Rejects non-image files.',
    inputSchema: {
      type: 'object',
      required: ['kind', 'sourceId'],
      properties: {
        projectId: { type: 'string' },
        kind: { type: 'string', enum: ['character', 'shot', 'file'] },
        sourceId: { type: 'string' },
        savePath: { type: 'string', description: 'Absolute local path. Omitted = a new temp file. Never overwrites.' },
      },
    },
  },
  {
    name: 'delete_file',
    description: 'Permanently delete a project file, including its copy in cloud storage. Cannot be undone.',
    inputSchema: {
      type: 'object',
      required: ['fileId'],
      properties: { projectId: { type: 'string' }, fileId: { type: 'string' } },
    },
  },
  {
    name: 'update_shot',
    description: 'Update an existing storyboard shot.',
    inputSchema: {
      type: 'object',
      required: ['shotId'],
      properties: {
        projectId: { type: 'string' },
        shotId: { type: 'string' },
        sceneId: { type: 'string' },
        folderId: { type: 'string', description: 'Folder of the shot. Empty string = follow its scene.' },
        title: { type: 'string' },
        shotType: { type: 'string' },
        cameraMovement: { type: 'string' },
        lens: { type: 'string' },
        durationSec: { type: 'number' },
        description: { type: 'string' },
        audioNote: { type: 'string' },
        status: { type: 'string', enum: ['مسودة', 'قيد المراجعة', 'معتمد'] },
        imagePath: {
          type: 'string',
          description: 'Absolute local path of a PNG/JPG to use as the shot frame (compressed automatically).',
        },
        removeImage: { type: 'boolean', description: 'Remove the current shot frame.' },
      },
    },
  },
  {
    name: 'delete_shot',
    description: 'Delete a storyboard shot.',
    inputSchema: {
      type: 'object',
      required: ['shotId'],
      properties: {
        projectId: { type: 'string' },
        shotId: { type: 'string' },
      },
    },
  },
  {
    name: 'reorder_shots',
    description: 'Reorder shots. The listed shots swap into their existing positions in the given order.',
    inputSchema: {
      type: 'object',
      required: ['shotIds'],
      properties: {
        projectId: { type: 'string' },
        shotIds: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'export_shot_list',
    description: 'Export the project shot list as structured Markdown table or JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        format: { type: 'string', enum: ['markdown', 'json'] },
      },
    },
  },
  {
    name: 'list_folders',
    description: 'List storyboard folders with their paths, filed items (scenes, prompts, audio, files) and shots.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' } } },
  },
  {
    name: 'create_folder',
    description: 'Create a storyboard folder, optionally inside another folder.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        projectId: { type: 'string' },
        name: { type: 'string' },
        parentId: { type: 'string' },
        color: { type: 'string' },
      },
    },
  },
  {
    name: 'update_folder',
    description: 'Rename, recolor, pin, or move a folder. parentId "" moves it to the top level.',
    inputSchema: {
      type: 'object',
      required: ['folderId'],
      properties: {
        projectId: { type: 'string' },
        folderId: { type: 'string' },
        name: { type: 'string' },
        color: { type: 'string' },
        pinned: { type: 'boolean' },
        parentId: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_folder',
    description: 'Delete a folder and its subfolders. Shots, scenes, prompts and files move to the parent.',
    inputSchema: {
      type: 'object',
      required: ['folderId'],
      properties: { projectId: { type: 'string' }, folderId: { type: 'string' } },
    },
  },
  {
    name: 'move_to_folder',
    description:
      'File a scene, prompt or file (audio included) in a folder. folderId "" = project root, omitted = unfiled. Pass shotId to put a prompt or file under a shot. To move shots use update_shot.',
    inputSchema: {
      type: 'object',
      required: ['kind', 'refId'],
      properties: {
        projectId: { type: 'string' },
        kind: { type: 'string', enum: ['scene', 'prompt', 'file'] },
        refId: { type: 'string' },
        folderId: { type: 'string' },
        shotId: { type: 'string' },
      },
    },
  },
  {
    name: 'list_prompts',
    description:
      'List the AI generation prompts of a project with folder/shot locations and resolved refs (metadata only — use get_ref_image to view a ref image). Optionally filter by sceneId, shotId, or folderId.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        shotId: { type: 'string' },
        folderId: { type: 'string' },
      },
    },
  },
  {
    name: 'create_prompt',
    description: 'Create an AI generation prompt.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        projectId: { type: 'string' },
        title: { type: 'string' },
        text: { type: 'string' },
        target: { type: 'string' },
        aspectRatio: { type: 'string' },
        shotId: { type: 'string' },
        refs: REFS_SCHEMA,
      },
    },
  },
  {
    name: 'update_prompt',
    description: 'Update an AI generation prompt.',
    inputSchema: {
      type: 'object',
      required: ['promptId'],
      properties: {
        projectId: { type: 'string' },
        promptId: { type: 'string' },
        title: { type: 'string' },
        text: { type: 'string' },
        target: { type: 'string' },
        aspectRatio: { type: 'string' },
        shotId: { type: 'string' },
        refs: REFS_SCHEMA,
      },
    },
  },
  {
    name: 'delete_prompt',
    description: 'Delete an AI generation prompt.',
    inputSchema: {
      type: 'object',
      required: ['promptId'],
      properties: { projectId: { type: 'string' }, promptId: { type: 'string' } },
    },
  },
  {
    name: 'list_team',
    description: 'List project team members and their roles.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
  {
    name: 'create_invite',
    description: 'Create a private invitation link for a new team member (managers only).',
    inputSchema: {
      type: 'object',
      required: ['name', 'email', 'role'],
      properties: {
        projectId: { type: 'string' },
        name: { type: 'string' },
        email: { type: 'string' },
        role: { type: 'string' },
      },
    },
  },
  {
    name: 'update_member_role',
    description: 'Update an existing team member role (managers only).',
    inputSchema: {
      type: 'object',
      required: ['memberId', 'role'],
      properties: {
        projectId: { type: 'string' },
        memberId: { type: 'string' },
        role: { type: 'string' },
      },
    },
  },
  {
    name: 'list_files',
    description:
      'List project files with linked scenes and folder/shot locations. Optionally filter by sceneId or category.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        sceneId: { type: 'string' },
        category: { type: 'string', enum: ['نصوص', 'مراجع صور', 'صوت وموسيقى', 'مستندات وإنتاج', 'فيديو'] },
      },
    },
  },
  {
    name: 'upload_file',
    description:
      'Upload a local file (image, audio, video, text, PDF; max 50 MB) to the project files, optionally linked to a scene. Keeps the original quality. To set a shot frame use imagePath on create_shot / update_shot.',
    inputSchema: {
      type: 'object',
      required: ['filePath'],
      properties: {
        projectId: { type: 'string' },
        filePath: { type: 'string', description: 'Absolute local path.' },
        category: { type: 'string', enum: ['نصوص', 'مراجع صور', 'صوت وموسيقى', 'مستندات وإنتاج', 'فيديو'] },
        sceneId: { type: 'string' },
      },
    },
  },
  {
    name: 'download_file',
    description:
      'Download a project file from cloud storage to this computer. Pass fileId or assetId (see list_files).',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        fileId: { type: 'string' },
        assetId: { type: 'string' },
        savePath: { type: 'string', description: 'Absolute local path. Omitted = a new temp file. Never overwrites.' },
      },
    },
  },
  {
    name: 'link_file_to_scene',
    description: 'Link a project file to a specific scene.',
    inputSchema: {
      type: 'object',
      required: ['fileId', 'sceneId'],
      properties: {
        projectId: { type: 'string' },
        fileId: { type: 'string' },
        sceneId: { type: 'string' },
      },
    },
  },
  {
    name: 'sync_project_now',
    description: 'Push the project immediately to the cloud so Web and Desktop stay in sync.',
    inputSchema: {
      type: 'object',
      properties: { projectId: { type: 'string' } },
    },
  },
];

async function executeTool(
  name: string,
  args: JsonObj,
  opts: McpServerOptions
): Promise<unknown> {
  const dataFile = opts.dataFile();
  const db = await readDb(dataFile);

  if (name === 'get_studio_status') {
    const auth = getAuth(db);
    return {
      service: 'story-studio-mcp',
      version: opts.appVersion(),
      mcpUrl: MCP_URL,
      signedIn: Boolean(auth),
      user: auth ? { name: auth.user.name, email: auth.user.email, systemRole: auth.user.systemRole } : null,
      projectCount: getProjects(db).length,
      activeProjectId: db.activeProjectId ?? null,
    };
  }

  assertAuthenticated(db);

  if (name === 'list_projects') {
    return getProjects(db).map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: p.subtitle,
      projectType: p.projectType ?? 'film',
      archived: Boolean(p.archived),
      myRole: p.myRole ?? 'owner',
      sceneCount: arrayOf(p, 'scenes').length,
      characterCount: arrayOf(p, 'characters').length,
      shotCount: arrayOf(p, 'shots').length,
      updatedAt: p.updatedAt,
    }));
  }

  if (name === 'create_project') {
    const now = new Date().toISOString();
    const project: JsonObj = {
      id: uid('proj'),
      title: String(args.title ?? '').trim() || 'مشروع جديد',
      subtitle: typeof args.subtitle === 'string' ? args.subtitle : 'مشروع فيلم جديد',
      projectType: args.projectType === 'series' ? 'series' : 'film',
      archived: false,
      myRole: 'owner',
      updatedAt: now,
      idea: {
        logline: '',
        genre: 'دراما',
        tone: '',
        synopsis: '',
        aspectRatio: typeof args.aspectRatio === 'string' ? args.aspectRatio : '16:9',
        targetDuration: args.projectType === 'series' ? '30 دقيقة' : '10 دقائق',
        visualKeywords: [],
      },
      characters: [],
      scenes: [],
      shots: [],
      team: [],
      files: [],
    };
    db.projects = [project, ...getProjects(db)];
    db.activeProjectId = project.id;
    await pushProjectToCloud(db, project).catch(() => undefined);
    await writeDb(dataFile, db, opts.onDataChanged);
    return { ok: true, project };
  }

  const project = findProject(db, typeof args.projectId === 'string' ? args.projectId : undefined);
  const saveAndSync = async (): Promise<{ cloudSynced: boolean; cloudError?: string }> => {
    project.updatedAt = new Date().toISOString();
    let cloudError: string | undefined;
    await pushProjectToCloud(db, project).catch((err: unknown) => {
      cloudError = err instanceof Error ? err.message : String(err);
    });
    await writeDb(dataFile, db, opts.onDataChanged);
    return cloudError ? { cloudSynced: false, cloudError } : { cloudSynced: true };
  };

  switch (name) {
    case 'get_project':
      return {
        ...project,
        characters: arrayOf(project, 'characters').map(publicCharacter),
        shots: arrayOf(project, 'shots').map((s) => enrichShot(project, s)),
      };

    case 'update_project':
      assertCanEdit(project);
      if (typeof args.title === 'string') project.title = args.title;
      if (typeof args.subtitle === 'string') project.subtitle = args.subtitle;
      if (args.projectType === 'film' || args.projectType === 'series') project.projectType = args.projectType;
      await saveAndSync();
      return {
        ok: true,
        id: project.id,
        title: project.title,
        subtitle: project.subtitle,
        projectType: project.projectType ?? 'film',
      };

    case 'archive_project':
      assertCanEdit(project);
      project.archived = Boolean(args.archived);
      await saveAndSync();
      return { ok: true, id: project.id, archived: project.archived };

    case 'get_idea':
      return project.idea ?? {};

    case 'update_idea': {
      assertCanEdit(project);
      const current = (project.idea as JsonObj) ?? {};
      const next: JsonObj = { ...current };
      for (const k of ['logline', 'genre', 'tone', 'synopsis', 'aspectRatio', 'targetDuration', 'visualKeywords']) {
        if (args[k] !== undefined) next[k] = args[k];
      }
      project.idea = next;
      await saveAndSync();
      return { ok: true, idea: next };
    }

    case 'list_characters': {
      const scenes = arrayOf(project, 'scenes');
      return arrayOf(project, 'characters').map((c) => ({
        ...c,
        sceneCount: scenes.filter((s) => Array.isArray(s.characterIds) && s.characterIds.includes(c.id)).length,
      }));
    }

    case 'create_character': {
      assertCanEdit(project);
      const item: JsonObj = {
        id: uid('char'),
        name: String(args.name),
        role: String(args.role ?? 'دور مساعد'),
        age: String(args.age ?? ''),
        color: String(args.color ?? '#f5e01d'),
        appearance: String(args.appearance ?? ''),
        motivation: String(args.motivation ?? ''),
        arc: String(args.arc ?? ''),
        notes: String(args.notes ?? ''),
      };
      project.characters = [...arrayOf(project, 'characters'), item];
      await saveAndSync();
      return { ok: true, character: item };
    }

    case 'update_character': {
      assertCanEdit(project);
      const list = arrayOf(project, 'characters');
      const idx = list.findIndex((c) => c.id === args.characterId);
      if (idx === -1) throw new Error('الشخصية غير موجودة.');
      const next = { ...list[idx] };
      for (const k of ['name', 'role', 'age', 'color', 'appearance', 'motivation', 'arc', 'notes']) {
        if (args[k] !== undefined) next[k] = args[k];
      }
      list[idx] = next;
      project.characters = list;
      await saveAndSync();
      return { ok: true, character: next };
    }

    case 'delete_character': {
      assertCanEdit(project);
      const charId = String(args.characterId);
      project.characters = arrayOf(project, 'characters').filter((c) => c.id !== charId);
      project.scenes = arrayOf(project, 'scenes').map((s) =>
        Array.isArray(s.characterIds)
          ? { ...s, characterIds: (s.characterIds as string[]).filter((id) => id !== charId) }
          : s
      );
      project.prompts = arrayOf(project, 'prompts').map((p) =>
        Array.isArray(p.refs)
          ? { ...p, refs: (p.refs as JsonObj[]).filter((r) => !(r.kind === 'character' && r.sourceId === charId)) }
          : p
      );
      await saveAndSync();
      return { ok: true, deletedId: charId };
    }

    case 'get_character_sheet': {
      const ch = arrayOf(project, 'characters').find((c) => c.id === args.characterId);
      if (!ch) throw new Error('الشخصية غير موجودة.');
      return { characterId: ch.id, name: ch.name, sheet: ch.sheet ?? null };
    }

    case 'update_character_sheet': {
      assertCanEdit(project);
      const list = arrayOf(project, 'characters');
      const idx = list.findIndex((c) => c.id === args.characterId);
      if (idx === -1) throw new Error('الشخصية غير موجودة.');
      list[idx] = { ...list[idx], sheet: args.sheet };
      project.characters = list;
      await saveAndSync();
      return { ok: true, characterId: args.characterId };
    }

    case 'list_scenes': {
      const shots = arrayOf(project, 'shots');
      const scenes = arrayOf(project, 'scenes');
      return scenes.map((s, idx) => {
        const folderId = sceneFolderOf(project, String(s.id));
        return {
          ...s,
          order: idx + 1,
          folderId: folderId || null,
          folderPath: folderPathString(project, folderId),
          shotCount: shots.filter((sh) => sh.sceneId === s.id).length,
          characterCount: Array.isArray(s.characterIds) ? s.characterIds.length : 0,
        };
      });
    }

    case 'get_scene': {
      const scenes = arrayOf(project, 'scenes');
      const idx = scenes.findIndex((s) => s.id === args.sceneId);
      if (idx === -1) throw new Error('المشهد غير موجود.');
      const scene = scenes[idx];
      const sceneId = String(scene.id);
      const idea = (project.idea as JsonObj) ?? {};
      const folderId = sceneFolderOf(project, sceneId);
      const folder = folderId ? arrayOf(project, 'shotFolders').find((f) => f.id === folderId) : undefined;
      const folderItems = Array.isArray(folder?.items) ? (folder.items as JsonObj[]) : [];
      const folderPromptIds = new Set(folderItems.filter((i) => i.kind === 'prompt').map((i) => String(i.refId)));
      const folderFileIds = new Set(
        folderItems.filter((i) => i.kind === 'file' || i.kind === 'audio').map((i) => String(i.refId))
      );
      const charIds = new Set(Array.isArray(scene.characterIds) ? (scene.characterIds as string[]) : []);
      const characters = arrayOf(project, 'characters')
        .filter((c) => charIds.has(String(c.id)))
        .map((c) => ({
          id: c.id,
          name: c.name,
          role: c.role,
          color: c.color,
          hasImage: Boolean(characterImage(c)),
        }));
      const shots = arrayOf(project, 'shots')
        .filter((sh) => sh.sceneId === sceneId)
        .map((sh) => enrichShot(project, sh, true));
      const allFiles = arrayOf(project, 'files');
      const linkedFiles = categorizeFiles(
        allFiles.filter((f) => f.sceneId === sceneId).map((f) => enrichFile(project, f))
      );
      const folderContents = {
        prompts: arrayOf(project, 'prompts')
          .filter((p) => folderPromptIds.has(String(p.id)))
          .map((p) => enrichPrompt(project, p)),
        files: categorizeFiles(
          allFiles.filter((f) => folderFileIds.has(String(f.id))).map((f) => enrichFile(project, f))
        ),
      };
      return {
        project: {
          id: project.id,
          title: project.title,
          projectType: project.projectType ?? 'film',
          aspectRatio: idea.aspectRatio ?? '16:9',
        },
        order: { index: idx + 1, total: scenes.length },
        folder: { id: folderId || null, path: folderPathString(project, folderId) },
        scene,
        characters,
        shots,
        folderContents,
        linkedFiles,
      };
    }

    case 'get_shot': {
      const shots = arrayOf(project, 'shots');
      const shotIdx = shots.findIndex((s) => s.id === args.shotId);
      if (shotIdx === -1) throw new Error('اللقطة غير موجودة.');
      const shot = shots[shotIdx];
      const idea = (project.idea as JsonObj) ?? {};
      const scenes = arrayOf(project, 'scenes');
      const scIdx = scenes.findIndex((s) => s.id === shot.sceneId);
      const sc = scIdx === -1 ? null : scenes[scIdx];
      const charIds = new Set(sc && Array.isArray(sc.characterIds) ? (sc.characterIds as string[]) : []);
      const characters = arrayOf(project, 'characters')
        .filter((c) => charIds.has(String(c.id)))
        .map((c) => ({
          id: c.id,
          name: c.name,
          role: c.role,
          color: c.color,
          hasImage: Boolean(characterImage(c)),
        }));
      const effectiveFolderId = shotFolderOf(project, shot);
      const prompts = promptsForShot(project, shot);
      const files = categorizeFiles(filesForShot(project, shot));
      return {
        project: {
          id: project.id,
          title: project.title,
          projectType: project.projectType ?? 'film',
          aspectRatio: idea.aspectRatio ?? '16:9',
        },
        order: { index: shotIdx + 1, total: shots.length },
        folder: { id: effectiveFolderId || null, path: folderPathString(project, effectiveFolderId) },
        scene: sc
          ? {
              id: sc.id,
              title: sc.title,
              order: { index: scIdx + 1, total: scenes.length },
              setting: sc.setting,
              timeOfDay: sc.timeOfDay,
              location: sc.location,
              lighting: sc.lighting,
            }
          : null,
        shot: publicShot(shot),
        characters,
        prompts,
        files,
      };
    }

    case 'create_scene': {
      assertCanEdit(project);
      const tag = typeof args.tag === 'string' ? args.tag : 'مشهد عادي';
      const scene: JsonObj = {
        id: uid('scene'),
        title: String(args.title),
        tag,
        setting: String(args.setting ?? 'داخلي'),
        timeOfDay: String(args.timeOfDay ?? 'ليل'),
        location: String(args.location ?? ''),
        lighting: String(args.lighting ?? ''),
        summary: String(args.summary ?? ''),
        action: String(args.action ?? ''),
        dialogue: String(args.dialogue ?? ''),
        props: Array.isArray(args.props) ? args.props : [],
        characterIds: Array.isArray(args.characterIds) ? args.characterIds : [],
      };
      const existing = arrayOf(project, 'scenes');
      project.scenes = tag === 'هووك (Hook)' ? [scene, ...existing] : [...existing, scene];
      await saveAndSync();
      return { ok: true, scene };
    }

    case 'update_scene': {
      assertCanEdit(project);
      const list = arrayOf(project, 'scenes');
      const idx = list.findIndex((s) => s.id === args.sceneId);
      if (idx === -1) throw new Error('المشهد غير موجود.');
      const next = { ...list[idx] };
      for (const k of ['title', 'tag', 'setting', 'timeOfDay', 'location', 'lighting', 'summary', 'action', 'dialogue', 'props', 'characterIds']) {
        if (args[k] !== undefined) next[k] = args[k];
      }
      list[idx] = next;
      project.scenes = list;
      await saveAndSync();
      return { ok: true, scene: next };
    }

    case 'reorder_scenes': {
      assertCanEdit(project);
      const ids = Array.isArray(args.sceneIds) ? (args.sceneIds as string[]) : [];
      const existing = arrayOf(project, 'scenes');
      const map = new Map(existing.map((s) => [String(s.id), s]));
      const reordered: JsonObj[] = [];
      for (const id of ids) {
        const s = map.get(id);
        if (s) {
          reordered.push(s);
          map.delete(id);
        }
      }
      for (const leftover of map.values()) reordered.push(leftover);
      project.scenes = reordered;
      await saveAndSync();
      return { ok: true, order: reordered.map((s) => s.id) };
    }

    case 'delete_scene': {
      assertCanEdit(project);
      const sceneId = String(args.sceneId);
      project.scenes = arrayOf(project, 'scenes').filter((s) => s.id !== sceneId);
      removeItemEverywhere(project, ['scene'], sceneId);
      project.files = arrayOf(project, 'files').map((f) => {
        if (f.sceneId !== sceneId) return f;
        const { sceneId: _removed, ...rest } = f;
        return rest;
      });
      await saveAndSync();
      return { ok: true, deletedId: sceneId };
    }

    case 'list_shots': {
      const shots = arrayOf(project, 'shots');
      const byScene = args.sceneId ? shots.filter((s) => s.sceneId === args.sceneId) : shots;
      const found =
        typeof args.folderId === 'string' && args.folderId
          ? shotsInFolder(project, byScene, args.folderId)
          : byScene;
      return found.map((s) => enrichShot(project, s));
    }

    case 'get_shot_image': {
      const shot = arrayOf(project, 'shots').find((s) => s.id === args.shotId);
      if (!shot) throw new Error('اللقطة غير موجودة.');
      const ref = typeof shot.imageDataUrl === 'string' ? shot.imageDataUrl : '';
      if (!ref) throw new Error('اللقطة ليس لها صورة.');
      return imageResult(db, String(project.id), ref, String(shot.id), args.savePath, { shotId: shot.id });
    }

    case 'get_character_image': {
      const character = arrayOf(project, 'characters').find((c) => c.id === args.characterId);
      if (!character) throw new Error('الشخصية غير موجودة.');
      const image = characterImage(character);
      if (!image) throw new Error('الشخصية ليس لها صورة.');
      return imageResult(db, String(project.id), image.ref, String(character.id), args.savePath, {
        characterId: character.id,
      });
    }

    case 'get_ref_image': {
      const kind = String(args.kind ?? '');
      const sourceId = String(args.sourceId ?? '');
      if (!sourceId) throw new Error('sourceId مطلوب.');
      if (kind === 'character') {
        const character = arrayOf(project, 'characters').find((c) => c.id === sourceId);
        if (!character) throw new Error('الشخصية غير موجودة.');
        const image = characterImage(character);
        if (!image) throw new Error('الشخصية ليس لها صورة.');
        return imageResult(db, String(project.id), image.ref, sourceId, args.savePath, { kind, sourceId }, true);
      }
      if (kind === 'shot') {
        const shot = arrayOf(project, 'shots').find((s) => s.id === sourceId);
        if (!shot) throw new Error('اللقطة غير موجودة.');
        const ref = typeof shot.imageDataUrl === 'string' ? shot.imageDataUrl : '';
        if (!ref) throw new Error('اللقطة ليس لها صورة.');
        return imageResult(db, String(project.id), ref, sourceId, args.savePath, { kind, sourceId }, true);
      }
      if (kind === 'file') {
        const file = arrayOf(project, 'files').find((f) => f.id === sourceId);
        if (!file) throw new Error('الملف غير موجود.');
        if (typeof file.assetId !== 'string' || !file.assetId) {
          throw new Error('الملف غير مرفوع على التخزين السحابي.');
        }
        if (typeof file.mimeType === 'string' && !file.mimeType.toLowerCase().startsWith('image/')) {
          throw new Error(`الملف المرجعي ليس صورة (${file.mimeType}).`);
        }
        return imageResult(
          db,
          String(project.id),
          `asset:${file.assetId}`,
          sourceId,
          args.savePath,
          { kind, sourceId },
          true
        );
      }
      throw new Error('نوع مرجع غير معروف. القيم المسموح بها: character أو shot أو file.');
    }

    case 'set_character_image': {
      assertCanEdit(project);
      const list = arrayOf(project, 'characters');
      const idx = list.findIndex((c) => c.id === args.characterId);
      if (idx === -1) throw new Error('الشخصية غير موجودة.');
      const remove = args.removeImage === true;
      if (!remove && typeof args.imagePath !== 'string') throw new Error('مرر imagePath أو removeImage.');
      const sheet: JsonObj = {
        ...((list[idx].sheet as JsonObj) ?? {
          fullBodyTurnaround: [],
          headDetails: [],
          expressions: [],
          poses: [],
          detailShots: [],
          colorPalette: [{ id: 'cp-1', name: 'أساسي', hex: String(list[idx].color ?? '#00BFFF') }],
          materials: [],
        }),
      };
      if (remove) {
        delete sheet.fullSheetImage;
        delete sheet.heroImage;
      } else {
        const url = await loadShotImage(String(args.imagePath));
        sheet.fullSheetImage = url;
        sheet.heroImage = url;
      }
      list[idx] = { ...list[idx], sheet };
      project.characters = list;
      const sync = await saveAndSync();
      return { ok: true, characterId: args.characterId, hasImage: !remove, ...sync };
    }

    case 'create_shot': {
      assertCanEdit(project);
      const shot = await buildShot(project, args);
      project.shots = [...arrayOf(project, 'shots'), shot];
      const sync = await saveAndSync();
      return { ok: true, shot: publicShot(shot), ...sync };
    }

    case 'create_shots': {
      assertCanEdit(project);
      const input = Array.isArray(args.shots) ? (args.shots as JsonObj[]) : [];
      if (!input.length || input.length > 30) throw new Error('shots لازم تكون من 1 إلى 30 لقطة.');
      const scenes = new Set(arrayOf(project, 'scenes').map((s) => s.id));
      const created: JsonObj[] = [];
      for (const [i, item] of input.entries()) {
        const merged = { sceneId: args.sceneId, folderId: args.folderId, ...item };
        try {
          if (!scenes.has(merged.sceneId)) throw new Error('المشهد غير موجود.');
          created.push(await buildShot(project, merged));
        } catch (err) {
          throw new Error(`اللقطة رقم ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      project.shots = [...arrayOf(project, 'shots'), ...created];
      const sync = await saveAndSync();
      return { ok: true, shots: created.map(publicShot), ...sync };
    }

    case 'update_shot': {
      assertCanEdit(project);
      const list = arrayOf(project, 'shots');
      const idx = list.findIndex((s) => s.id === args.shotId);
      if (idx === -1) throw new Error('اللقطة غير موجودة.');
      const next = { ...list[idx] };
      for (const k of ['sceneId', 'title', 'shotType', 'cameraMovement', 'lens', 'durationSec', 'description', 'audioNote', 'status']) {
        if (args[k] !== undefined) next[k] = args[k];
      }
      if (typeof args.sceneId === 'string' && args.sceneId) {
        assertSceneExists(project, args.sceneId);
      }
      if (typeof args.folderId === 'string') {
        if (args.folderId) {
          requireFolder(project, args.folderId);
          next.folderId = args.folderId;
        } else {
          delete next.folderId;
        }
      }
      if (args.removeImage === true) delete next.imageDataUrl;
      if (typeof args.imagePath === 'string') next.imageDataUrl = await loadShotImage(args.imagePath);
      list[idx] = next;
      project.shots = list;
      const sync = await saveAndSync();
      return { ok: true, shot: publicShot(next), ...sync };
    }

    case 'delete_shot': {
      assertCanEdit(project);
      deleteShot(project, String(args.shotId));
      await saveAndSync();
      return { ok: true, deletedId: args.shotId };
    }

    case 'reorder_shots': {
      assertCanEdit(project);
      const shots = arrayOf(project, 'shots');
      const ids = new Set(Array.isArray(args.shotIds) ? (args.shotIds as string[]) : []);
      const queue = [...ids].map((id) => shots.find((s) => s.id === id)).filter((s): s is JsonObj => Boolean(s));
      let n = 0;
      project.shots = shots.map((s) => (ids.has(String(s.id)) ? queue[n++] : s));
      const sync = await saveAndSync();
      return { ok: true, order: arrayOf(project, 'shots').map((s) => s.id), ...sync };
    }

    case 'export_shot_list': {
      const shots = arrayOf(project, 'shots');
      const scenes = arrayOf(project, 'scenes');
      if (args.format === 'json') return shots.map(publicShot);
      const lines = [
        `# قائمة اللقطات — ${String(project.title)}`,
        '',
        '| # | اللقطة | المشهد | نوع الكادر | حركة الكاميرا | العدسة | المدة | الحالة |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ];
      shots.forEach((s, idx) => {
        const scIdx = scenes.findIndex((sc) => sc.id === s.sceneId);
        const scName = scIdx === -1 ? '—' : `مشهد ${scIdx + 1}: ${String(scenes[scIdx].title)}`;
        lines.push(
          `| ${idx + 1} | ${String(s.title)} | ${scName} | ${String(s.shotType)} | ${String(s.cameraMovement)} | ${String(s.lens)} | ${String(s.durationSec)}ث | ${String(s.status)} |`
        );
      });
      return lines.join('\n');
    }

    case 'list_folders':
      return listFolders(project);

    case 'create_folder': {
      assertCanEdit(project);
      const folder = createFolder(project, uid('fld'), args);
      return { ok: true, folder, ...(await saveAndSync()) };
    }

    case 'update_folder': {
      assertCanEdit(project);
      const folder = updateFolder(project, args);
      return { ok: true, folder, ...(await saveAndSync()) };
    }

    case 'delete_folder': {
      assertCanEdit(project);
      const deletedIds = deleteFolder(project, String(args.folderId));
      return { ok: true, deletedIds, ...(await saveAndSync()) };
    }

    case 'move_to_folder': {
      assertCanEdit(project);
      const hasShotId = typeof args.shotId === 'string' && args.shotId.length > 0;
      if (hasShotId && !arrayOf(project, 'shots').some((s) => s.id === args.shotId)) {
        throw new Error('اللقطة غير موجودة.');
      }
      const target = hasShotId ? String(args.shotId) : typeof args.folderId === 'string' ? args.folderId : null;
      const item = moveToFolder(project, String(args.kind), String(args.refId), target);
      return { ok: true, item, folderId: target, ...(await saveAndSync()) };
    }

    case 'list_prompts': {
      const shots = arrayOf(project, 'shots');
      const shotIdFilter = typeof args.shotId === 'string' && args.shotId ? args.shotId : undefined;
      const sceneIdFilter = typeof args.sceneId === 'string' && args.sceneId ? args.sceneId : undefined;
      const folderIdFilter = typeof args.folderId === 'string' && args.folderId ? args.folderId : undefined;
      const sceneShotIds = sceneIdFilter
        ? new Set(shots.filter((s) => s.sceneId === sceneIdFilter).map((s) => String(s.id)))
        : null;
      const sceneFolderId = sceneIdFilter ? sceneFolderOf(project, sceneIdFilter) : '';
      let prompts = arrayOf(project, 'prompts').map((p) => enrichPrompt(project, p));
      if (shotIdFilter) {
        const shot = shots.find((s) => s.id === shotIdFilter);
        const itemIds = new Set(
          (Array.isArray(shot?.items) ? (shot.items as JsonObj[]) : [])
            .filter((i) => i.kind === 'prompt')
            .map((i) => String(i.refId))
        );
        prompts = prompts.filter((p) => p.shotId === shotIdFilter || itemIds.has(String(p.id)));
      }
      if (sceneIdFilter && sceneShotIds) {
        prompts = prompts.filter((p) => {
          const loc = p.location as { folderId?: string; shotId?: string } | null;
          return (
            (typeof p.shotId === 'string' && sceneShotIds.has(p.shotId)) ||
            (loc?.shotId && sceneShotIds.has(loc.shotId)) ||
            (sceneFolderId && loc?.folderId === sceneFolderId)
          );
        });
      }
      if (folderIdFilter) {
        prompts = prompts.filter((p) => {
          const loc = p.location as { folderId?: string } | null;
          return loc?.folderId === folderIdFilter;
        });
      }
      return prompts;
    }

    case 'create_prompt': {
      assertCanEdit(project);
      const idea = (project.idea as JsonObj) ?? {};
      const shotId = typeof args.shotId === 'string' && args.shotId ? args.shotId : undefined;
      if (shotId && !arrayOf(project, 'shots').some((s) => s.id === shotId)) {
        throw new Error('اللقطة غير موجودة.');
      }
      const prompt: JsonObj = {
        id: uid('prompt'),
        title: String(args.title),
        text: String(args.text ?? ''),
        target: String(args.target ?? ''),
        aspectRatio: String(args.aspectRatio ?? idea.aspectRatio ?? '16:9'),
        ...(shotId ? { shotId } : {}),
        refs: args.refs === undefined ? [] : buildRefs(project, args.refs),
        updatedAt: new Date().toISOString(),
      };
      project.prompts = [...arrayOf(project, 'prompts'), prompt];
      if (shotId) moveToFolder(project, 'prompt', String(prompt.id), shotId);
      return { ok: true, prompt: enrichPrompt(project, prompt), ...(await saveAndSync()) };
    }

    case 'update_prompt': {
      assertCanEdit(project);
      const list = arrayOf(project, 'prompts');
      const idx = list.findIndex((p) => p.id === args.promptId);
      if (idx === -1) throw new Error('البرومبت غير موجود.');
      const next: JsonObj = { ...list[idx], updatedAt: new Date().toISOString() };
      for (const k of ['title', 'text', 'target', 'aspectRatio']) {
        if (args[k] !== undefined) next[k] = args[k];
      }
      if (args.refs !== undefined) next.refs = buildRefs(project, args.refs);
      list[idx] = next;
      project.prompts = list;
      if (typeof args.shotId === 'string') {
        if (args.shotId) {
          if (!arrayOf(project, 'shots').some((s) => s.id === args.shotId)) {
            throw new Error('اللقطة غير موجودة.');
          }
          next.shotId = args.shotId;
          moveToFolder(project, 'prompt', String(next.id), args.shotId);
        } else {
          delete next.shotId;
          const loc = itemLocation(project, ['prompt'], String(next.id));
          if (loc?.shotId) moveToFolder(project, 'prompt', String(next.id), null);
        }
      }
      const saved = arrayOf(project, 'prompts').find((p) => p.id === next.id) ?? next;
      return { ok: true, prompt: enrichPrompt(project, saved), ...(await saveAndSync()) };
    }

    case 'delete_prompt': {
      assertCanEdit(project);
      const promptId = String(args.promptId);
      project.prompts = arrayOf(project, 'prompts').filter((p) => p.id !== promptId);
      removeItemEverywhere(project, ['prompt'], promptId);
      return { ok: true, deletedId: promptId, ...(await saveAndSync()) };
    }

    case 'list_team': {
      const canManage = MANAGER_ROLES.has(typeof project.myRole === 'string' ? project.myRole : 'owner');
      return arrayOf(project, 'team').map((m) => {
        if (canManage) return m;
        const { inviteUrl: _hidden, ...rest } = m;
        return rest;
      });
    }

    case 'create_invite': {
      assertCanManageTeam(project);
      const auth = assertAuthenticated(db);
      const workerUrl = getWorkerUrl(db);
      await pushProjectToCloud(db, project);
      const roleLabel = String(args.role);
      const apiRole = ROLE_TO_API[roleLabel] ?? roleLabel;
      const res = await fetch(`${workerUrl}/api/projects/${encodeURIComponent(String(project.id))}/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({
          name: String(args.name),
          email: String(args.email).trim().toLowerCase(),
          role: apiRole,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as JsonObj;
      if (!res.ok) throw new Error(String(data.error ?? `فشل إنشاء رابط الدعوة (${res.status})`));
      const member: JsonObj = {
        id: uid('tm'),
        name: String(args.name),
        email: String(args.email).trim().toLowerCase(),
        role: roleLabel,
        status: 'مدعو',
        color: '#38bdf8',
        permissions: roleLabel,
        inviteUrl: data.inviteUrl,
      };
      project.team = [...arrayOf(project, 'team'), member];
      await saveAndSync();
      return { ok: true, inviteUrl: data.inviteUrl, expiresAt: data.expiresAt, member };
    }

    case 'update_member_role': {
      assertCanManageTeam(project);
      const list = arrayOf(project, 'team');
      const idx = list.findIndex((m) => m.id === args.memberId);
      if (idx === -1) throw new Error('العضو غير موجود.');
      list[idx] = { ...list[idx], role: String(args.role) };
      project.team = list;
      await saveAndSync();
      return { ok: true, member: list[idx] };
    }

    case 'list_files': {
      let files = arrayOf(project, 'files');
      if (typeof args.sceneId === 'string' && args.sceneId) {
        files = files.filter((f) => f.sceneId === args.sceneId);
      }
      if (typeof args.category === 'string' && args.category) {
        files = files.filter((f) => f.category === args.category);
      }
      return files.map((f) => enrichFile(project, f));
    }

    case 'download_file': {
      const file = arrayOf(project, 'files').find(
        (f) => (args.fileId && f.id === args.fileId) || (args.assetId && f.assetId === args.assetId)
      );
      if (!file) throw new Error('الملف غير موجود. مرر fileId أو assetId من list_files.');
      if (typeof file.assetId !== 'string') throw new Error('الملف غير مرفوع على التخزين السحابي.');
      const { data, mime } = await fetchAsset(db, String(project.id), file.assetId);
      const savedTo = await saveDownload(
        data,
        String(file.name),
        typeof args.savePath === 'string' ? args.savePath : undefined
      );
      return { ok: true, path: savedTo, mimeType: mime, sizeBytes: data.length };
    }

    case 'upload_file': {
      assertCanEdit(project);
      const sceneId = typeof args.sceneId === 'string' ? args.sceneId : undefined;
      if (sceneId && !arrayOf(project, 'scenes').some((s) => s.id === sceneId)) {
        throw new Error('المشهد غير موجود.');
      }
      // A new project must exist in the cloud before assets can be attached to it
      await pushProjectToCloud(db, project).catch(() => undefined);
      const file = await uploadAsset(
        db,
        String(project.id),
        String(args.filePath ?? ''),
        typeof args.category === 'string' ? args.category : undefined,
        sceneId
      );
      project.files = [file, ...arrayOf(project, 'files')];
      const sync = await saveAndSync();
      return { ok: true, file, ...sync };
    }

    case 'delete_file': {
      assertCanEdit(project);
      const file = arrayOf(project, 'files').find((f) => f.id === args.fileId);
      if (!file) throw new Error('الملف غير موجود.');
      // Cloud copy first: if the server refuses (role, session) the record stays
      if (typeof file.assetId === 'string') {
        const auth = assertAuthenticated(db);
        const res = await fetch(
          `${getWorkerUrl(db)}/api/assets/${encodeURIComponent(String(project.id))}/${encodeURIComponent(file.assetId)}`,
          { method: 'DELETE', headers: { Authorization: `Bearer ${auth.accessToken}` } }
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as JsonObj;
          throw new Error(String(body.error ?? `فشل مسح الملف (${res.status})`));
        }
      }
      project.files = arrayOf(project, 'files').filter((f) => f.id !== file.id);
      removeItemEverywhere(project, ['audio', 'file'], String(file.id));
      project.prompts = arrayOf(project, 'prompts').map((p) =>
        Array.isArray(p.refs)
          ? { ...p, refs: (p.refs as JsonObj[]).filter((r) => !(r.kind === 'file' && r.sourceId === file.id)) }
          : p
      );
      const sync = await saveAndSync();
      return { ok: true, deletedId: file.id, ...sync };
    }

    case 'link_file_to_scene': {
      assertCanEdit(project);
      assertSceneExists(project, String(args.sceneId));
      const list = arrayOf(project, 'files');
      const idx = list.findIndex((f) => f.id === args.fileId);
      if (idx === -1) throw new Error('الملف غير موجود.');
      list[idx] = { ...list[idx], sceneId: String(args.sceneId) };
      project.files = list;
      await saveAndSync();
      return { ok: true, file: list[idx] };
    }

    case 'sync_project_now': {
      const res = await pushProjectToCloud(db, project);
      return { ok: true, result: res };
    }

    default:
      throw new Error(`أداة غير معروفة: ${name}`);
  }
}

let toolQueue: Promise<unknown> = Promise.resolve();

function runTool(name: string, args: JsonObj, opts: McpServerOptions): Promise<unknown> {
  const run = toolQueue.then(() => executeTool(name, args, opts));
  toolQueue = run.catch(() => undefined);
  return run;
}

// MCP clients are local processes; reject web pages and DNS-rebinding hosts
function isLocalRequest(req: http.IncomingMessage): boolean {
  const local = /^(https?:\/\/)?(127\.0\.0\.1|localhost)(:\d+)?$/;
  const { host, origin } = req.headers;
  return local.test(host ?? '') && (!origin || local.test(origin));
}

function readJsonBody(req: http.IncomingMessage): Promise<JsonObj> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString('utf-8');
      if (body.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? (JSON.parse(body) as JsonObj) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function startMcpHttpServer(opts: McpServerOptions): {
  url: string;
  stop: () => void;
} {
  const server = http.createServer(async (req, res) => {
    if (!isLocalRequest(req)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const reqPath = (req.url ?? '/').split('?')[0];

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && (reqPath === '/health' || reqPath === '/mcp')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          name: 'story-studio-mcp',
          version: opts.appVersion(),
          transport: 'http',
          url: MCP_URL,
          tools: TOOL_DEFINITIONS.length,
        })
      );
      return;
    }

    if (req.method === 'POST' && reqPath === '/mcp') {
      let msg: JsonObj;
      try {
        msg = await readJsonBody(req);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
        return;
      }

      const id = msg.id ?? null;
      const method = typeof msg.method === 'string' ? msg.method : '';
      const params = (msg.params as JsonObj) ?? {};

      // JSON-RPC notifications have no id
      if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
        res.writeHead(202);
        res.end();
        return;
      }

      const reply = (result: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
      };

      const replyError = (code: number, message: string) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }));
      };

      try {
        if (method === 'initialize') {
          reply({
            protocolVersion: '2025-03-26',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'story-studio', version: opts.appVersion() },
          });
          return;
        }
        if (method === 'ping') {
          reply({});
          return;
        }
        if (method === 'tools/list') {
          reply({ tools: TOOL_DEFINITIONS });
          return;
        }
        if (method === 'tools/call') {
          const toolName = String(params.name ?? '');
          const toolArgs = (params.arguments as JsonObj) ?? {};
          try {
            const output = await runTool(toolName, toolArgs, opts);
            if (output instanceof McpContent) {
              reply({ content: output.blocks });
              return;
            }
            reply({
              content: [
                {
                  type: 'text',
                  text: typeof output === 'string' ? output : JSON.stringify(output, null, 2),
                },
              ],
            });
          } catch (toolErr) {
            reply({
              isError: true,
              content: [
                {
                  type: 'text',
                  text: toolErr instanceof Error ? toolErr.message : String(toolErr),
                },
              ],
            });
          }
          return;
        }
        replyError(-32601, `Method not found: ${method}`);
      } catch (err) {
        replyError(-32603, err instanceof Error ? err.message : 'Internal error');
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.on('error', () => {
    // Port already in use (e.g., second instance) — stay quiet
  });

  server.listen(MCP_PORT, MCP_HOST);

  return {
    url: MCP_URL,
    stop: () => server.close(),
  };
}

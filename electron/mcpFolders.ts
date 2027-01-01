// Folder tools for MCP. Mirrors the rules in src/lib/folders.ts (the Electron build cannot import from src).
type Obj = Record<string, unknown>;
type Item = { id: string; kind: string; refId: string };
type Folder = { id: string; name: string; parentId?: string; color?: string; pinned?: boolean; at?: number; items?: Item[] };

const AUDIO = 'صوت وموسيقى';

const list = <T = Obj>(project: Obj, key: string) => (Array.isArray(project[key]) ? (project[key] as T[]) : []);
const foldersOf = (project: Obj) => list<Folder>(project, 'shotFolders');

export function requireFolder(project: Obj, id: string): Folder {
  const folder = foldersOf(project).find((f) => f.id === id);
  if (!folder) throw new Error('الفولدر غير موجود.');
  return folder;
}

function subtreeIds(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

function folderPath(folders: Folder[], id: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let folder = folders.find((f) => f.id === id);
  while (folder && !seen.has(folder.id)) {
    seen.add(folder.id);
    names.unshift(folder.name);
    const parentId: string | undefined = folder.parentId;
    folder = folders.find((f) => f.id === parentId);
  }
  return names;
}

// A shot lives in its own folder, otherwise in the folder its scene is filed in ('' = root)
export function shotFolderOf(project: Obj, shot: Obj): string {
  const folders = foldersOf(project);
  if (folders.some((f) => f.id === shot.folderId)) return String(shot.folderId);
  const sceneItem = `scene-${shot.sceneId}`;
  return folders.find((f) => f.items?.some((i) => i.id === sceneItem))?.id ?? '';
}

export function shotsInFolder(project: Obj, shots: Obj[], folderId: string): Obj[] {
  requireFolder(project, folderId);
  const ids = subtreeIds(foldersOf(project), folderId);
  return shots.filter((s) => ids.has(shotFolderOf(project, s)));
}

export function listFolders(project: Obj) {
  const folders = foldersOf(project);
  const shots = list(project, 'shots');
  return {
    folders: folders.map((f) => ({
      ...f,
      path: folderPath(folders, f.id).join(' / '),
      shotIds: shots.filter((s) => shotFolderOf(project, s) === f.id).map((s) => s.id),
    })),
    rootItems: list<Item>(project, 'rootItems'),
  };
}

export function createFolder(project: Obj, id: string, args: Obj): Folder {
  const parentId = typeof args.parentId === 'string' && args.parentId ? args.parentId : undefined;
  if (parentId) requireFolder(project, parentId);
  const name = String(args.name ?? '').trim();
  if (!name) throw new Error('اسم الفولدر مطلوب.');
  const folder: Folder = {
    id,
    name,
    ...(parentId ? { parentId } : {}),
    ...(typeof args.color === 'string' ? { color: args.color } : {}),
  };
  project.shotFolders = [...foldersOf(project), folder];
  return folder;
}

export function updateFolder(project: Obj, args: Obj): Folder {
  const folders = foldersOf(project);
  const next: Folder = { ...requireFolder(project, String(args.folderId)) };
  if (typeof args.name === 'string' && args.name.trim()) next.name = args.name.trim();
  if (typeof args.color === 'string') next.color = args.color;
  if (typeof args.pinned === 'boolean') next.pinned = args.pinned;
  if (typeof args.parentId === 'string') {
    if (args.parentId) {
      requireFolder(project, args.parentId);
      if (subtreeIds(folders, next.id).has(args.parentId)) throw new Error('لا يمكن نقل الفولدر داخل نفسه.');
      next.parentId = args.parentId;
    } else {
      delete next.parentId;
    }
    delete next.at;
  }
  project.shotFolders = folders.map((f) => (f.id === next.id ? next : f));
  return next;
}

// Subfolders go too; their shots move up to the deleted folder's parent and their items become unfiled
export function deleteFolder(project: Obj, id: string): string[] {
  const parentId = requireFolder(project, id).parentId;
  const folders = foldersOf(project);
  const gone = subtreeIds(folders, id);
  project.shotFolders = folders.filter((f) => !gone.has(f.id));
  project.shots = list(project, 'shots').map((s) =>
    typeof s.folderId === 'string' && gone.has(s.folderId) ? { ...s, folderId: parentId } : s
  );
  return [...gone];
}

// target: folder id, '' for the project root, null to leave it unfiled
export function moveToFolder(project: Obj, kind: string, refId: string, target: string | null): Item {
  const source = kind === 'scene' ? 'scenes' : kind === 'prompt' ? 'prompts' : 'files';
  const ref = list(project, source).find((x) => x.id === refId);
  if (!ref) throw new Error('العنصر غير موجود.');
  if (target) requireFolder(project, target);
  const finalKind = source === 'files' ? (ref.category === AUDIO ? 'audio' : 'file') : kind;
  const item: Item = { id: `${finalKind}-${refId}`, kind: finalKind, refId };

  const folders = foldersOf(project);
  const rootItems = list<Item>(project, 'rootItems');
  const without = (items: Item[]) => items.filter((i) => i.id !== item.id);
  project.shotFolders = folders.map((original) => {
    // Subfolders listed below the item that leaves move up by one, so they stay where they were
    const siblings = original.parentId ? folders.find((p) => p.id === original.parentId)?.items ?? [] : rootItems;
    const index = siblings.findIndex((i) => i.id === item.id);
    const f =
      original.at !== undefined && index !== -1 && index < original.at
        ? { ...original, at: original.at - 1 }
        : original;
    const items = without(f.items ?? []);
    if (f.id === target) return { ...f, items: [...items, item] };
    return items.length === (f.items ?? []).length ? f : { ...f, items };
  });
  project.rootItems = target === '' ? [...without(rootItems), item] : without(rootItems);
  return item;
}

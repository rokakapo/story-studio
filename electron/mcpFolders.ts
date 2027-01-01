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

export function folderPath(folders: Folder[], id: string): string[] {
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

export function sceneFolderOf(project: Obj, sceneId: string): string {
  const folders = foldersOf(project);
  return folders.find((f) => f.items?.some((i) => i.kind === 'scene' && i.refId === sceneId))?.id ?? '';
}

export function itemLocation(
  project: Obj,
  kinds: string[],
  refId: string
): { folderId?: string; folderPath?: string; shotId?: string; inRoot?: boolean } | null {
  const kindSet = new Set(kinds);
  const match = (i: Item) => kindSet.has(i.kind) && i.refId === refId;
  const folders = foldersOf(project);
  for (const f of folders) {
    if (f.items?.some(match)) {
      return { folderId: f.id, folderPath: folderPath(folders, f.id).join(' / ') };
    }
  }
  for (const s of list(project, 'shots')) {
    const items = (s.items as Item[] | undefined) ?? [];
    if (items.some(match)) {
      const fId = shotFolderOf(project, s);
      return {
        shotId: String(s.id),
        ...(fId ? { folderId: fId, folderPath: folderPath(folders, fId).join(' / ') } : {}),
      };
    }
  }
  if (list<Item>(project, 'rootItems').some(match)) {
    return { inRoot: true, folderPath: '' };
  }
  return null;
}

export function removeItemEverywhere(project: Obj, kinds: string[], refId: string) {
  const kindSet = new Set(kinds);
  const drop = (items: Item[]) => items.filter((i) => !(kindSet.has(i.kind) && i.refId === refId));
  const folders = foldersOf(project);
  const rootItems = list<Item>(project, 'rootItems');
  project.shotFolders = folders.map((original) => {
    const parent = original.parentId ? folders.find((p) => p.id === original.parentId) : undefined;
    const siblings = parent ? parent.items ?? [] : rootItems;
    const removedBefore =
      original.at !== undefined
        ? siblings.slice(0, original.at).filter((i) => kindSet.has(i.kind) && i.refId === refId).length
        : 0;
    const f =
      original.at !== undefined && removedBefore > 0
        ? { ...original, at: Math.max(0, original.at - removedBefore) }
        : original;
    const items = drop(f.items ?? []);
    return items.length === (f.items ?? []).length ? f : { ...f, items };
  });
  project.rootItems = drop(rootItems);
  project.shots = list(project, 'shots').map((s) => {
    const before = (s.items as Item[] | undefined) ?? [];
    const items = drop(before);
    return items.length === before.length ? s : { ...s, items };
  });
}

// A shot lives in its own folder, otherwise in the folder its scene is filed in ('' = root)
export function shotFolderOf(project: Obj, shot: Obj): string {
  const folders = foldersOf(project);
  if (folders.some((f) => f.id === shot.folderId)) return String(shot.folderId);
  return folders.find((f) => f.items?.some((i) => i.kind === 'scene' && i.refId === shot.sceneId))?.id ?? '';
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

// Items move into `target` ('' = root) when their folder or shot is deleted
function keepItems(project: Obj, items: Item[], target: string) {
  if (!items.length) return;
  const folder = foldersOf(project).find((f) => f.id === target);
  if (folder) {
    project.shotFolders = foldersOf(project).map((f) => (f === folder ? { ...f, items: [...(f.items ?? []), ...items] } : f));
  } else {
    project.rootItems = [...list<Item>(project, 'rootItems'), ...items];
  }
}

export function deleteShot(project: Obj, id: string) {
  const shot = list(project, 'shots').find((s) => s.id === id);
  if (!shot) return;
  keepItems(project, (shot.items as Item[] | undefined) ?? [], shotFolderOf(project, shot));
  project.shots = list(project, 'shots').filter((s) => s.id !== id);
}

// Subfolders go too; their shots and items move up to the deleted folder's parent
export function deleteFolder(project: Obj, id: string): string[] {
  const parentId = requireFolder(project, id).parentId;
  const folders = foldersOf(project);
  const gone = subtreeIds(folders, id);
  project.shotFolders = folders.filter((f) => !gone.has(f.id));
  keepItems(project, folders.filter((f) => gone.has(f.id)).flatMap((f) => f.items ?? []), parentId ?? '');
  project.shots = list(project, 'shots').map((s) =>
    typeof s.folderId === 'string' && gone.has(s.folderId) ? { ...s, folderId: parentId } : s
  );
  return [...gone];
}

// target: folder id, shot id, '' for the project root, null to leave it unfiled
export function moveToFolder(project: Obj, kind: string, refId: string, target: string | null): Item {
  const source = kind === 'scene' ? 'scenes' : kind === 'prompt' ? 'prompts' : 'files';
  const ref = list(project, source).find((x) => x.id === refId);
  if (!ref) throw new Error('العنصر غير موجود.');
  const intoShot = list(project, 'shots').some((s) => s.id === target);
  if (intoShot && source === 'scenes') throw new Error('لا يمكن وضع مشهد داخل لقطة.');
  if (target && !intoShot) requireFolder(project, target);
  const finalKind = source === 'files' ? (ref.category === AUDIO ? 'audio' : 'file') : kind;
  const item: Item = { id: `${finalKind}-${refId}`, kind: finalKind, refId };

  const folders = foldersOf(project);
  const rootItems = list<Item>(project, 'rootItems');
  const without = (items: Item[]) => items.filter((i) => i.id !== item.id);
  project.shotFolders = folders.map((original) => {
    // Subfolders listed below the item that leaves move up by one, so they stay where they were
    const parent = original.parentId ? folders.find((p) => p.id === original.parentId) : undefined;
    const siblings = parent ? parent.items ?? [] : rootItems;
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
  const wasInShot = list(project, 'shots').some((s) =>
    ((s.items as Item[] | undefined) ?? []).some((i) => i.kind === finalKind && i.refId === refId)
  );
  project.shots = list(project, 'shots').map((s) => {
    const before = (s.items as Item[] | undefined) ?? [];
    const items = without(before);
    if (s.id === target) return { ...s, items: [...items, item] };
    return items.length === before.length ? s : { ...s, items };
  });
  if (source === 'prompts') {
    if (intoShot && target) {
      project.prompts = list(project, 'prompts').map((p) => (p.id === refId ? { ...p, shotId: target } : p));
    } else if (wasInShot) {
      project.prompts = list(project, 'prompts').map((p) => {
        if (p.id !== refId) return p;
        const { shotId: _removed, ...rest } = p;
        return rest;
      });
    }
  }
  return item;
}

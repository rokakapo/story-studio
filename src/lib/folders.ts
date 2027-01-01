import { FilmProject, FolderItem, FolderItemKind, SceneItem, ShotFolder, StoryboardShot } from '../types';
import { uid } from './storage';

export interface FolderNode {
  folder: ShotFolder;
  depth: number;
}

// Flatten the tree, pinned folders first. Folders with a missing parent (or caught in a
// loop after two people moved folders at once) are shown at the top level, never lost.
export function folderTree(folders: ShotFolder[]): FolderNode[] {
  const out: FolderNode[] = [];
  const seen = new Set<string>();
  const ids = new Set(folders.map((f) => f.id));
  const pos = (f: ShotFolder) => f.at ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...folders].sort((a, b) => pos(a) - pos(b) || Number(!!b.pinned) - Number(!!a.pinned));
  const visit = (folder: ShotFolder, depth: number) => {
    if (seen.has(folder.id)) return;
    seen.add(folder.id);
    out.push({ folder, depth });
    sorted.filter((f) => f.parentId === folder.id).forEach((f) => visit(f, depth + 1));
  };
  sorted.filter((f) => !f.parentId || !ids.has(f.parentId)).forEach((f) => visit(f, 0));
  sorted.forEach((f) => visit(f, 0));
  return out;
}

// The folder itself plus everything nested inside it
export function subtreeIds(folders: ShotFolder[], id: string): Set<string> {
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

// Items keep their place in the tree when their container goes: they move into `target` ('' = root)
function keepItems(folders: ShotFolder[], rootItems: FolderItem[], items: FolderItem[], target: string) {
  if (!items.length) return { shotFolders: folders, rootItems };
  return {
    shotFolders: folders.map((f) => (f.id === target ? { ...f, items: [...(f.items ?? []), ...items] } : f)),
    rootItems: folders.some((f) => f.id === target) ? rootItems : [...rootItems, ...items],
  };
}

// Deleting a folder removes its subfolders; shots and items move up to the deleted folder's parent
export function removeFolder(folders: ShotFolder[], rootItems: FolderItem[], shots: StoryboardShot[], id: string) {
  const gone = subtreeIds(folders, id);
  const parent = folders.find((f) => f.id === id)?.parentId;
  const items = folders.filter((f) => gone.has(f.id)).flatMap((f) => f.items ?? []);
  return {
    ...keepItems(folders.filter((f) => !gone.has(f.id)), rootItems, items, parent ?? ''),
    shots: shots.map((s) => (s.folderId && gone.has(s.folderId) ? { ...s, folderId: parent } : s)),
  };
}

// Deleting a shot leaves what was under it in the shot's folder
export function removeShot(folders: ShotFolder[], rootItems: FolderItem[], shots: StoryboardShot[], id: string) {
  const shot = shots.find((s) => s.id === id);
  return {
    ...keepItems(folders, rootItems, shot?.items ?? [], shot ? shotFolderOf(folders, shot) : ''),
    shots: shots.filter((s) => s.id !== id),
  };
}

// A second reference to the same prompt or file, with its own id so each copy moves on its own
const copyItem = (i: FolderItem): FolderItem => ({ ...i, id: `${i.id.split('~')[0]}~${uid('c')}` });

// Duplicate a folder with its subfolders, scenes and shots under another folder (or the root).
// A scene has one place only, so it is duplicated too (withScenes = the role may edit scenes).
export function copyFolder(
  folders: ShotFolder[],
  shots: StoryboardShot[],
  scenes: SceneItem[],
  id: string,
  parentId: string | undefined,
  withScenes = true
) {
  const source = subtreeIds(folders, id);
  const map = new Map([...source].map((old) => [old, uid('fld')]));
  const sceneMap = new Map<string, string>();
  if (withScenes) {
    for (const f of folders.filter((x) => source.has(x.id))) {
      for (const i of f.items ?? []) {
        if (i.kind === 'scene' && scenes.some((s) => s.id === i.refId)) sceneMap.set(i.refId, uid('scene'));
      }
    }
  }
  const copies = folders
    .filter((f) => source.has(f.id))
    .map((f) => ({
      ...f,
      id: map.get(f.id)!,
      name: f.id === id ? `${f.name} (نسخة)` : f.name,
      at: f.id === id ? undefined : f.at,
      parentId: f.id === id ? parentId : map.get(f.parentId!),
      items: (f.items ?? []).flatMap((i) => {
        if (i.kind !== 'scene') return [copyItem(i)];
        const scene = sceneMap.get(i.refId);
        return scene ? [folderItem('scene', scene)] : [];
      }),
    }));
  const shotCopies = shots
    .filter((s) => source.has(shotFolderOf(folders, s)))
    .map((s) => ({
      ...s,
      id: uid('shot'),
      sceneId: sceneMap.get(s.sceneId) ?? s.sceneId,
      // When the scene wasn't copied (e.g. role cannot edit scenes), pin the shot copy to the copied folder
      folderId: s.folderId
        ? map.get(s.folderId)
        : sceneMap.has(s.sceneId)
          ? undefined
          : map.get(shotFolderOf(folders, s)),
      items: s.items?.map(copyItem),
    }));
  const sceneCopies = scenes.filter((s) => sceneMap.has(s.id)).map((s) => ({ ...s, id: sceneMap.get(s.id)! }));
  return {
    folders: [...folders, ...copies],
    shots: [...shots, ...shotCopies],
    scenes: [...scenes, ...sceneCopies],
  };
}

// A shot is listed under its scene when it has no folder of its own, or shares the scene's folder
export function nestsUnderScene(folders: ShotFolder[], scenes: SceneItem[], shot: StoryboardShot): boolean {
  if (!scenes.some((s) => s.id === shot.sceneId)) return false;
  const own = folders.find((f) => f.id === shot.folderId);
  return !own || !!own.items?.some((i) => i.kind === 'scene' && i.refId === shot.sceneId);
}

export const newShot = (count: number, sceneId: string, folderId?: string): StoryboardShot => ({
  id: uid('shot'),
  sceneId,
  ...(folderId ? { folderId } : {}),
  title: `لقطة ${count + 1}`,
  shotType: 'لقطة متوسطة (Medium)',
  cameraMovement: 'ثابتة (Static)',
  lens: '35mm',
  durationSec: 4,
  description: '',
  audioNote: '',
  status: 'مسودة',
});

export const folderItem = (kind: FolderItemKind, refId: string): FolderItem => ({
  id: `${kind}-${refId}`,
  kind,
  refId,
});

// An item lives in one place: take it out everywhere, then add it to the target.
// target: folder id, shot id, '' for the project root, null to leave it unfiled.
export function placeItem(
  folders: ShotFolder[],
  rootItems: FolderItem[],
  shots: StoryboardShot[],
  item: FolderItem,
  target: string | null
) {
  // Scenes hold shots, so they can never sit inside one
  if (item.kind === 'scene' && shots.some((s) => s.id === target)) {
    return { shotFolders: folders, rootItems, shots };
  }
  const without = (list: FolderItem[]) => list.filter((i) => i.id !== item.id);
  const moveIn = <T extends { id: string; items?: FolderItem[] }>(box: T): T => {
    const items = without(box.items ?? []);
    if (box.id === target) return { ...box, items: [...items, item] };
    return items.length === (box.items ?? []).length ? box : { ...box, items };
  };
  // Subfolders listed below the item that leaves move up by one, so they stay where they were
  const shift = (f: ShotFolder) => {
    const parent = f.parentId ? folders.find((p) => p.id === f.parentId) : undefined;
    const siblings = parent ? parent.items ?? [] : rootItems;
    const index = siblings.findIndex((i) => i.id === item.id);
    return f.at !== undefined && index !== -1 && index < f.at ? { ...f, at: f.at - 1 } : f;
  };
  return {
    shotFolders: folders.map((f) => moveIn(shift(f))),
    rootItems: target === '' ? [...without(rootItems), item] : without(rootItems),
    shots: shots.map(moveIn),
  };
}

// Reorder what is directly inside parent ('' = root): items and subfolders share one list.
// moving and spot are folder or item ids. Returns null if either one is not in that parent.
export function arrange(
  folders: ShotFolder[],
  rootItems: FolderItem[],
  parent: string,
  moving: string,
  spot: string,
  after: boolean
) {
  type Entry = { folder?: ShotFolder; item?: FolderItem };
  const key = (e: Entry) => (e.folder ?? e.item)!.id;
  const items = parent ? folders.find((f) => f.id === parent)?.items ?? [] : rootItems;
  const ids = new Set(folders.map((f) => f.id));
  const list: Entry[] = [];
  let used = 0;
  for (const { folder } of folderTree(folders)) {
    if ((folder.parentId && ids.has(folder.parentId) ? folder.parentId : '') !== parent) continue;
    while (used < Math.min(folder.at ?? items.length, items.length)) list.push({ item: items[used++] });
    list.push({ folder });
  }
  while (used < items.length) list.push({ item: items[used++] });

  const moved = list.find((e) => key(e) === moving);
  const rest = list.filter((e) => e !== moved);
  const index = rest.findIndex((e) => key(e) === spot);
  if (!moved || index === -1) return null;
  rest.splice(index + (after ? 1 : 0), 0, moved);

  const nextItems = rest.flatMap((e) => (e.item ? [e.item] : []));
  const ordered: ShotFolder[] = [];
  let above = 0;
  for (const e of rest) {
    if (e.item) above++;
    else ordered.push({ ...e.folder!, at: above < nextItems.length ? above : undefined });
  }
  const orderedIds = new Set(ordered.map((f) => f.id));
  let n = 0;
  const next = folders.map((f) => (orderedIds.has(f.id) ? ordered[n++] : f));
  return {
    shotFolders: parent ? next.map((f) => (f.id === parent ? { ...f, items: nextItems } : f)) : next,
    rootItems: parent ? rootItems : nextItems,
  };
}

// Where a shot lives: its own folder, otherwise the folder its scene is filed in ('' = project root)
export function shotFolderOf(folders: ShotFolder[], shot: StoryboardShot): string {
  if (shot.folderId && folders.some((f) => f.id === shot.folderId)) return shot.folderId;
  const sceneItem = `scene-${shot.sceneId}`;
  return folders.find((f) => f.items?.some((i) => i.id === sceneItem))?.id ?? '';
}

// Folder names from the top level down to this folder
export function folderPath(folders: ShotFolder[], id: string): string[] {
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

// selection: 'all', 'scene:<id>' or a folder id (the shots that live in it or below)
export function shotsFor(folders: ShotFolder[], shots: StoryboardShot[], selection: string) {
  if (selection === 'all') return shots;
  if (selection.startsWith('scene:')) return shots.filter((s) => s.sceneId === selection.slice(6));
  const ids = subtreeIds(folders, selection);
  return shots.filter((s) => ids.has(shotFolderOf(folders, s)));
}

// Move one scene just before another in the project's scene order
export function moveBefore<T extends { id: string }>(list: T[], id: string, beforeId: string): T[] {
  const moving = list.find((x) => x.id === id);
  if (!moving || id === beforeId) return list;
  const rest = list.filter((x) => x.id !== id);
  const at = rest.findIndex((x) => x.id === beforeId);
  if (at === -1) return list;
  rest.splice(at, 0, moving);
  return rest;
}

// Where a project file lives in the storyboard folders tree (folder, shot, root, or unfiled)
export function fileLocation(
  folders: ShotFolder[],
  rootItems: FolderItem[],
  shots: StoryboardShot[],
  fileId: string
): { target: string; folderId?: string; shotId?: string; label: string } {
  const isFile = (i: FolderItem) => (i.kind === 'file' || i.kind === 'audio') && i.refId === fileId;
  for (const f of folders) {
    if (f.items?.some(isFile)) {
      return { target: f.id, folderId: f.id, label: folderPath(folders, f.id).join(' / ') };
    }
  }
  for (const s of shots) {
    if (s.items?.some(isFile)) {
      const fId = shotFolderOf(folders, s);
      const prefix = fId ? `${folderPath(folders, fId).join(' / ')} / ` : '';
      return { target: s.id, folderId: fId || undefined, shotId: s.id, label: `${prefix}${s.title}` };
    }
  }
  if (rootItems.some(isFile)) {
    return { target: '__root__', label: 'الجذر' };
  }
  return { target: '', label: '' };
}

// Remove a deleted file from folders, rootItems, shots[].items, and prompts[].refs
export function removeFileRefs(p: FilmProject, fileId: string): Partial<FilmProject> {
  const isFile = (i: FolderItem) => (i.kind === 'file' || i.kind === 'audio') && i.refId === fileId;
  const folders = p.shotFolders ?? [];
  const rootItems = p.rootItems ?? [];
  const drop = (items: FolderItem[]) => items.filter((i) => !isFile(i));
  const nextFolders = folders.map((original) => {
    const parent = original.parentId ? folders.find((x) => x.id === original.parentId) : undefined;
    const siblings = parent ? parent.items ?? [] : rootItems;
    const removedBefore =
      original.at !== undefined ? siblings.slice(0, original.at).filter(isFile).length : 0;
    const f =
      original.at !== undefined && removedBefore > 0
        ? { ...original, at: Math.max(0, original.at - removedBefore) }
        : original;
    const items = drop(f.items ?? []);
    return items.length === (f.items ?? []).length ? f : { ...f, items };
  });
  return {
    files: p.files.filter((f) => f.id !== fileId),
    shotFolders: nextFolders,
    rootItems: drop(rootItems),
    shots: p.shots.map((s) => {
      const before = s.items ?? [];
      const items = drop(before);
      return items.length === before.length ? s : { ...s, items };
    }),
    ...(p.prompts
      ? {
          prompts: p.prompts.map((pr) => ({
            ...pr,
            refs: pr.refs.filter((r) => !(r.kind === 'file' && r.sourceId === fileId)),
          })),
        }
      : {}),
  };
}

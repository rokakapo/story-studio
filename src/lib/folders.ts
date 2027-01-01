import { FilmProject, FolderItem, FolderItemKind, ShotFolder, StoryboardShot } from '../types';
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

// Deleting a folder removes its subfolders; their shots move up to the deleted folder's parent
export function removeFolder(folders: ShotFolder[], shots: StoryboardShot[], id: string) {
  const gone = subtreeIds(folders, id);
  const parent = folders.find((f) => f.id === id)?.parentId;
  return {
    folders: folders.filter((f) => !gone.has(f.id)),
    shots: shots.map((s) => (s.folderId && gone.has(s.folderId) ? { ...s, folderId: parent } : s)),
  };
}

// Duplicate a folder, its subfolders and their shots under another folder (or the root)
export function copyFolder(
  folders: ShotFolder[],
  shots: StoryboardShot[],
  id: string,
  parentId: string | undefined
) {
  const source = subtreeIds(folders, id);
  const map = new Map([...source].map((old) => [old, uid('fld')]));
  const copies = folders
    .filter((f) => source.has(f.id))
    .map((f) => ({
      ...f,
      id: map.get(f.id)!,
      name: f.id === id ? `${f.name} (نسخة)` : f.name,
      at: f.id === id ? undefined : f.at,
      parentId: f.id === id ? parentId : map.get(f.parentId!),
    }));
  const shotCopies = shots
    .filter((s) => s.folderId && source.has(s.folderId))
    .map((s) => ({ ...s, id: uid('shot'), folderId: map.get(s.folderId!) }));
  return { folders: [...folders, ...copies], shots: [...shots, ...shotCopies] };
}

export const folderItem = (kind: FolderItemKind, refId: string): FolderItem => ({
  id: `${kind}-${refId}`,
  kind,
  refId,
});

// An item lives in one place: take it out everywhere, then add it to the target.
// target: folder id, '' for the project root, null to leave it unfiled.
export function placeItem(
  folders: ShotFolder[],
  rootItems: FolderItem[],
  item: FolderItem,
  target: string | null
) {
  const without = (list: FolderItem[]) => list.filter((i) => i.id !== item.id);
  // Subfolders listed below the item that leaves move up by one, so they stay where they were
  const shift = (f: ShotFolder) => {
    const siblings = f.parentId ? folders.find((p) => p.id === f.parentId)?.items ?? [] : rootItems;
    const index = siblings.findIndex((i) => i.id === item.id);
    return f.at !== undefined && index !== -1 && index < f.at ? { ...f, at: f.at - 1 } : f;
  };
  return {
    shotFolders: folders.map((original) => {
      const f = shift(original);
      const items = without(f.items ?? []);
      if (f.id === target) return { ...f, items: [...items, item] };
      return items.length === (f.items ?? []).length ? f : { ...f, items };
    }),
    rootItems: target === '' ? [...without(rootItems), item] : without(rootItems),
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

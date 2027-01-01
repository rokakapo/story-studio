import { ShotFolder, StoryboardShot } from '../types';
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
  const sorted = [...folders].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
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
      parentId: f.id === id ? parentId : map.get(f.parentId!),
    }));
  const shotCopies = shots
    .filter((s) => s.folderId && source.has(s.folderId))
    .map((s) => ({ ...s, id: uid('shot'), folderId: map.get(s.folderId!) }));
  return { folders: [...folders, ...copies], shots: [...shots, ...shotCopies] };
}

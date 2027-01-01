import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  FileAudio,
  FileImage,
  FileVideo,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  FolderPlus,
  Link,
  MoreVertical,
  Palette,
  Pencil,
  Pin,
  Plus,
  ScrollText,
  Search,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AuthSession,
  FilmProject,
  FolderItem,
  FolderItemKind,
  ProjectFile,
  ShotFolder,
  StoryboardShot,
} from '../types';
import { uid } from '../lib/storage';
import { uploadProjectAsset } from '../lib/api';
import { canEdit } from '../lib/permissions';
import {
  arrange,
  copyFolder,
  folderItem,
  folderTree,
  moveBefore,
  nestsUnderScene,
  newShot,
  placeItem,
  removeFolder,
  shotsFor,
  subtreeIds,
} from '../lib/folders';
import { FolderItemModal, ProjectUpdater } from './FolderItemModal';
import { categoryIcon, inferCategory } from './FilesSection';

export const DRAG_TYPE = 'application/x-studio';
export type DragData =
  | { type: 'item'; id: string; kind: FolderItemKind; refId: string }
  | { type: 'folder' | 'shot'; id: string };

interface ShotFoldersProps {
  project: FilmProject;
  auth?: AuthSession | null;
  workerUrl: string;
  onUpdate: ProjectUpdater;
  activeId: string; // 'all' is the project root
  statusFilter: string;
  onSelect: (id: string) => void;
  onStatusFilter: (status: string) => void;
  onOpenShot: (id: string) => void;
}

const STATUSES = ['all', 'مسودة', 'قيد المراجعة', 'معتمد'];
const COLORS = ['#38bdf8', '#facc15', '#a3e635', '#34d399', '#f87171', '#f472b6', '#c084fc', '#a1a1aa'];
const WEB_URL = 'https://story-studio-web.pages.dev/';
const MENU_WIDTH = 220;
const AUDIO = 'صوت وموسيقى';
const MAX_UPLOAD = 50 * 1024 * 1024; // same limit as the Worker
const ICONS: Record<FolderItemKind, React.ReactNode> = {
  scene: <ScrollText className="w-3.5 h-3.5 shrink-0 text-amber-400" />,
  prompt: <Wand2 className="w-3.5 h-3.5 shrink-0 text-purple-400" />,
  audio: <FileAudio className="w-3.5 h-3.5 shrink-0 text-emerald-400" />,
  file: <FileText className="w-3.5 h-3.5 shrink-0 text-sky-400" />,
};

// Images and videos are project files, listed as their own choices under a shot
type Media = 'image' | 'video';
const MEDIA = {
  image: { label: 'صورة', upload: 'رفع صورة', category: 'مراجع صور', accept: 'image/*' },
  video: { label: 'فيديو', upload: 'رفع فيديو', category: 'فيديو', accept: 'video/*' },
} as const;

type Panel = 'main' | 'color' | 'move' | 'copy' | 'delete' | 'link' | 'add' | Media | FolderItemKind;

export const ShotFolders: React.FC<ShotFoldersProps> = ({
  project,
  auth,
  workerUrl,
  onUpdate,
  activeId,
  statusFilter,
  onSelect,
  onStatusFilter,
  onOpenShot,
}) => {
  const folders = project.shotFolders ?? [];
  const rootItems = project.rootItems ?? [];
  const shots = project.shots;
  const canFolders = canEdit(project.myRole, 'storyboard');
  const canKind: Record<FolderItemKind, boolean> = {
    scene: canEdit(project.myRole, 'scenes'),
    prompt: canEdit(project.myRole, 'prompts'),
    audio: canEdit(project.myRole, 'files'),
    file: canEdit(project.myRole, 'files'),
  };
  const canAdd = canFolders || Object.values(canKind).some(Boolean);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  // Either renaming a folder (id) or adding one under parentId
  const [editing, setEditing] = useState<{ id?: string; parentId?: string } | null>(null);
  const [name, setName] = useState('');
  // id '' is the project root
  const [menu, setMenu] = useState<{ id: string; top: number; left: number; panel: Panel } | null>(null);
  const [open, setOpen] = useState<{ kind: FolderItemKind; refId: string } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // The insertion line shown above or below a row while dragging
  const [line, setLine] = useState<{ key: string; after: boolean } | null>(null);
  const dragging = useRef<DragData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Names of everything that can be filed; items whose source was deleted are skipped
  const library: Record<FolderItemKind, Array<{ refId: string; name: string }>> = {
    scene: project.scenes.map((s) => ({ refId: s.id, name: s.title })),
    prompt: (project.prompts ?? []).map((p) => ({ refId: p.id, name: p.title })),
    audio: project.files.filter((f) => f.category === AUDIO).map((f) => ({ refId: f.id, name: f.name })),
    file: project.files.filter((f) => f.category !== AUDIO).map((f) => ({ refId: f.id, name: f.name })),
  };
  const nameOf = (i: FolderItem) => library[i.kind]?.find((x) => x.refId === i.refId)?.name;
  const iconFor = (kind: FolderItemKind, refId: string) => {
    const file = kind === 'file' ? project.files.find((f) => f.id === refId) : undefined;
    return file ? categoryIcon(file.category, 'w-3.5 h-3.5 shrink-0') : ICONS[kind];
  };
  const filed = new Set(
    [...rootItems, ...folders.flatMap((f) => f.items ?? []), ...shots.flatMap((s) => s.items ?? [])].map(
      (i) => `${i.kind}-${i.refId}`
    )
  );
  const isShot = (id: string | null) => shots.some((s) => s.id === id);
  const unfiled = (['scene', 'prompt', 'audio'] as FolderItemKind[]).flatMap((kind) =>
    library[kind].map((x) => folderItem(kind, x.refId)).filter((i) => !filed.has(i.id))
  );

  const q = query.trim().toLowerCase();
  const matches = (text?: string) => !!text && text.toLowerCase().includes(q);
  const tree = folderTree(folders);
  const hidden = new Set<string>();
  collapsed.forEach((id) => subtreeIds(folders, id).forEach((child) => child !== id && hidden.add(child)));
  // A shot is listed under its folder, otherwise under its scene, otherwise under the project
  const folderIds = new Set(folders.map((f) => f.id));
  const nests = (s: StoryboardShot) => nestsUnderScene(folders, project.scenes, s);
  const inFolderShots = (id: string) => shots.filter((s) => s.folderId === id && !nests(s));
  const sceneShots = (sceneId: string) => shots.filter((s) => s.sceneId === sceneId && nests(s));
  const looseShots = shots.filter((s) => !folderIds.has(s.folderId ?? '') && !nests(s));
  const shotMatches = (s: StoryboardShot) => matches(s.title) || !!s.items?.some((i) => matches(nameOf(i)));
  const itemShots = (i: FolderItem) => (i.kind === 'scene' ? sceneShots(i.refId) : []);
  const found = (f: ShotFolder) =>
    matches(f.name) ||
    inFolderShots(f.id).some(shotMatches) ||
    (f.items ?? []).some((i) => matches(nameOf(i)) || itemShots(i).some(shotMatches));
  const shown = q
    ? tree.filter((n) => [...subtreeIds(folders, n.folder.id)].some((id) => folders.some((f) => f.id === id && found(f))))
    : tree.filter((n) => !hidden.has(n.folder.id));
  const menuFolder = menu?.id ? folders.find((f) => f.id === menu.id) : undefined;

  const saveFolders = (fn: (list: ShotFolder[]) => ShotFolder[]) =>
    onUpdate(project.id, (p) => ({ shotFolders: fn(p.shotFolders ?? []) }));
  const patch = (id: string, changes: Partial<ShotFolder>) =>
    saveFolders((list) => list.map((f) => (f.id === id ? { ...f, ...changes } : f)));
  const filing = (p: FilmProject, item: FolderItem, target: string | null): Partial<FilmProject> =>
    placeItem(p.shotFolders ?? [], p.rootItems ?? [], p.shots, item, target);
  const place = (item: FolderItem, target: string | null) =>
    onUpdate(project.id, (p) => filing(p, item, target));

  // Drop on the top or bottom edge of a row: put it before or after that row
  const reorder = (data: DragData, spot: string, after: boolean) => {
    if (data.type === 'shot') return;
    onUpdate(project.id, (p) => {
      const holder = p.shots.find((s) => s.items?.some((i) => i.id === spot));
      if (holder) {
        if (data.type !== 'item' || data.kind === 'scene' || data.id === spot) return {};
        const moving = { id: data.id, kind: data.kind, refId: data.refId };
        const patch = filing(p, moving, holder.id);
        patch.shots = patch.shots!.map((s) => {
          if (s.id !== holder.id) return s;
          const items = (s.items ?? []).filter((i) => i.id !== moving.id);
          const idx = items.findIndex((i) => i.id === spot);
          if (idx === -1) return s;
          items.splice(idx + (after ? 1 : 0), 0, moving);
          return { ...s, items };
        });
        return patch;
      }
      const list = p.shotFolders ?? [];
      const roots = p.rootItems ?? [];
      const targetFolder = list.find((f) => f.id === spot);
      const owner = list.find((f) => f.items?.some((i) => i.id === spot));
      const parent = targetFolder
        ? list.some((f) => f.id === targetFolder.parentId) ? targetFolder.parentId! : ''
        : owner ? owner.id : roots.some((i) => i.id === spot) ? '' : null;

      if (data.type === 'folder') {
        if (parent === null || data.id === spot || subtreeIds(list, data.id).has(parent)) return {};
        const moved = list.map((f) => (f.id === data.id ? { ...f, parentId: parent || undefined, at: undefined } : f));
        return arrange(moved, roots, parent, data.id, spot, after) ?? {};
      }

      if (data.type !== 'item') return {};
      const moving = { id: data.id, kind: data.kind, refId: data.refId };
      if (moving.id === spot) return {};
      const patch = filing(p, moving, parent);
      if (parent !== null) Object.assign(patch, arrange(patch.shotFolders!, patch.rootItems!, parent, moving.id, spot, after));
      // Scene order follows the order in the list
      if (moving.kind === 'scene' && spot.startsWith('scene-')) {
        const other = spot.slice('scene-'.length);
        let scenes = moveBefore(patch.scenes ?? p.scenes, moving.refId, other);
        if (after) scenes = moveBefore(scenes, other, moving.refId);
        patch.scenes = scenes;
      }
      return patch;
    });
  };

  // Change where a shot belongs and, when dropped on another shot, its order
  const placeShot = (id: string, change: Partial<StoryboardShot>, spot?: { id: string; after: boolean }) =>
    onUpdate(project.id, (p) => {
      let next = p.shots.map((s) => (s.id === id ? { ...s, ...change } : s));
      if (spot && spot.id !== id) {
        next = moveBefore(next, id, spot.id);
        if (spot.after) next = moveBefore(next, spot.id, id);
      }
      return { shots: next };
    });

  const expand = (id: string) =>
    setCollapsed((prev) => new Set([...prev].filter((x) => x !== id)));

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Add a shot under a scene and/or folder, and open the branch so it is visible
  const addShot = (sceneId: string, folderId?: string, branch?: string) => {
    if (branch) expand(branch);
    const shot = newShot(shots.length, sceneId, folderId);
    onUpdate(project.id, (p) => ({ shots: [...p.shots, { ...shot, title: `لقطة ${p.shots.length + 1}` }] }));
    window.setTimeout(() => onOpenShot(shot.id), 0);
  };

  const addScene = (target: string) => {
    const id = uid('scene');
    onUpdate(project.id, (p) => ({
      scenes: [
        ...p.scenes,
        {
          id,
          title: `مشهد جديد ${p.scenes.length + 1}`,
          tag: 'مشهد عادي',
          setting: 'داخلي',
          timeOfDay: 'ليل',
          location: '',
          lighting: '',
          summary: '',
          action: '',
          dialogue: '',
          props: [],
          characterIds: [],
        },
      ],
      ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], p.shots, folderItem('scene', id), target),
    }));
    setOpen({ kind: 'scene', refId: id });
  };

  const addPrompt = (target: string) => {
    const id = uid('prompt');
    expand(target);
    onUpdate(project.id, (p) => ({
      prompts: [
        ...(p.prompts ?? []),
        {
          id,
          title: `برومبت ${(p.prompts ?? []).length + 1}`,
          text: '',
          target: '',
          aspectRatio: p.idea.aspectRatio,
          refs: [],
          ...(p.shots.some((s) => s.id === target) ? { shotId: target } : {}),
          updatedAt: new Date().toISOString(),
        },
      ],
      ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], p.shots, folderItem('prompt', id), target),
    }));
    setOpen({ kind: 'prompt', refId: id });
  };

  // Anything from the computer is uploaded, listed in the files tab and filed in the folder
  const uploadFiles = async (list: File[], target: string) => {
    if (!list.length) return;
    if (!auth?.accessToken) return setError('سجّل الدخول لرفع الملفات');
    setError('');
    expand(target);
    setBusy(true);
    const failed: string[] = [];
    for (const f of list) {
      if (f.size > MAX_UPLOAD) {
        failed.push(`${f.name}: أكبر من 50 ميجا`);
        continue;
      }
      try {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? 'bin';
        const category = inferCategory(ext);
        const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, project.id, f, { category });
        const file: ProjectFile = {
          id: uid('file'),
          assetId: uploaded.id,
          name: uploaded.filename,
          category,
          mimeType: f.type || undefined,
          sizeBytes: uploaded.sizeBytes,
          ext,
          syncState: 'متزامن مع R2',
          addedAt: new Date().toISOString().slice(0, 10),
        };
        const item = folderItem(category === AUDIO ? 'audio' : 'file', file.id);
        onUpdate(project.id, (p) => ({
          files: [file, ...p.files],
          ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], p.shots, item, target),
        }));
      } catch (err) {
        failed.push(`${f.name}: ${err instanceof Error ? err.message : 'تعذر الرفع'}`);
      }
    }
    setError(failed.join('، '));
    setBusy(false);
  };

  const drag = (data: DragData) => (e: React.DragEvent) => {
    e.stopPropagation();
    dragging.current = data;
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(data));
    e.dataTransfer.effectAllowed = 'move';
  };
  const endDrag = () => {
    dragging.current = null;
    setLine(null);
    setDropTarget(null);
  };
  // null means "into the folder"; otherwise before (false) or after (true) the row.
  // Shots and files from the computer can only go into a folder.
  const edge = (e: React.DragEvent, canNest: boolean) => {
    if (!dragging.current || dragging.current.type === 'shot' || !canFolders) return null;
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - box.top) / box.height;
    return canNest && ratio > 0.3 && ratio < 0.7 ? null : ratio >= 0.5;
  };
  const lineStyle = (key: string): React.CSSProperties =>
    line?.key === key ? { boxShadow: `0 ${line.after ? 2 : -2}px 0 #facc15` } : {};

  // target: folder id, '' for the root, null for the unfiled list.
  // spot: set on folder rows, whose edges reorder instead of nesting
  const drop = (target: string | null, spot?: string) => ({
    onDragOver: (e: React.DragEvent) => {
      const types = e.dataTransfer.types;
      if (!types.includes(DRAG_TYPE) && !types.includes('Files')) return;
      e.preventDefault();
      const after = spot ? edge(e, true) : null;
      setLine(spot && after !== null ? { key: spot, after } : null);
      setDropTarget(after === null ? target ?? 'unfiled' : null);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDropTarget(null);
      setLine(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const after = spot ? edge(e, true) : null;
      endDrag();
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) {
        if (target) expand(target);
        if (canKind.file && target !== null) void uploadFiles(Array.from(e.dataTransfer.files), target);
        return;
      }
      const data = JSON.parse(raw) as DragData;
      if (!canFolders) return;
      if (spot && after !== null) return reorder(data, spot, after);
      if (target) expand(target);
      if (data.type === 'item') place({ id: data.id, kind: data.kind, refId: data.refId }, target);
      else if (data.type === 'shot' && target !== null) {
        onUpdate(project.id, (p) => ({
          shots: p.shots.map((s) => (s.id === data.id ? { ...s, folderId: target || undefined } : s)),
        }));
      } else if (data.type === 'folder' && target !== null && !subtreeIds(folders, data.id).has(target)) {
        patch(data.id, { parentId: target || undefined, at: undefined });
      }
    },
  });

  const startEdit = (target: { id?: string; parentId?: string }, current = '') => {
    setMenu(null);
    setQuery('');
    if (target.parentId) expand(target.parentId);
    setEditing(target);
    setName(current);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (cleaned && editing?.id) {
      patch(editing.id, { name: cleaned });
    } else if (cleaned && editing) {
      const folder: ShotFolder = { id: uid('fld'), name: cleaned };
      if (editing.parentId) folder.parentId = editing.parentId;
      saveFolders((list) => [...list, folder]);
      onSelect(folder.id);
    }
    setEditing(null);
  };

  const openMenu = (id: string, panel: Panel, button: HTMLElement) => {
    const rect = button.getBoundingClientRect();
    setMenu({
      id,
      panel,
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 360)),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8)),
    });
  };

  const linkFor = (id: string) => `${WEB_URL}?project=${encodeURIComponent(project.id)}&folder=${encodeURIComponent(id)}`;
  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(linkFor(id));
      setMenu(null);
    } catch {
      setMenu((m) => (m ? { ...m, panel: 'link' } : m));
    }
  };

  const nameForm = (depth: number) => (
    <form onSubmit={submit} className="flex items-center gap-1 px-2 py-1" style={{ marginInlineStart: depth * 14 }}>
      <input
        autoFocus
        data-view
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
        placeholder="اسم المجلد..."
        className="min-w-0 flex-1 rounded border border-studio-yellow bg-transparent px-2 py-1 text-xs focus:outline-none"
      />
      <button type="submit" className="p-1 text-zinc-500 hover:text-emerald-400">
        <Check className="w-3.5 h-3.5" />
      </button>
    </form>
  );

  const rowClass = (active: boolean, over: boolean) =>
    `group flex items-center gap-0.5 rounded-lg pe-1 ${
      over
        ? 'ring-1 ring-studio-yellow bg-studio-yellow/10'
        : active
          ? 'bg-zinc-200 dark:bg-zinc-800'
          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/50'
    }`;

  const iconButton = (active: boolean) =>
    `p-1 rounded ${active ? 'text-studio-yellow' : 'text-zinc-500 hover:text-studio-yellow'}`;

  // A drag with no local data is a card coming from the grid
  const maybeShot = (e: React.DragEvent) =>
    canFolders && e.dataTransfer.types.includes(DRAG_TYPE) && (!dragging.current || dragging.current.type === 'shot');
  const shotIn = (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    const data = raw ? (JSON.parse(raw) as DragData) : null;
    return canFolders && data?.type === 'shot' ? data.id : null;
  };

  // Something that can be filed under a shot: a prompt or file row, or files from the computer
  const forShot = (e: React.DragEvent) => {
    const data = dragging.current;
    if (!canFolders) return false;
    if (data) return data.type === 'item' && data.kind !== 'scene';
    return canKind.file && e.dataTransfer.types.includes('Files');
  };

  const shotRow = (shot: StoryboardShot, depth: number) => {
    const children = (shot.items ?? []).filter((i) => nameOf(i) !== undefined);
    const closed = !q && collapsed.has(shot.id);
    return (
    <React.Fragment key={shot.id}>
    <div
      draggable={canFolders}
      onDragStart={drag({ type: 'shot', id: shot.id })}
      onDragEnd={endDrag}
      onDragOver={(e) => {
        if (forShot(e)) {
          e.preventDefault();
          e.stopPropagation();
          setLine(null);
          setDropTarget(shot.id);
          return;
        }
        if (!maybeShot(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const box = e.currentTarget.getBoundingClientRect();
        setDropTarget(null);
        setLine({ key: shot.id, after: e.clientY > box.top + box.height / 2 });
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setLine(null);
        setDropTarget(null);
      }}
      onDrop={(e) => {
        if (forShot(e)) {
          e.preventDefault();
          e.stopPropagation();
          const data = dragging.current;
          endDrag();
          expand(shot.id);
          if (data?.type === 'item') place({ id: data.id, kind: data.kind, refId: data.refId }, shot.id);
          else void uploadFiles(Array.from(e.dataTransfer.files), shot.id);
          return;
        }
        const id = shotIn(e);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        const box = e.currentTarget.getBoundingClientRect();
        endDrag();
        // Dropped beside a shot: join the same scene and folder
        placeShot(id, { sceneId: shot.sceneId, folderId: folderIds.has(shot.folderId ?? '') ? shot.folderId : undefined }, {
          id: shot.id,
          after: e.clientY > box.top + box.height / 2,
        });
      }}
      className={`${rowClass(false, dropTarget === shot.id)} cursor-grab`}
      style={{ marginInlineStart: depth * 14, ...lineStyle(shot.id) }}
    >
      {children.length > 0 && (
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            toggle(shot.id);
          }}
          className="p-0.5 text-zinc-500 hover:text-zinc-300"
        >
          {closed ? <ChevronLeft className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      )}
      <button onClick={() => onOpenShot(shot.id)} title={shot.title} className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1 text-xs text-zinc-500 dark:text-zinc-400">
        <Camera className="w-3.5 h-3.5 shrink-0" />
        <span className="shrink-0 tabular-nums">{shots.indexOf(shot) + 1}.</span>
        <span className="truncate">{shot.title}</span>
      </button>
      {canFolders && (
        <button title="إضافة تحت اللقطة" onClick={(e) => openMenu(shot.id, 'add', e.currentTarget)} className={iconButton(menu?.id === shot.id)}>
          <Plus className="w-3 h-3" />
        </button>
      )}
    </div>
    {!closed && children.map((i) => itemRow(i, depth + 1, true))}
    </React.Fragment>
    );
  };

  const itemRow = (i: FolderItem, depth: number, inFolder: boolean) => {
    const label = nameOf(i);
    if (label === undefined) return null;
    const active = i.kind === 'scene' && activeId === `scene:${i.refId}`;
    const nested = itemShots(i);
    const closed = !q && collapsed.has(i.id);
    return (
      <React.Fragment key={i.id}>
      <div
        draggable={canFolders}
        onDragStart={drag({ type: 'item', id: i.id, kind: i.kind, refId: i.refId })}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          if (i.kind === 'scene' && maybeShot(e)) {
            e.preventDefault();
            e.stopPropagation();
            setLine(null);
            setDropTarget(i.id);
            return;
          }
          const data = dragging.current;
          if (!canFolders || !data || (!inFolder && data.type !== 'item')) return;
          e.preventDefault();
          e.stopPropagation();
          setDropTarget(null);
          setLine({ key: i.id, after: edge(e, false)! });
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setLine(null);
          setDropTarget(null);
        }}
        onDrop={(e) => {
          const shotId = i.kind === 'scene' ? shotIn(e) : null;
          if (shotId) {
            e.preventDefault();
            e.stopPropagation();
            endDrag();
            placeShot(shotId, { sceneId: i.refId, folderId: undefined });
            return;
          }
          const data = dragging.current;
          if (!canFolders || !data || (!inFolder && data.type !== 'item')) return;
          e.preventDefault();
          e.stopPropagation();
          const after = edge(e, false)!;
          endDrag();
          reorder(data, i.id, after);
        }}
        className={`${rowClass(active, dropTarget === i.id)} cursor-grab`}
        style={{ marginInlineStart: depth * 14, ...lineStyle(i.id) }}
      >
        {nested.length > 0 && (
          <button
            type="button"
            draggable={false}
            onClick={(e) => {
              e.stopPropagation();
              toggle(i.id);
            }}
            className="p-0.5 text-zinc-500 hover:text-zinc-300"
          >
            {closed ? <ChevronLeft className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        )}
        <button
          onClick={() => (i.kind === 'scene' ? onSelect(`scene:${i.refId}`) : setOpen(i))}
          className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1 text-xs"
        >
          {iconFor(i.kind, i.refId)}
          <span className="truncate">{label}</span>
        </button>
        {i.kind === 'scene' && (
          <button title="فتح المشهد" onClick={() => setOpen(i)} className={`${iconButton(false)} opacity-0 group-hover:opacity-100`}>
            <Pencil className="w-3 h-3" />
          </button>
        )}
        {i.kind === 'scene' && canFolders && (
          <button
            title="إضافة لقطة للمشهد"
            onClick={() => addShot(i.refId, folders.find((f) => f.items?.some((x) => x.id === i.id))?.id, i.id)}
            className={iconButton(false)}
          >
            <Plus className="w-3 h-3" />
          </button>
        )}
        {inFolder && canFolders && (
          <button title="إخراج من المجلد" onClick={() => place(i, null)} className={`${iconButton(false)} opacity-0 group-hover:opacity-100`}>
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
      {!closed && nested.map((s) => shotRow(s, depth + 1))}
      </React.Fragment>
    );
  };

  const item = (label: string, icon: React.ReactNode, onClick: () => void, danger = false, key?: string) => (
    <button
      key={key}
      onClick={onClick}
      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
        danger ? 'text-red-500' : ''
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );

  const destinations = (action: (parentId: string | undefined) => void, exclude: Set<string>) => (
    <div className="max-h-64 overflow-y-auto studio-scrollbar">
      {item(project.title, <FolderOpen className="w-4 h-4 shrink-0 text-studio-yellow" />, () => action(undefined))}
      {tree
        .filter((n) => !exclude.has(n.folder.id))
        .map((n) => (
          <div key={n.folder.id} style={{ paddingInlineStart: (n.depth + 1) * 12 }}>
            {item(n.folder.name, <Folder className="w-4 h-4 shrink-0" style={{ color: n.folder.color ?? COLORS[0] }} />, () =>
              action(n.folder.id)
            )}
          </div>
        ))}
    </div>
  );

  // "Scene / prompt / audio": create a new one, or pick an existing one
  const picker = (choice: FolderItemKind | Media, target: string) => {
    const media = choice === 'image' || choice === 'video' ? MEDIA[choice] : undefined;
    const kind: FolderItemKind = choice === 'image' || choice === 'video' ? 'file' : choice;
    const here = target
      ? (folders.find((f) => f.id === target) ?? shots.find((s) => s.id === target))?.items ?? []
      : rootItems;
    const existing = library[kind].filter(
      (x) =>
        !here.some((i) => i.kind === kind && i.refId === x.refId) &&
        (!media || project.files.find((f) => f.id === x.refId)?.category === media.category)
    );
    const create = media?.upload ?? { scene: 'مشهد جديد', prompt: 'برومبت جديد', audio: 'رفع مقطع', file: 'رفع ملف' }[kind];
    return (
      <>
        {kind === 'audio' || kind === 'file' ? (
          <label className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <Upload className="w-4 h-4" />
            {create}
            <input
              type="file"
              multiple
              accept={media?.accept ?? (kind === 'audio' ? 'audio/*' : undefined)}
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                setMenu(null);
                void uploadFiles(list, target);
              }}
            />
          </label>
        ) : (
          item(create, <Plus className="w-4 h-4" />, () => {
            setMenu(null);
            (kind === 'scene' ? addScene : addPrompt)(target);
          })
        )}
        {canFolders && existing.length > 0 && (
          <div className="border-t border-zinc-200 dark:border-zinc-800 mt-1 pt-1 max-h-52 overflow-y-auto studio-scrollbar">
            <p className="px-3 py-1 text-[11px] text-zinc-500">أو اختر من الموجود</p>
            {existing.map((x) =>
              item(
                x.name,
                iconFor(kind, x.refId),
                () => {
                  expand(target);
                  place(folderItem(kind, x.refId), target);
                  setMenu(null);
                },
                false,
                x.refId
              )
            )}
          </div>
        )}
      </>
    );
  };

  const renderMenu = () => {
    const { panel, id, top, left } = menu!;
    const folder = menuFolder;
    const go = (next: Panel) => () => setMenu((m) => (m ? { ...m, panel: next } : m));
    return (
      <>
        <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} />
        <div
          className="fixed z-50 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1.5 shadow-2xl"
          style={{ top, left, width: MENU_WIDTH }}
        >
          {panel === 'add' && (
            <>
              {canFolders && !isShot(id) && (
                <>
                  {item('مجلد جديد', <FolderPlus className="w-4 h-4" />, () => startEdit({ parentId: id || undefined }))}
                  {item('لقطة', <Camera className="w-4 h-4" />, () => {
                    setMenu(null);
                    const scene = folder?.items?.find((i) => i.kind === 'scene' && project.scenes.some((s) => s.id === i.refId));
                    addShot(scene?.refId ?? '', folder?.id, id);
                  })}
                </>
              )}
              {canKind.scene && !isShot(id) && item('مشهد', ICONS.scene, go('scene'))}
              {canKind.file && item(MEDIA.image.label, <FileImage className="w-4 h-4 text-sky-400" />, go('image'))}
              {canKind.file && item(MEDIA.video.label, <FileVideo className="w-4 h-4 text-purple-400" />, go('video'))}
              {canKind.prompt && item('برومبت', ICONS.prompt, go('prompt'))}
              {canKind.audio && item('مقطع صوتي', ICONS.audio, go('audio'))}
              {canKind.file && item('ملف', ICONS.file, go('file'))}
            </>
          )}
          {(panel === 'scene' || panel === 'prompt' || panel === 'audio' || panel === 'file' || panel === 'image' || panel === 'video') &&
            picker(panel, id)}
          {folder && panel === 'main' && (
            <>
              {canFolders && (
                <>
                  {item(folder.pinned ? 'إلغاء التثبيت' : 'تثبيت', <Pin className="w-4 h-4" />, () => {
                    patch(folder.id, { pinned: folder.pinned ? undefined : true });
                    setMenu(null);
                  })}
                  {item('تعديل الاسم', <Pencil className="w-4 h-4" />, () => startEdit({ id: folder.id }, folder.name))}
                  {item('اللون', <Palette className="w-4 h-4" />, go('color'))}
                  {item('إضافة مجلد فرعي', <FolderPlus className="w-4 h-4" />, () => startEdit({ parentId: folder.id }))}
                  {item('نقل إلى', <ArrowRightLeft className="w-4 h-4" />, go('move'))}
                  {item('نسخ إلى', <Copy className="w-4 h-4" />, go('copy'))}
                </>
              )}
              {item('نسخ الرابط', <Link className="w-4 h-4" />, () => void copyLink(folder.id))}
              {canFolders && item('حذف', <Trash2 className="w-4 h-4" />, go('delete'), true)}
            </>
          )}
          {folder && panel === 'color' && (
            <div className="grid grid-cols-4 gap-2 p-2">
              {COLORS.map((color) => (
                <button
                  key={color}
                  title={color}
                  onClick={() => {
                    patch(folder.id, { color });
                    setMenu(null);
                  }}
                  className={`w-7 h-7 rounded-full ${folder.color === color ? 'ring-2 ring-white' : ''}`}
                  style={{ background: color }}
                />
              ))}
            </div>
          )}
          {folder &&
            panel === 'move' &&
            destinations((parentId) => {
              patch(folder.id, { parentId, at: undefined });
              setMenu(null);
            }, subtreeIds(folders, folder.id))}
          {folder &&
            panel === 'copy' &&
            destinations((parentId) => {
              onUpdate(project.id, (p) => {
                const next = copyFolder(p.shotFolders ?? [], p.shots, p.scenes, folder.id, parentId, canKind.scene);
                return { shotFolders: next.folders, shots: next.shots, ...(canKind.scene ? { scenes: next.scenes } : {}) };
              });
              setMenu(null);
            }, new Set())}
          {folder && panel === 'delete' && (
            <div className="p-2 space-y-2">
              <p className="text-xs leading-relaxed">
                حذف المجلد وكل مجلداته الفرعية؟ محتوياته لا تُحذف، بل تنتقل للمستوى الأعلى.
              </p>
              {item(
                'تأكيد الحذف',
                <Trash2 className="w-4 h-4" />,
                () => {
                  onUpdate(project.id, (p) => {
                    return removeFolder(p.shotFolders ?? [], p.rootItems ?? [], p.shots, folder.id);
                  });
                  setMenu(null);
                },
                true
              )}
            </div>
          )}
          {folder && panel === 'link' && (
            <input
              data-view
              readOnly
              autoFocus
              dir="ltr"
              onFocus={(e) => e.target.select()}
              value={linkFor(folder.id)}
              className="w-full bg-transparent border border-zinc-700 rounded px-2 py-1 text-xs"
            />
          )}
        </div>
      </>
    );
  };

  // folderTree gives the folders in order; each open folder's items are emitted around its subfolders
  const rows: React.ReactNode[] = [];
  type Level = { folder?: ShotFolder; depth: number; used: number; closed: boolean };
  const stack: Level[] = [{ depth: -1, used: 0, closed: false }];
  const itemsUpTo = (level: Level, end?: number) => {
    const list = level.folder ? level.folder.items ?? [] : rootItems;
    const stop = Math.min(end ?? list.length, list.length);
    while (level.used < stop) {
      const i = list[level.used++];
      if (!level.closed && (!q || (level.folder && matches(level.folder.name)) || matches(nameOf(i)) || itemShots(i).some(shotMatches))) {
        rows.push(itemRow(i, level.depth + 1, true));
      }
    }
  };
  const closeLevel = () => {
    const level = stack.pop()!;
    itemsUpTo(level);
    const id = level.folder?.id;
    if (editing && !editing.id && editing.parentId === id) {
      rows.push(<React.Fragment key={`new-${id ?? 'root'}`}>{nameForm(level.depth + 1)}</React.Fragment>);
    }
  };
  const folderRow = (f: ShotFolder, depth: number, closed: boolean) =>
    editing?.id === f.id ? (
      <React.Fragment key={f.id}>{nameForm(depth)}</React.Fragment>
    ) : (
      <div
        key={f.id}
        {...drop(f.id, f.id)}
        draggable={canFolders}
        onDragStart={drag({ type: 'folder', id: f.id })}
        onDragEnd={endDrag}
        className={rowClass(activeId === f.id, dropTarget === f.id)}
        style={{ marginInlineStart: depth * 14, ...lineStyle(f.id) }}
      >
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            toggle(f.id);
          }}
          className="p-0.5 text-zinc-500 hover:text-zinc-300"
        >
          {closed ? <ChevronLeft className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
        <button onClick={() => onSelect(f.id)} className="flex flex-1 min-w-0 items-center gap-1.5 py-1.5 text-sm">
          <Folder className="w-4 h-4 shrink-0" style={{ color: f.color ?? COLORS[0] }} />
          <span className="truncate">{f.name}</span>
          {f.pinned && <Pin className="w-3 h-3 shrink-0 text-zinc-500" />}
        </button>
        <span className="text-[11px] text-zinc-500 px-1">{shotsFor(folders, shots, f.id).length}</span>
        {canAdd && (
          <button title="إضافة" onClick={(e) => openMenu(f.id, 'add', e.currentTarget)} className={iconButton(false)}>
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
        <button title="خيارات" onClick={(e) => openMenu(f.id, 'main', e.currentTarget)} className={iconButton(false)}>
          <MoreVertical className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  for (const { folder: f, depth } of shown) {
    while (stack[stack.length - 1].depth >= depth) closeLevel();
    itemsUpTo(stack[stack.length - 1], f.at);
    const closed = !q && collapsed.has(f.id);
    rows.push(folderRow(f, depth, closed));
    if (!closed) {
      inFolderShots(f.id)
        .filter((s) => !q || matches(f.name) || shotMatches(s))
        .forEach((s) => rows.push(shotRow(s, depth + 1)));
    }
    stack.push({ folder: f, depth, used: 0, closed });
  }
  while (stack.length) closeLevel();
  looseShots.filter((s) => !q || shotMatches(s)).forEach((s) => rows.push(shotRow(s, 0)));

  return (
    <aside className="w-full md:w-80 xl:w-96 shrink-0 md:sticky md:top-0 md:max-h-[calc(100vh-11.5rem)] flex flex-col overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-2">
      <div className="shrink-0 space-y-1 pb-1">
      <div className="flex items-center justify-between px-2 py-1">
        <span className="text-xs font-semibold text-zinc-500">المجلدات</span>
        <div className="flex items-center">
          <button
            title="بحث"
            onClick={() => {
              setSearchOpen((v) => !v);
              setQuery('');
            }}
            className={iconButton(searchOpen)}
          >
            <Search className="w-4 h-4" />
          </button>
          <button title="فلتر" onClick={() => setFilterOpen((v) => !v)} className={iconButton(filterOpen || statusFilter !== 'all')}>
            <Filter className="w-4 h-4" />
          </button>
          {canAdd && (
            <button title="إضافة" onClick={(e) => openMenu('', 'add', e.currentTarget)} className={iconButton(menu?.id === '')}>
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {searchOpen && (
        <input
          data-view
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث..."
          className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-transparent px-2 py-1 text-xs focus:outline-none focus:border-studio-yellow"
        />
      )}

      {filterOpen && (
        <select
          data-view
          value={statusFilter}
          onChange={(e) => onStatusFilter(e.target.value)}
          className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs"
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === 'all' ? 'كل الحالات' : s}
            </option>
          ))}
        </select>
      )}

      {busy && <p className="px-2 text-xs text-zinc-500">جاري الرفع...</p>}
      {error && <p className="px-2 text-xs text-rose-500">{error}</p>}

      <div {...drop('')} className={rowClass(activeId === 'all', dropTarget === '')}>
        <button onClick={() => onSelect('all')} className="flex flex-1 min-w-0 items-center gap-2 px-2 py-2 text-sm font-semibold">
          <FolderOpen className="w-4 h-4 text-studio-yellow shrink-0" />
          <span className="truncate">{project.title}</span>
        </button>
        <span className="text-[11px] text-zinc-500 px-1">{shots.length}</span>
      </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain studio-scrollbar pe-1 pb-2 space-y-1">
        <div className="ps-4 space-y-1">
          {rows}
        </div>

        {unfiled.length > 0 && (
          <div {...drop(null)} className={`pt-2 border-t border-zinc-200 dark:border-zinc-800 rounded-lg ${dropTarget === 'unfiled' ? 'ring-1 ring-studio-yellow' : ''}`}>
            <p className="px-2 pb-1 text-[11px] text-zinc-500">غير مرتبة — اسحبها لأي مجلد</p>
            <div className="max-h-[28rem] overflow-y-auto studio-scrollbar">
              {unfiled.filter((i) => !q || matches(nameOf(i))).map((i) => itemRow(i, 0, false))}
            </div>
          </div>
        )}
      </div>

      {menu && renderMenu()}
      {open && (
        <FolderItemModal
          kind={open.kind}
          refId={open.refId}
          project={project}
          auth={auth}
          workerUrl={workerUrl}
          canEdit={canKind[open.kind]}
          onUpdate={onUpdate}
          onClose={() => setOpen(null)}
        />
      )}
    </aside>
  );
};

import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  FileAudio,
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
  Tv,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AuthSession,
  EpisodeItem,
  EpisodeStatus,
  FilmProject,
  FolderItem,
  FolderItemKind,
  ProjectFile,
  ShotFolder,
} from '../types';
import { uid } from '../lib/storage';
import { uploadProjectAsset } from '../lib/api';
import { canEdit } from '../lib/permissions';
import {
  addEpisodeFolders,
  copyFolder,
  episodeFolderId,
  episodeFolderName,
  episodeOf,
  folderItem,
  folderTree,
  moveBefore,
  placeItem,
  removeFolder,
  shotsFor,
  subtreeIds,
} from '../lib/folders';
import { FolderItemModal, ProjectUpdater } from './FolderItemModal';

export const DRAG_TYPE = 'application/x-studio';
export type DragData =
  | { type: 'item'; kind: FolderItemKind; refId: string }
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
}

const STATUSES = ['all', 'مسودة', 'قيد المراجعة', 'معتمد'];
const COLORS = ['#38bdf8', '#facc15', '#a3e635', '#34d399', '#f87171', '#f472b6', '#c084fc', '#a1a1aa'];
const WEB_URL = 'https://story-studio-web.pages.dev/';
const MENU_WIDTH = 220;
const AUDIO = 'صوت وموسيقى';
const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|aac|flac)$/i;
const ICONS: Record<FolderItemKind, React.ReactNode> = {
  scene: <ScrollText className="w-3.5 h-3.5 shrink-0 text-amber-400" />,
  prompt: <Wand2 className="w-3.5 h-3.5 shrink-0 text-purple-400" />,
  audio: <FileAudio className="w-3.5 h-3.5 shrink-0 text-emerald-400" />,
};

type Panel = 'main' | 'color' | 'move' | 'copy' | 'delete' | 'link' | 'episode' | 'add' | FolderItemKind;
const EPISODE_STATUSES: EpisodeStatus[] = ['كتابة', 'ستوري بورد', 'قيد الإنتاج', 'مكتمل'];

export const ShotFolders: React.FC<ShotFoldersProps> = ({
  project,
  auth,
  workerUrl,
  onUpdate,
  activeId,
  statusFilter,
  onSelect,
  onStatusFilter,
}) => {
  const folders = project.shotFolders ?? [];
  const rootItems = project.rootItems ?? [];
  const shots = project.shots;
  const canFolders = canEdit(project.myRole, 'storyboard');
  const canKind: Record<FolderItemKind, boolean> = {
    scene: canEdit(project.myRole, 'scenes'),
    prompt: canEdit(project.myRole, 'prompts'),
    audio: canEdit(project.myRole, 'files'),
  };
  const canAdd = canFolders || Object.values(canKind).some(Boolean);
  const isSeries = project.projectType === 'series';
  const episodeIds = (project.episodes ?? []).map((e) => e.id).join();

  useEffect(() => {
    if (isSeries && canFolders) onUpdate(project.id, addEpisodeFolders);
  }, [isSeries, canFolders, episodeIds, project.episodeFolders?.length]);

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Names of everything that can be filed; items whose source was deleted are skipped
  const library: Record<FolderItemKind, Array<{ refId: string; name: string }>> = {
    scene: project.scenes.map((s) => {
      const episode = project.projectType === 'series' && project.episodes?.find((e) => e.id === s.episodeId);
      return { refId: s.id, name: episode ? `${episode.code} · ${s.title}` : s.title };
    }),
    prompt: (project.prompts ?? []).map((p) => ({ refId: p.id, name: p.title })),
    audio: project.files.filter((f) => f.category === AUDIO).map((f) => ({ refId: f.id, name: f.name })),
  };
  const nameOf = (i: FolderItem) => library[i.kind].find((x) => x.refId === i.refId)?.name;
  const filed = new Set([...rootItems, ...folders.flatMap((f) => f.items ?? [])].map((i) => i.id));
  const unfiled = (Object.keys(library) as FolderItemKind[]).flatMap((kind) =>
    library[kind].map((x) => folderItem(kind, x.refId)).filter((i) => !filed.has(i.id))
  );

  const q = query.trim().toLowerCase();
  const matches = (text?: string) => !!text && text.toLowerCase().includes(q);
  const tree = folderTree(folders);
  const hidden = new Set<string>();
  collapsed.forEach((id) => subtreeIds(folders, id).forEach((child) => child !== id && hidden.add(child)));
  const shown = q
    ? tree.filter((n) => matches(n.folder.name) || (n.folder.items ?? []).some((i) => matches(nameOf(i))))
    : tree.filter((n) => !hidden.has(n.folder.id));
  const menuFolder = menu?.id ? folders.find((f) => f.id === menu.id) : undefined;

  const saveFolders = (fn: (list: ShotFolder[]) => ShotFolder[]) =>
    onUpdate(project.id, (p) => ({ shotFolders: fn(p.shotFolders ?? []) }));
  const patch = (id: string, changes: Partial<ShotFolder>) =>
    saveFolders((list) => list.map((f) => (f.id === id ? { ...f, ...changes } : f)));
  // A scene filed under an episode folder belongs to that episode
  const filing = (p: FilmProject, item: FolderItem, target: string | null): Partial<FilmProject> => {
    const episodeId = target ? episodeOf(p.shotFolders ?? [], target) : undefined;
    return {
      ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], item, target),
      ...(item.kind === 'scene' && episodeId
        ? { scenes: p.scenes.map((s) => (s.id === item.refId ? { ...s, episodeId } : s)) }
        : {}),
    };
  };
  const place = (item: FolderItem, target: string | null) =>
    onUpdate(project.id, (p) => filing(p, item, target));

  // Dropping an item on another one puts it just before it, in the same folder
  const placeBefore = (moving: FolderItem, before: FolderItem) =>
    onUpdate(project.id, (p) => {
      const owner = (p.shotFolders ?? []).find((f) => f.items?.some((i) => i.id === before.id));
      const target = owner ? owner.id : p.rootItems?.some((i) => i.id === before.id) ? '' : null;
      const patch = filing(p, moving, target);
      if (owner) {
        patch.shotFolders = patch.shotFolders!.map((f) =>
          f.id === owner.id ? { ...f, items: moveBefore(f.items ?? [], moving.id, before.id) } : f
        );
      } else if (target === '') {
        patch.rootItems = moveBefore(patch.rootItems!, moving.id, before.id);
      }
      if (moving.kind === 'scene' && before.kind === 'scene') {
        patch.scenes = moveBefore(patch.scenes ?? p.scenes, moving.refId, before.refId);
      }
      return patch;
    });

  const addEpisode = () => {
    const id = uid('ep');
    onUpdate(project.id, (p) => {
      const number = (p.episodes?.length ?? 0) + 1;
      const episode: EpisodeItem = {
        id,
        code: `EP${String(number).padStart(2, '0')}`,
        title: `حلقة ${number}`,
        status: 'كتابة',
      };
      return { episodes: [...(p.episodes ?? []), episode] };
    });
    onSelect(episodeFolderId(id));
  };

  const updateEpisode = (id: string, changes: Partial<EpisodeItem>) =>
    onUpdate(project.id, (p) => {
      const episodes = (p.episodes ?? []).map((e) => (e.id === id ? { ...e, ...changes } : e));
      const episode = episodes.find((e) => e.id === id);
      return {
        episodes,
        shotFolders: (p.shotFolders ?? []).map((f) =>
          episode && f.id === episodeFolderId(id) ? { ...f, name: episodeFolderName(episode) } : f
        ),
      };
    });
  const expand = (id: string) =>
    setCollapsed((prev) => new Set([...prev].filter((x) => x !== id)));

  const addScene = (target: string) => {
    const id = uid('scene');
    onUpdate(project.id, (p) => ({
      scenes: [
        ...p.scenes,
        {
          id,
          episodeId: (target ? episodeOf(p.shotFolders ?? [], target) : undefined) ?? p.episodes?.[0]?.id,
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
      ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], folderItem('scene', id), target),
    }));
    setOpen({ kind: 'scene', refId: id });
  };

  const addPrompt = (target: string) => {
    const id = uid('prompt');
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
          updatedAt: new Date().toISOString(),
        },
      ],
      ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], folderItem('prompt', id), target),
    }));
    setOpen({ kind: 'prompt', refId: id });
  };

  const uploadAudio = async (list: File[], target: string) => {
    const audio = list.filter((f) => f.type.startsWith('audio/') || AUDIO_EXT.test(f.name));
    if (!audio.length) return setError('المجلدات بتستقبل ملفات صوت فقط من الجهاز');
    if (!auth?.accessToken) return setError('سجّل الدخول لرفع المقطع');
    setError('');
    setBusy(true);
    try {
      for (const f of audio) {
        const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, project.id, f, { category: AUDIO });
        const file: ProjectFile = {
          id: uid('file'),
          assetId: uploaded.id,
          name: uploaded.filename,
          category: AUDIO,
          mimeType: f.type || undefined,
          sizeBytes: uploaded.sizeBytes,
          ext: f.name.split('.').pop()?.toLowerCase() ?? 'bin',
          syncState: 'متزامن مع R2',
          addedAt: new Date().toISOString().slice(0, 10),
        };
        onUpdate(project.id, (p) => ({
          files: [file, ...p.files],
          ...placeItem(p.shotFolders ?? [], p.rootItems ?? [], folderItem('audio', file.id), target),
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع المقطع');
    } finally {
      setBusy(false);
    }
  };

  const drag = (data: DragData) => (e: React.DragEvent) => {
    e.stopPropagation();
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(data));
    e.dataTransfer.effectAllowed = 'move';
  };

  // target: folder id, '' for the root, null for the unfiled list
  const drop = (target: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      const types = e.dataTransfer.types;
      if (!types.includes(DRAG_TYPE) && !types.includes('Files')) return;
      e.preventDefault();
      setDropTarget(target ?? 'unfiled');
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      if (target) expand(target);
      const raw = e.dataTransfer.getData(DRAG_TYPE);
      if (!raw) {
        if (canKind.audio && target !== null) void uploadAudio(Array.from(e.dataTransfer.files), target);
        return;
      }
      const data = JSON.parse(raw) as DragData;
      if (!canFolders) return;
      if (data.type === 'item') place(folderItem(data.kind, data.refId), target);
      else if (data.type === 'shot' && target !== null) {
        onUpdate(project.id, (p) => ({
          shots: p.shots.map((s) => (s.id === data.id ? { ...s, folderId: target || undefined } : s)),
        }));
      } else if (data.type === 'folder' && target !== null && !subtreeIds(folders, data.id).has(target)) {
        patch(data.id, { parentId: target || undefined });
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

  const itemRow = (i: FolderItem, depth: number, inFolder: boolean) => {
    const label = nameOf(i);
    if (label === undefined) return null;
    const active = i.kind === 'scene' && activeId === `scene:${i.refId}`;
    return (
      <div
        key={i.id}
        draggable={canFolders}
        onDragStart={drag({ type: 'item', kind: i.kind, refId: i.refId })}
        onDragOver={(e) => {
          if (canFolders && e.dataTransfer.types.includes(DRAG_TYPE)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          const raw = e.dataTransfer.getData(DRAG_TYPE);
          const data = raw ? (JSON.parse(raw) as DragData) : null;
          if (!canFolders || data?.type !== 'item') return;
          e.preventDefault();
          e.stopPropagation();
          setDropTarget(null);
          placeBefore(folderItem(data.kind, data.refId), i);
        }}
        className={`${rowClass(active, false)} cursor-grab`}
        style={{ marginInlineStart: depth * 14 }}
      >
        <button
          onClick={() => (i.kind === 'scene' ? onSelect(`scene:${i.refId}`) : setOpen(i))}
          className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1 text-xs"
        >
          {ICONS[i.kind]}
          <span className="truncate">{label}</span>
        </button>
        {i.kind === 'scene' && (
          <button title="فتح المشهد" onClick={() => setOpen(i)} className={`${iconButton(false)} opacity-0 group-hover:opacity-100`}>
            <Pencil className="w-3 h-3" />
          </button>
        )}
        {inFolder && canFolders && (
          <button title="إخراج من المجلد" onClick={() => place(i, null)} className={`${iconButton(false)} opacity-0 group-hover:opacity-100`}>
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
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
  const picker = (kind: FolderItemKind, target: string) => {
    const here = target ? folders.find((f) => f.id === target)?.items ?? [] : rootItems;
    const existing = library[kind].filter((x) => !here.some((i) => i.id === folderItem(kind, x.refId).id));
    const create = { scene: 'مشهد جديد', prompt: 'برومبت جديد', audio: 'رفع مقطع' }[kind];
    return (
      <>
        {kind === 'audio' ? (
          <label className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <Upload className="w-4 h-4" />
            {create}
            <input
              type="file"
              multiple
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                setMenu(null);
                if (list.length) void uploadAudio(list, target);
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
                ICONS[kind],
                () => {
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

  const menuEpisode = menuFolder && project.episodes?.find((e) => episodeFolderId(e.id) === menuFolder.id);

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
              {canFolders && item('مجلد جديد', <FolderPlus className="w-4 h-4" />, () => startEdit({ parentId: id || undefined }))}
              {!id && isSeries && canKind.scene && item('حلقة جديدة', <Tv className="w-4 h-4 text-sky-400" />, () => {
                addEpisode();
                setMenu(null);
              })}
              {canKind.scene && item('مشهد', ICONS.scene, go('scene'))}
              {canKind.prompt && item('برومبت', ICONS.prompt, go('prompt'))}
              {canKind.audio && item('مقطع صوتي', ICONS.audio, go('audio'))}
            </>
          )}
          {(panel === 'scene' || panel === 'prompt' || panel === 'audio') && picker(panel, id)}
          {folder && panel === 'main' && (
            <>
              {canFolders && (
                <>
                  {item(folder.pinned ? 'إلغاء التثبيت' : 'تثبيت', <Pin className="w-4 h-4" />, () => {
                    patch(folder.id, { pinned: folder.pinned ? undefined : true });
                    setMenu(null);
                  })}
                  {menuEpisode
                    ? canKind.scene && item('بيانات الحلقة', <Tv className="w-4 h-4" />, go('episode'))
                    : item('تعديل الاسم', <Pencil className="w-4 h-4" />, () => startEdit({ id: folder.id }, folder.name))}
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
          {menuEpisode && panel === 'episode' && (
            <div className="p-2 space-y-2 text-xs">
              <input data-view dir="ltr" value={menuEpisode.code} onChange={(e) => updateEpisode(menuEpisode.id, { code: e.target.value })} className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-transparent px-2 py-1 font-mono" />
              <input data-view value={menuEpisode.title} onChange={(e) => updateEpisode(menuEpisode.id, { title: e.target.value })} placeholder="عنوان الحلقة" className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-transparent px-2 py-1" />
              <select data-view value={menuEpisode.status} onChange={(e) => updateEpisode(menuEpisode.id, { status: e.target.value as EpisodeStatus })} className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1">
                {EPISODE_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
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
              patch(folder.id, { parentId });
              setMenu(null);
            }, subtreeIds(folders, folder.id))}
          {folder &&
            panel === 'copy' &&
            destinations((parentId) => {
              onUpdate(project.id, (p) => {
                const next = copyFolder(p.shotFolders ?? [], p.shots, folder.id, parentId);
                return { shotFolders: next.folders, shots: next.shots };
              });
              setMenu(null);
            }, new Set())}
          {folder && panel === 'delete' && (
            <div className="p-2 space-y-2">
              <p className="text-xs leading-relaxed">
                حذف المجلد وكل مجلداته الفرعية؟{menuEpisode ? ' وستُحذف الحلقة نفسها.' : ''} اللقطات والمشاهد والبرومبت والصوت لا تُحذف.
              </p>
              {item(
                'تأكيد الحذف',
                <Trash2 className="w-4 h-4" />,
                () => {
                  onUpdate(project.id, (p) => {
                    const next = removeFolder(p.shotFolders ?? [], p.shots, folder.id);
                    const gone = subtreeIds(p.shotFolders ?? [], folder.id);
                    return {
                      shotFolders: next.folders,
                      shots: next.shots,
                      ...(canKind.scene && p.episodes?.some((e) => gone.has(episodeFolderId(e.id)))
                        ? { episodes: p.episodes.filter((e) => !gone.has(episodeFolderId(e.id))) }
                        : {}),
                    };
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

  return (
    <aside className="w-full md:w-60 shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-2 space-y-1">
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

      {busy && <p className="px-2 text-xs text-zinc-500">جاري رفع الصوت...</p>}
      {error && <p className="px-2 text-xs text-rose-500">{error}</p>}

      <div {...drop('')} className={rowClass(activeId === 'all', dropTarget === '')}>
        <button onClick={() => onSelect('all')} className="flex flex-1 min-w-0 items-center gap-2 px-2 py-2 text-sm font-semibold">
          <FolderOpen className="w-4 h-4 text-studio-yellow shrink-0" />
          <span className="truncate">{project.title}</span>
        </button>
        <span className="text-[11px] text-zinc-500 px-1">{shots.length}</span>
      </div>

      <div className="ps-4 space-y-1">
        {rootItems.filter((i) => !q || matches(nameOf(i))).map((i) => itemRow(i, 0, true))}
        {shown.map(({ folder: f, depth }) => {
          const closed = !q && collapsed.has(f.id);
          return (
            <React.Fragment key={f.id}>
              {editing?.id === f.id ? (
                nameForm(depth)
              ) : (
                <div
                  {...drop(f.id)}
                  draggable={canFolders}
                  onDragStart={drag({ type: 'folder', id: f.id })}
                  className={rowClass(activeId === f.id, dropTarget === f.id)}
                  style={{ marginInlineStart: q ? 0 : depth * 14 }}
                >
                  <button
                    onClick={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (!next.delete(f.id)) next.add(f.id);
                        return next;
                      })
                    }
                    className="p-0.5 text-zinc-500"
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
              )}
              {!closed && (f.items ?? []).filter((i) => !q || matches(f.name) || matches(nameOf(i))).map((i) => itemRow(i, q ? 1 : depth + 1, true))}
              {editing && !editing.id && editing.parentId === f.id && nameForm(depth + 1)}
            </React.Fragment>
          );
        })}
        {editing && !editing.id && !editing.parentId && nameForm(0)}
      </div>

      {unfiled.length > 0 && (
        <div {...drop(null)} className={`pt-2 border-t border-zinc-200 dark:border-zinc-800 rounded-lg ${dropTarget === 'unfiled' ? 'ring-1 ring-studio-yellow' : ''}`}>
          <p className="px-2 pb-1 text-[11px] text-zinc-500">غير مرتبة — اسحبها لأي مجلد</p>
          <div className="max-h-72 overflow-y-auto studio-scrollbar">
            {unfiled.filter((i) => !q || matches(nameOf(i))).map((i) => itemRow(i, 0, false))}
          </div>
        </div>
      )}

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

import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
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
  Search,
  Trash2,
} from 'lucide-react';
import { ShotFolder, StoryboardShot } from '../types';
import { uid } from '../lib/storage';
import { copyFolder, folderTree, removeFolder, subtreeIds } from '../lib/folders';

interface ShotFoldersProps {
  projectId: string;
  projectTitle: string;
  folders: ShotFolder[];
  shots: StoryboardShot[];
  activeId: string; // 'all' is the project root
  statusFilter: string;
  onSelect: (id: string) => void;
  onStatusFilter: (status: string) => void;
  onChange: (folders: ShotFolder[], shots?: StoryboardShot[]) => void;
}

const STATUSES = ['all', 'مسودة', 'قيد المراجعة', 'معتمد'];
const COLORS = ['#38bdf8', '#facc15', '#a3e635', '#34d399', '#f87171', '#f472b6', '#c084fc', '#a1a1aa'];
const WEB_URL = 'https://story-studio-web.pages.dev/';
const MENU_WIDTH = 208;

type Panel = 'main' | 'color' | 'move' | 'copy' | 'delete' | 'link';

export const ShotFolders: React.FC<ShotFoldersProps> = ({
  projectId,
  projectTitle,
  folders,
  shots,
  activeId,
  statusFilter,
  onSelect,
  onStatusFilter,
  onChange,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  // Either renaming a folder (id) or adding one under parentId
  const [editing, setEditing] = useState<{ id?: string; parentId?: string } | null>(null);
  const [name, setName] = useState('');
  const [menu, setMenu] = useState<{ id: string; top: number; left: number; panel: Panel } | null>(null);

  const q = query.trim().toLowerCase();
  const tree = folderTree(folders);
  const shown = q ? tree.filter((n) => n.folder.name.toLowerCase().includes(q)) : tree;
  const countIn = (id: string) => {
    const ids = subtreeIds(folders, id);
    return shots.filter((s) => s.folderId && ids.has(s.folderId)).length;
  };
  const menuFolder = menu ? folders.find((f) => f.id === menu.id) : undefined;

  const patch = (id: string, changes: Partial<ShotFolder>) =>
    onChange(folders.map((f) => (f.id === id ? { ...f, ...changes } : f)));

  const startEdit = (target: { id?: string; parentId?: string }, current = '') => {
    setMenu(null);
    setQuery('');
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
      onChange([...folders, folder]);
      onSelect(folder.id);
    }
    setEditing(null);
  };

  const openMenu = (id: string, button: HTMLElement) => {
    const rect = button.getBoundingClientRect();
    setMenu({
      id,
      panel: 'main',
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 360)),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8)),
    });
  };

  const copyLink = async (id: string) => {
    const link = `${WEB_URL}?project=${encodeURIComponent(projectId)}&folder=${encodeURIComponent(id)}`;
    try {
      await navigator.clipboard.writeText(link);
      setMenu(null);
    } catch {
      setMenu((m) => (m ? { ...m, panel: 'link' } : m));
    }
  };

  const nameForm = (depth: number) => (
    <form data-edit onSubmit={submit} className="flex items-center gap-1 px-2 py-1" style={{ marginInlineStart: depth * 14 }}>
      <input
        autoFocus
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

  const rowClass = (active: boolean) =>
    `group flex items-center gap-1 rounded-lg pe-1 ${
      active ? 'bg-zinc-200 dark:bg-zinc-800' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/50'
    }`;

  const iconButton = (active: boolean) =>
    `p-1 rounded ${active ? 'text-studio-yellow' : 'text-zinc-500 hover:text-studio-yellow'}`;

  const item = (label: string, icon: React.ReactNode, onClick: () => void, edit = true, danger = false) => (
    <button
      {...(edit ? { 'data-edit': true } : {})}
      onClick={onClick}
      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
        danger ? 'text-red-500' : ''
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  const destinations = (action: (parentId: string | undefined) => void, exclude: Set<string>) => (
    <div className="max-h-64 overflow-y-auto studio-scrollbar">
      {item(projectTitle, <FolderOpen className="w-4 h-4 shrink-0 text-studio-yellow" />, () => action(undefined))}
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

  const renderMenu = (folder: ShotFolder) => {
    const panel = menu!.panel;
    const go = (next: Panel) => () => setMenu((m) => (m ? { ...m, panel: next } : m));
    return (
      <>
        <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} />
        <div
          className="fixed z-50 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1.5 shadow-2xl"
          style={{ top: menu!.top, left: menu!.left, width: MENU_WIDTH }}
        >
          {panel === 'main' && (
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
              {item('نسخ الرابط', <Link className="w-4 h-4" />, () => void copyLink(folder.id), false)}
              {item('حذف', <Trash2 className="w-4 h-4" />, go('delete'), true, true)}
            </>
          )}
          {panel === 'color' && (
            <div data-edit className="grid grid-cols-4 gap-2 p-2">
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
          {panel === 'move' &&
            destinations((parentId) => {
              patch(folder.id, { parentId });
              setMenu(null);
            }, subtreeIds(folders, folder.id))}
          {panel === 'copy' &&
            destinations((parentId) => {
              const next = copyFolder(folders, shots, folder.id, parentId);
              onChange(next.folders, next.shots);
              setMenu(null);
            }, new Set())}
          {panel === 'delete' && (
            <div data-edit className="p-2 space-y-2">
              <p className="text-xs leading-relaxed">
                حذف المجلد وكل مجلداته الفرعية؟ اللقطات لا تُحذف، بل تنتقل للمستوى الأعلى.
              </p>
              {item('تأكيد الحذف', <Trash2 className="w-4 h-4" />, () => {
                const next = removeFolder(folders, shots, folder.id);
                onChange(next.folders, next.shots);
                setMenu(null);
              }, true, true)}
            </div>
          )}
          {panel === 'link' && (
            <input
              data-view
              readOnly
              autoFocus
              dir="ltr"
              onFocus={(e) => e.target.select()}
              value={`${WEB_URL}?project=${encodeURIComponent(projectId)}&folder=${encodeURIComponent(folder.id)}`}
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
          <button
            title="فلتر"
            onClick={() => setFilterOpen((v) => !v)}
            className={iconButton(filterOpen || statusFilter !== 'all')}
          >
            <Filter className="w-4 h-4" />
          </button>
          <button data-edit title="إضافة مجلد" onClick={() => startEdit({})} className={iconButton(false)}>
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {searchOpen && (
        <input
          data-view
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث عن مجلد..."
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

      <div className={rowClass(activeId === 'all')}>
        <button onClick={() => onSelect('all')} className="flex flex-1 min-w-0 items-center gap-2 px-2 py-2 text-sm font-semibold">
          <FolderOpen className="w-4 h-4 text-studio-yellow shrink-0" />
          <span className="truncate">{projectTitle}</span>
        </button>
        <span className="text-[11px] text-zinc-500 px-1">{shots.length}</span>
      </div>

      <div className="ps-4 space-y-1">
        {shown.map(({ folder: f, depth }) => (
          <React.Fragment key={f.id}>
            {editing?.id === f.id ? (
              nameForm(depth)
            ) : (
              <div className={rowClass(activeId === f.id)} style={{ marginInlineStart: q ? 0 : depth * 14 }}>
                <button onClick={() => onSelect(f.id)} className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1.5 text-sm">
                  <Folder className="w-4 h-4 shrink-0" style={{ color: f.color ?? COLORS[0] }} />
                  <span className="truncate">{f.name}</span>
                  {f.pinned && <Pin className="w-3 h-3 shrink-0 text-zinc-500" />}
                </button>
                <span className="text-[11px] text-zinc-500 px-1">{countIn(f.id)}</span>
                <button data-edit title="مجلد فرعي" onClick={() => startEdit({ parentId: f.id })} className={iconButton(false)}>
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button title="خيارات" onClick={(e) => openMenu(f.id, e.currentTarget)} className={iconButton(menu?.id === f.id)}>
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {editing && !editing.id && editing.parentId === f.id && nameForm(depth + 1)}
          </React.Fragment>
        ))}
        {editing && !editing.id && !editing.parentId && nameForm(0)}
      </div>

      {menuFolder && renderMenu(menuFolder)}
    </aside>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Archive,
  Film,
  FolderPlus,
  LogIn,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import { AuthSession, FilmProject } from '../types';

interface SidebarProps {
  projects: FilmProject[];
  activeProjectId: string;
  darkMode: boolean;
  auth?: AuthSession | null;
  onSelectProject: (id: string) => void;
  onCreateProject: (title: string) => void;
  onToggleArchive: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  projects,
  activeProjectId,
  darkMode,
  auth,
  onSelectProject,
  onCreateProject,
  onToggleArchive,
  onDeleteProject,
  onToggleTheme,
  onOpenAuth,
}) => {
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [appVersion, setAppVersion] = useState<string>('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');

  useEffect(() => {
    if (!window.studioAPI?.getAppInfo) return;
    window.studioAPI
      .getAppInfo()
      .then((info) => setAppVersion(info.version))
      .catch(() => undefined);
  }, []);

  const handleCheckUpdates = async () => {
    if (!window.studioAPI?.checkForUpdates) return;
    setCheckingUpdate(true);
    setUpdateMsg('');
    try {
      const res = await window.studioAPI.checkForUpdates();
      if (!res.ok) {
        setUpdateMsg(res.reason === 'dev' ? 'وضع التطوير' : 'تعذر الفحص');
      } else if (res.hasUpdate) {
        setUpdateMsg(`متوفر v${res.latestVersion}`);
      } else {
        setUpdateMsg('أنت على أحدث إصدار');
      }
      window.setTimeout(() => setUpdateMsg(''), 3500);
    } catch {
      setUpdateMsg('تعذر الفحص');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const visibleProjects = projects.filter((p) => {
    const matchesArchive = showArchived ? p.archived : !p.archived;
    const matchesQuery = p.title.toLowerCase().includes(query.trim().toLowerCase());
    return matchesArchive && matchesQuery;
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTitle.trim();
    if (!cleaned) return;
    onCreateProject(cleaned);
    setNewTitle('');
    setIsAdding(false);
  };

  return (
    <aside className="w-72 shrink-0 bg-studio-sidebar text-zinc-200 border-l border-zinc-800 flex flex-col h-full select-none">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-zinc-800/80 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-studio-yellow text-zinc-950 flex items-center justify-center shadow-sm">
          <Film className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-bold text-base tracking-tight text-white">ستوري ستوديو</h1>
          <p className="text-xs text-zinc-400">استوديو إنتاج الأفلام والستوري بورد</p>
        </div>
      </div>

      {/* New Project */}
      <div className="p-4 space-y-3">
        <button
          onClick={() => setIsAdding((v) => !v)}
          className="w-full py-2.5 px-3 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition"
        >
          <FolderPlus className="w-4 h-4" />
          مشروع فيلم جديد
        </button>

        {isAdding && (
          <form onSubmit={handleAdd} className="bg-zinc-900 border border-zinc-700 rounded-lg p-2.5 space-y-2">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="اسم الفيلم أو المشروع..."
              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-studio-yellow"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 bg-studio-yellow text-zinc-950 text-xs font-semibold py-1.5 rounded hover:bg-studio-yellow-hover"
              >
                إنشاء
              </button>
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="flex-1 bg-zinc-800 text-zinc-300 text-xs py-1.5 rounded hover:bg-zinc-700"
              >
                إلغاء
              </button>
            </div>
          </form>
        )}

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث في المشاريع..."
            className="w-full bg-zinc-900/90 border border-zinc-800 rounded-lg pr-9 pl-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
          />
        </div>
      </div>

      {/* List Header */}
      <div className="px-4 pb-2 flex items-center justify-between text-xs text-zinc-400">
        <span>{showArchived ? 'الأرشيف' : 'مشاريعي'} ({visibleProjects.length})</span>
        <button
          onClick={() => setShowArchived((v) => !v)}
          className="hover:text-studio-yellow transition flex items-center gap-1"
        >
          <Archive className="w-3.5 h-3.5" />
          {showArchived ? 'عرض النشطة' : 'عرض الأرشيف'}
        </button>
      </div>

      {/* Projects List */}
      <div className="flex-1 overflow-y-auto studio-scrollbar px-3 space-y-1">
        {visibleProjects.length === 0 ? (
          <div className="text-center text-xs text-zinc-500 py-8 px-3">
            {showArchived ? 'لا توجد مشاريع في الأرشيف.' : 'لا توجد مشاريع مطابقة.'}
          </div>
        ) : (
          visibleProjects.map((project) => {
            const isActive = project.id === activeProjectId;
            return (
              <div
                key={project.id}
                className={`group rounded-lg px-3 py-2.5 cursor-pointer transition border ${
                  isActive
                    ? 'bg-zinc-800/90 border-studio-yellow/50 text-white'
                    : 'border-transparent hover:bg-studio-sidebar-hover text-zinc-300'
                }`}
                onClick={() => onSelectProject(project.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{project.title}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                      {project.scenes.length} مشاهد · {project.shots.length} لقطة · {project.characters.length} شخصيات
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                    <button
                      title={project.archived ? 'استعادة' : 'أرشفة'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleArchive(project.id);
                      }}
                      className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-white"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        title="حذف المشروع"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteProject(project.id);
                        }}
                        className="p-1 rounded hover:bg-red-950 text-zinc-400 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-zinc-800/80 space-y-1.5 text-sm">
        <button
          onClick={onOpenAuth}
          className="w-full px-3 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center justify-between transition text-zinc-200 border border-zinc-800/90 bg-zinc-900/50"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {auth ? (
              <span className="w-6 h-6 rounded-full bg-studio-yellow text-zinc-950 font-bold text-xs flex items-center justify-center shrink-0">
                {auth.user.name.slice(0, 1)}
              </span>
            ) : (
              <LogIn className="w-4 h-4 text-studio-yellow shrink-0" />
            )}
            <span className="truncate text-xs font-semibold">
              {auth ? auth.user.name : 'تسجيل الدخول / حساب جديد'}
            </span>
          </span>
          {auth && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
              {auth.user.systemRole === 'owner' ? 'مالك' : 'عضو'}
            </span>
          )}
        </button>

        <button
          onClick={onToggleTheme}
          className="w-full px-3 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center gap-2.5 transition text-zinc-300"
        >
          {darkMode ? <Sun className="w-4 h-4 text-studio-yellow" /> : <Moon className="w-4 h-4" />}
          {darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
        </button>

        {window.studioAPI && (
          <div className="pt-1.5 mt-1 border-t border-zinc-800/70 space-y-1">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdates}
              className="w-full px-3 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center justify-between transition text-zinc-300 disabled:opacity-50"
            >
              <span className="flex items-center gap-2 text-xs">
                <RefreshCw className={`w-3.5 h-3.5 text-studio-yellow ${checkingUpdate ? 'animate-spin' : ''}`} />
                {checkingUpdate ? 'جاري التحقق...' : 'تحقق من التحديثات'}
              </span>
              {appVersion && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                  v{appVersion}
                </span>
              )}
            </button>
            {updateMsg && (
              <div className="text-[11px] text-center text-emerald-400 px-2">
                {updateMsg}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

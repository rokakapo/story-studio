import React, { useEffect, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Film,
  FolderPlus,
  Globe,
  LogIn,
  Moon,
  Plug,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  UserCog,
} from 'lucide-react';
import { AuthSession, FilmProject, ProjectType } from '../types';
import { useI18n } from '../lib/i18n';

interface SidebarProps {
  projects: FilmProject[];
  activeProjectId: string;
  darkMode: boolean;
  auth?: AuthSession | null;
  onSelectProject: (id: string) => void;
  onCreateProject: (title: string, projectType?: ProjectType) => void;
  onToggleArchive: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onOpenMcp?: () => void;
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
  onOpenMcp,
}) => {
  const { t, lang, isRTL, toggleLang } = useI18n();
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ProjectType>('film');
  const [isAdding, setIsAdding] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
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
        setUpdateMsg(
          res.reason === 'dev'
            ? t('وضع التطوير', 'Dev mode')
            : res.message || t('تعذر الفحص', 'Check failed')
        );
      } else if (res.hasUpdate) {
        setUpdateMsg(t(`متوفر v${res.latestVersion}`, `Available v${res.latestVersion}`));
      } else {
        setUpdateMsg(t('أنت على أحدث إصدار', 'Up to date'));
      }
      window.setTimeout(() => setUpdateMsg(''), 6000);
    } catch {
      setUpdateMsg(t('تعذر الفحص', 'Check failed'));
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
    onCreateProject(cleaned, newType);
    setNewTitle('');
    setNewType('film');
    setIsAdding(false);
  };

  const handleArchiveClick = (project: FilmProject) => {
    const msg = project.archived
      ? t(`استعادة مشروع "${project.title}" من الأرشيف؟`, `Restore "${project.title}" from archive?`)
      : t(`أرشفة مشروع "${project.title}"؟ يمكنك استعادته لاحقاً.`, `Archive "${project.title}"? You can restore it later.`);
    if (window.confirm(msg)) {
      onToggleArchive(project.id);
    }
  };

  const handleDeleteClick = (project: FilmProject) => {
    const msg = t(
      `حذف مشروع "${project.title}" نهائياً؟`,
      `Delete "${project.title}" permanently?`
    );
    if (window.confirm(msg)) {
      onDeleteProject(project.id);
    }
  };

  return (
    <aside
      className={`w-72 shrink-0 bg-studio-sidebar text-zinc-200 border-zinc-800 flex flex-col h-full select-none ${
        isRTL ? 'border-l' : 'border-r'
      }`}
    >
      {/* Brand */}
      <div className="px-5 py-5 border-b border-zinc-800/80 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-studio-yellow text-zinc-950 flex items-center justify-center shadow-sm">
          <Film className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-bold text-base tracking-tight text-white">
            {t('ستوري ستوديو', 'Story Studio')}
          </h1>
          <p className="text-xs text-zinc-400">
            {t('استوديو إنتاج الأفلام والستوري بورد', 'Film & Storyboard Studio')}
          </p>
        </div>
      </div>

      {/* New Project */}
      <div className="p-4 space-y-3">
        <button
          onClick={() => setIsAdding((v) => !v)}
          className="w-full py-2.5 px-3 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2 transition"
        >
          <FolderPlus className="w-4 h-4" />
          {t('مشروع فيلم جديد', 'New Film Project')}
        </button>

        {isAdding && (
          <form onSubmit={handleAdd} className="bg-zinc-900 border border-zinc-700 rounded-lg p-2.5 space-y-2">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('اسم الفيلم أو المسلسل...', 'Film or series title...')}
              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-sm text-white focus:outline-none focus:border-studio-yellow"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setNewType('film')}
                className={`py-1 rounded text-[11px] font-semibold border transition ${
                  newType === 'film'
                    ? 'bg-studio-yellow/20 border-studio-yellow text-studio-yellow'
                    : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                }`}
              >
                {t('فيلم', 'Film')}
              </button>
              <button
                type="button"
                onClick={() => setNewType('series')}
                className={`py-1 rounded text-[11px] font-semibold border transition ${
                  newType === 'series'
                    ? 'bg-studio-yellow/20 border-studio-yellow text-studio-yellow'
                    : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                }`}
              >
                {t('مسلسل', 'Series')}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 bg-studio-yellow text-zinc-950 text-xs font-semibold py-1.5 rounded hover:bg-studio-yellow-hover"
              >
                {t('إنشاء', 'Create')}
              </button>
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="flex-1 bg-zinc-800 text-zinc-300 text-xs py-1.5 rounded hover:bg-zinc-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
            </div>
          </form>
        )}

        {/* Search */}
        <div className="relative">
          <Search
            className={`w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 ${
              isRTL ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('بحث في المشاريع...', 'Search projects...')}
            className={`w-full bg-zinc-900/90 border border-zinc-800 rounded-lg py-2 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600 ${
              isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      {/* List Header */}
      <div className="px-4 pb-2 flex items-center justify-between text-xs text-zinc-400">
        <span>
          {showArchived ? t('الأرشيف', 'Archived') : t('مشاريعي', 'My Projects')} ({visibleProjects.length})
        </span>
        <button
          onClick={() => setShowArchived((v) => !v)}
          className="hover:text-studio-yellow transition flex items-center gap-1"
        >
          <Archive className="w-3.5 h-3.5" />
          {showArchived ? t('عرض النشطة', 'Show Active') : t('عرض الأرشيف', 'Archived')}
        </button>
      </div>

      {/* Projects List */}
      <div className="flex-1 overflow-y-auto studio-scrollbar px-3 space-y-1">
        {visibleProjects.length === 0 ? (
          <div className="text-center text-xs text-zinc-500 py-8 px-3">
            {showArchived
              ? t('لا توجد مشاريع في الأرشيف.', 'No archived projects.')
              : t('لا توجد مشاريع مطابقة.', 'No matching projects.')}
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
                    <div className="font-semibold text-sm truncate flex items-center gap-1.5">
                      <span className="truncate">{project.title}</span>
                      {project.projectType === 'series' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 shrink-0">
                          {t('مسلسل', 'Series')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                      {project.projectType === 'series'
                        ? t(
                            `${(project.episodes ?? []).length} حلقات · ${project.scenes.length} مشاهد · ${project.shots.length} لقطة`,
                            `${(project.episodes ?? []).length} eps · ${project.scenes.length} scenes · ${project.shots.length} shots`
                          )
                        : t(
                            `${project.scenes.length} مشاهد · ${project.shots.length} لقطة · ${project.characters.length} شخصيات`,
                            `${project.scenes.length} scenes · ${project.shots.length} shots · ${project.characters.length} chars`
                          )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                    <button
                      title={project.archived ? t('استعادة', 'Restore') : t('أرشفة', 'Archive')}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleArchiveClick(project);
                      }}
                      className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-white"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    {projects.length > 1 && (
                      <button
                        title={t('حذف المشروع', 'Delete project')}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteClick(project);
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

      {/* Footer Actions: User Accordion + Standalone Update Checker */}
      <div className="p-3 border-t border-zinc-800/80 space-y-2 text-sm">
        {/* User Accordion */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setAccountOpen((v) => !v)}
            className="w-full px-3 py-2.5 hover:bg-studio-sidebar-hover flex items-center justify-between gap-2 transition text-zinc-100"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {auth ? (
                <span className="w-7 h-7 rounded-full bg-studio-yellow text-zinc-950 font-bold text-xs flex items-center justify-center shrink-0">
                  {auth.user.name.slice(0, 1)}
                </span>
              ) : (
                <LogIn className="w-4 h-4 text-studio-yellow shrink-0" />
              )}
              <span className="truncate text-sm font-semibold">
                {auth ? auth.user.name : t('تسجيل الدخول / حساب جديد', 'Sign In / Sign Up')}
              </span>
            </span>

            <span className="flex items-center gap-1.5 shrink-0">
              {auth && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  {auth.user.systemRole === 'owner' ? t('مالك', 'Owner') : t('عضو', 'Member')}
                </span>
              )}
              <ChevronDown
                className={`w-4 h-4 text-zinc-400 transition-transform ${
                  accountOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {accountOpen && (
            <div className="border-t border-zinc-800/80 p-1.5 space-y-1 bg-zinc-950/60">
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center gap-2.5 text-xs text-zinc-300 transition"
              >
                <UserCog className="w-4 h-4 text-studio-yellow" />
                {auth ? t('إدارة الحساب وتسجيل الخروج', 'Account & Sign Out') : t('تسجيل الدخول', 'Sign In')}
              </button>

              <button
                type="button"
                onClick={toggleLang}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center justify-between text-xs text-zinc-300 transition"
              >
                <span className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-studio-yellow" />
                  {t('اللغة', 'Language')}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {lang === 'ar' ? 'English' : 'العربية'}
                </span>
              </button>

              {window.studioAPI && onOpenMcp && (
                <button
                  type="button"
                  onClick={onOpenMcp}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center justify-between text-xs text-zinc-300 transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Plug className="w-4 h-4 text-emerald-400" />
                    {t('تكاملات AI (MCP)', 'AI Integrations (MCP)')}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    HTTP
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center gap-2.5 text-xs text-zinc-300 transition"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-studio-yellow" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
                {darkMode ? t('الوضع النهاري', 'Light Mode') : t('الوضع الليلي', 'Dark Mode')}
              </button>
            </div>
          )}
        </div>

        {/* Standalone Update Checker */}
        {window.studioAPI && (
          <div className="space-y-1">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdates}
              className="w-full px-3 py-2 rounded-lg hover:bg-studio-sidebar-hover flex items-center justify-between transition text-zinc-300 disabled:opacity-50"
            >
              <span className="flex items-center gap-2 text-xs">
                <RefreshCw
                  className={`w-3.5 h-3.5 text-studio-yellow ${checkingUpdate ? 'animate-spin' : ''}`}
                />
                {checkingUpdate
                  ? t('جاري التحقق...', 'Checking...')
                  : t('تحقق من التحديثات', 'Check for Updates')}
              </span>
              {appVersion && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                  v{appVersion}
                </span>
              )}
            </button>
            {updateMsg && (
              <div className="text-[11px] text-center text-emerald-400 px-2 break-words">
                {updateMsg}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

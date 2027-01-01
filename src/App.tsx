import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CloudUpload,
  FolderOpen,
  FolderPlus,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  ScrollText,
  Sparkles,
  Users,
  Users2,
  Wand2,
  WifiOff,
} from 'lucide-react';
import {
  AuthSession,
  FilmProject,
  ProjectType,
  StudioDatabase,
  StudioTab,
} from './types';
import { loadDatabase, saveDatabase, uid } from './lib/storage';
import {
  configureAuthRefresh,
  connectProjectRealtime,
  fetchCloudProjects,
  refreshCloudSession,
  syncProjectToCloud,
} from './lib/api';
import { Sidebar } from './components/Sidebar';
import { IdeaSection } from './components/IdeaSection';
import { CharactersSection } from './components/CharactersSection';
import { ScenesSection } from './components/ScenesSection';
import { StoryboardSection } from './components/StoryboardSection';
import { TeamSection } from './components/TeamSection';
import { FilesSection } from './components/FilesSection';
import { PromptsSection } from './components/PromptsSection';
import { AuthModal } from './components/AuthModal';
import { WebLanding } from './components/WebLanding';
import { InviteAcceptModal } from './components/InviteAcceptModal';
import { UpdateBanner } from './components/UpdateBanner';
import { McpModal } from './components/McpModal';
import { LangToggle, useI18n } from './lib/i18n';
import { applyExternal, applyPull, applyPushResult, markDirty } from './lib/sync';
import { AssetContext } from './components/AssetImage';
import { ActivityBell } from './components/ActivityBell';
import { canEdit, canEditKey, Section } from './lib/permissions';

const TABS: Array<{ id: StudioTab; label: string; step: number; icon: React.ReactNode }> = [
  { id: 'idea', label: 'الفكرة', step: 1, icon: <Sparkles className="w-4 h-4" /> },
  { id: 'characters', label: 'الشخصيات', step: 2, icon: <Users className="w-4 h-4" /> },
  { id: 'scenes', label: 'المشاهد والحركة', step: 3, icon: <ScrollText className="w-4 h-4" /> },
  { id: 'storyboard', label: 'الستوري بورد', step: 4, icon: <Camera className="w-4 h-4" /> },
  { id: 'prompts', label: 'البرومبت', step: 5, icon: <Wand2 className="w-4 h-4" /> },
  { id: 'files', label: 'الملفات', step: 6, icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'team', label: 'فريق العمل', step: 7, icon: <Users2 className="w-4 h-4" /> },
];

export default function App() {
  const { t, isRTL } = useI18n();
  const [db, setDb] = useState<StudioDatabase | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('scenes');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('invite');
  });
  const [showNewProjectInput, setShowNewProjectInput] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [savedIndicator, setSavedIndicator] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  // Opened from a copied folder link: ?project=…&folder=…
  const [folderLink, setFolderLink] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    const folderId = params.get('folder');
    return projectId && folderId ? { projectId, folderId, opened: false } : null;
  });
  const syncingRef = useRef(false);
  const refreshTokenRef = useRef<string | null>(null);

  useEffect(() => {
    refreshTokenRef.current = db?.auth?.refreshToken ?? null;
  }, [db?.auth?.refreshToken]);

  useEffect(() => {
    configureAuthRefresh(async (baseUrl) => {
      const rt = refreshTokenRef.current;
      if (!rt) return null;
      try {
        const refreshed = await refreshCloudSession(baseUrl, rt);
        setDb((prev) =>
          prev && prev.auth
            ? {
                ...prev,
                auth: {
                  ...prev.auth,
                  accessToken: refreshed.accessToken,
                  user: refreshed.user,
                },
              }
            : prev
        );
        return refreshed.accessToken;
      } catch {
        // Refresh token itself expired (30 days) — clear session cleanly to show login
        setDb((prev) =>
          prev ? { ...prev, auth: null, projects: [], sync: {}, activeProjectId: '' } : prev
        );
        return null;
      }
    });
    return () => configureAuthRefresh(null);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Refresh latest projects from the cloud whenever connectivity returns
  useEffect(() => {
    if (!isOnline || !db?.auth?.accessToken || !db?.cloudflare?.workerUrl) return;
    fetchCloudProjects(db.cloudflare.workerUrl, db.auth.accessToken)
      .then((cloudProjects) => {
        setDb((prev) => (prev ? applyPull(prev, cloudProjects) : prev));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);

  useEffect(() => {
    void loadDatabase().then(async (loaded) => {
      setDb(loaded);
      if (loaded.auth?.accessToken && loaded.cloudflare?.workerUrl) {
        try {
          const cloudProjects = await fetchCloudProjects(
            loaded.cloudflare.workerUrl,
            loaded.auth.accessToken
          );
          setDb((prev) => (prev ? applyPull(prev, cloudProjects) : prev));
        } catch {
          // Stay offline-first with local cache if unreachable
        }
      }
    });
  }, []);

  // Reflect edits made by local AI agents through the HTTP MCP server immediately in UI
  useEffect(() => {
    const api = window.studioAPI;
    if (!api?.onMcpDataUpdated) return;
    return api.onMcpDataUpdated((nextDb) => {
      if (nextDb && Array.isArray(nextDb.projects)) {
        setDb((prev) => (prev ? applyExternal(prev, nextDb) : nextDb));
        setSyncMessage(t('تم التحديث عبر MCP', 'Updated via MCP'));
        window.setTimeout(() => setSyncMessage(''), 2500);
      }
    });
  }, [t]);

  useEffect(() => {
    if (!db) return;
    document.documentElement.classList.toggle('dark', db.darkMode);
    const timer = window.setTimeout(() => {
      void saveDatabase(db).then(() => {
        setSavedIndicator(true);
        window.setTimeout(() => setSavedIndicator(false), 1200);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [db]);

  // Debounced auto-sync of unsaved projects; the server merges them with other people's edits
  useEffect(() => {
    if (!db?.auth || syncingRef.current) return;
    const auth = db.auth;
    const workerUrl = db.cloudflare.workerUrl;
    const project = db.projects.find((p) => db.sync?.[p.id]?.dirty);
    if (!project) return;
    const base = db.sync?.[project.id]?.base;

    const timer = window.setTimeout(async () => {
      syncingRef.current = true;
      setIsSyncing(true);
      try {
        const res = await syncProjectToCloud(workerUrl, auth.accessToken, project, base);
        syncingRef.current = false;
        setDb((prev) => (prev ? applyPushResult(prev, project, res.data, res.conflicts) : prev));
        setSyncMessage(
          res.rejected?.length
            ? t('بعض التعديلات لم تُحفظ: دورك لا يسمح بها', 'Some changes were not saved: your role does not allow them')
            : res.conflicts.length
            ? t('تم الحفظ مع تعارض — راجع الإشعارات', 'Saved with a conflict — see notifications')
            : t(`تم الحفظ السحابي (v${res.version})`, `Cloud saved (v${res.version})`)
        );
        window.setTimeout(() => setSyncMessage(''), 3000);
      } catch (err) {
        // Stays marked unsaved; the next edit or reconnect retries
        syncingRef.current = false;
        setSyncMessage(
          err instanceof Error ? err.message : t('تعذرت المزامنة السحابية', 'Cloud sync failed')
        );
      } finally {
        setIsSyncing(false);
      }
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [db]);

  // Realtime WebSocket listener: any edit on Desktop refreshes Web immediately (and vice versa)
  const currentAuthToken = db?.auth?.accessToken;
  const currentWorkerUrl = db?.cloudflare?.workerUrl;
  const currentActiveProjectId = db?.activeProjectId;

  useEffect(() => {
    if (!currentAuthToken || !currentWorkerUrl || !currentActiveProjectId) return;

    return connectProjectRealtime(
      currentWorkerUrl,
      currentAuthToken,
      currentActiveProjectId,
      async (event) => {
        try {
          const cloudProjects = await fetchCloudProjects(currentWorkerUrl, currentAuthToken);
          setDb((prev) => (prev ? applyPull(prev, cloudProjects) : prev));
          setSyncMessage(
            event.by
              ? t(`تحديث مباشر من ${event.by}`, `Live update from ${event.by}`)
              : t('تم تحديث المشروع لحظياً', 'Project updated in real time')
          );
          window.setTimeout(() => setSyncMessage(''), 2500);
        } catch {
          // Ignore transient pull errors
        }
      }
    );
  }, [currentAuthToken, currentWorkerUrl, currentActiveProjectId]);

  useEffect(() => {
    if (!folderLink || folderLink.opened || !db?.auth) return;
    if (!db.projects.some((p) => p.id === folderLink.projectId)) return;
    setDb((prev) => (prev ? { ...prev, activeProjectId: folderLink.projectId } : prev));
    setActiveTab('storyboard');
    setFolderLink({ ...folderLink, opened: true });
    const url = new URL(window.location.href);
    url.searchParams.delete('project');
    url.searchParams.delete('folder');
    window.history.replaceState({}, '', url.pathname + url.search);
  }, [db, folderLink]);

  if (!db) {
    return (
      <div className="h-full flex items-center justify-center bg-zinc-950 text-zinc-400 text-sm">
        {t('جاري تحميل استوديو المشاريع...', 'Loading Story Studio...')}
      </div>
    );
  }

  const activeProject =
    db.projects.find((p) => p.id === db.activeProjectId) ?? db.projects[0] ?? null;

  const readOnly =
    !!activeProject && activeTab !== 'team' && !canEdit(activeProject.myRole, activeTab as Section);

  const updateProjectWith = (
    projectId: string,
    fn: (p: FilmProject) => Partial<FilmProject>
  ) => {
    setDb((prev) => {
      const project = prev?.projects.find((p) => p.id === projectId);
      if (!prev || !project) return prev;
      // Drop changes the member's role does not allow (the server enforces this too)
      const patch = Object.fromEntries(
        Object.entries(fn(project)).filter(([key]) => canEditKey(project.myRole, key))
      ) as Partial<FilmProject>;
      if (!Object.keys(patch).length) return prev;
      return markDirty(
        {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
          ),
        },
        projectId
      );
    });
  };

  const updateProject = (patch: Partial<FilmProject>) => {
    if (activeProject) updateProjectWith(activeProject.id, () => patch);
  };

  const createProject = (title: string, projectType: ProjectType = 'film') => {
    const newProj: FilmProject = {
      id: uid('proj'),
      title,
      subtitle: projectType === 'series' ? 'مشروع مسلسل جديد' : 'مشروع فيلم جديد',
      projectType,
      archived: false,
      updatedAt: new Date().toISOString(),
      idea: {
        logline: '',
        hook: '',
        genre: 'دراما',
        tone: '',
        synopsis: '',
        aspectRatio: '16:9',
        targetDuration: projectType === 'series' ? '30 دقيقة / حلقة' : '10 دقائق',
        visualKeywords: [],
      },
      episodes:
        projectType === 'series'
          ? [{ id: uid('ep'), code: 'EP01', title: 'الحلقة الأولى', status: 'كتابة' }]
          : [],
      characters: [],
      scenes: [],
      shots: [],
      team: [],
      files: [],
    };
    setDb((prev) =>
      prev
        ? markDirty(
            {
              ...prev,
              projects: [newProj, ...prev.projects],
              activeProjectId: newProj.id,
            },
            newProj.id
          )
        : prev
    );
    setActiveTab('idea');
  };

  const toggleArchive = (id: string) => {
    updateProjectWith(id, (p) => ({ archived: !p.archived }));
  };

  const deleteProject = (id: string) => {
    setDb((prev) => {
      if (!prev || prev.projects.length <= 1) return prev;
      const remaining = prev.projects.filter((p) => p.id !== id);
      const nextActive =
        prev.activeProjectId === id ? remaining[0].id : prev.activeProjectId;
      return { ...prev, projects: remaining, activeProjectId: nextActive };
    });
  };

  const updateAuth = async (auth: AuthSession | null) => {
    if (!auth) {
      // Clear cached projects on logout so no data from the previous user remains visible
      setDb((prev) =>
        prev
          ? {
              ...prev,
              auth: null,
              sync: {},
              conflicts: [],
              projects: [],
              activeProjectId: '',
            }
          : prev
      );
      return;
    }

    setDb((prev) => (prev ? { ...prev, auth } : prev));
    setIsSyncing(true);
    setSyncMessage(t('جاري جلب مشاريعك من السحابة...', 'Loading your projects...'));
    try {
      const cloudProjects = await fetchCloudProjects(db.cloudflare.workerUrl, auth.accessToken);
      setDb((prev) => (prev ? applyPull({ ...prev, auth }, cloudProjects) : prev));
      setSyncMessage(
        cloudProjects.length > 0
          ? t(`تم تحميل ${cloudProjects.length} مشروع`, `Loaded ${cloudProjects.length} project(s)`)
          : t('حسابك جاهز — ابدأ بإنشاء أول مشروع', 'Account ready — create your first project')
      );
      window.setTimeout(() => setSyncMessage(''), 3500);
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : t('تعذر جلب المشاريع السحابية', 'Failed to load projects')
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncNow = async () => {
    if (!db.auth) {
      setShowAuthModal(true);
      return;
    }
    if (!activeProject) return;
    setIsSyncing(true);
    setSyncMessage('');
    try {
      const res = await syncProjectToCloud(
        db.cloudflare.workerUrl,
        db.auth.accessToken,
        activeProject,
        db.sync?.[activeProject.id]?.base
      );
      setDb((prev) => (prev ? applyPushResult(prev, activeProject, res.data, res.conflicts) : prev));
      setSyncMessage(t(`تمت المزامنة (v${res.version})`, `Synced (v${res.version})`));
      window.setTimeout(() => setSyncMessage(''), 3000);
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : t('فشلت المزامنة', 'Sync failed'));
    } finally {
      setIsSyncing(false);
    }
  };

  const clearInviteFromUrl = () => {
    setPendingInviteToken(null);
    if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
    }
  };

  const handleInviteAccepted = async (auth: AuthSession, projectId: string) => {
    clearInviteFromUrl();
    await updateAuth(auth);
    setDb((prev) => (prev ? { ...prev, activeProjectId: projectId } : prev));
  };

  if (!isOnline) {
    return (
      <div className="h-screen w-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
            <WifiOff className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold">{t('لا يوجد اتصال بالإنترنت', 'No Internet Connection')}</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {t(
                'يتطلب ستوري ستوديو اتصالاً نشطاً بالإنترنت لمزامنة المشاريع والفريق بشكل فوري ومنع أي تضارب في البيانات.',
                'Story Studio requires an active internet connection to keep your projects and team synced without conflicts.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsOnline(navigator.onLine)}
            className="w-full py-2.5 rounded-xl bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <RefreshCw className="w-4 h-4" />
            {t('إعادة المحاولة', 'Retry')}
          </button>
        </div>
      </div>
    );
  }

  // Strict auth gate on BOTH Web and Desktop:
  // Unauthenticated users never see any workspace, sidebar, or project data.
  if (!db.auth) {
    if (!window.studioAPI) {
      return (
        <>
          <WebLanding onOpenAuth={() => setShowAuthModal(true)} />
          {showAuthModal && (
            <AuthModal
              workerUrl={db.cloudflare.workerUrl}
              session={db.auth}
              onSessionChange={updateAuth}
              onClose={() => setShowAuthModal(false)}
            />
          )}
          {pendingInviteToken && (
            <InviteAcceptModal
              workerUrl={db.cloudflare.workerUrl}
              inviteToken={pendingInviteToken}
              onAccepted={handleInviteAccepted}
              onClose={clearInviteFromUrl}
            />
          )}
          <UpdateBanner />
        </>
      );
    }

    return (
      <div className="h-screen w-screen bg-zinc-950 flex items-center justify-center p-4">
        <AuthModal
          workerUrl={db.cloudflare.workerUrl}
          session={null}
          closable={false}
          onSessionChange={updateAuth}
          onClose={() => undefined}
        />
        {pendingInviteToken && (
          <InviteAcceptModal
            workerUrl={db.cloudflare.workerUrl}
            inviteToken={pendingInviteToken}
            onAccepted={handleInviteAccepted}
            onClose={clearInviteFromUrl}
          />
        )}
        <UpdateBanner />
      </div>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {sidebarOpen && (
        <Sidebar
          projects={db.projects}
          activeProjectId={activeProject?.id ?? ''}
          darkMode={db.darkMode}
          auth={db.auth}
          onSelectProject={(id) =>
            setDb((prev) => (prev ? { ...prev, activeProjectId: id } : prev))
          }
          onCreateProject={createProject}
          onToggleArchive={toggleArchive}
          onDeleteProject={deleteProject}
          onToggleTheme={() =>
            setDb((prev) => (prev ? { ...prev, darkMode: !prev.darkMode } : prev))
          }
          onOpenAuth={() => setShowAuthModal(true)}
          onOpenMcp={() => setShowMcpModal(true)}
        />
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        {!activeProject ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={
                sidebarOpen
                  ? t('إخفاء القائمة الجانبية', 'Hide sidebar')
                  : t('إظهار القائمة الجانبية', 'Show sidebar')
              }
              className={`absolute top-4 p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 transition ${
                isRTL ? 'right-4' : 'left-4'
              }`}
            >
              {sidebarOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
            </button>
            <div className="w-16 h-16 rounded-2xl bg-studio-yellow/15 border border-studio-yellow/40 flex items-center justify-center text-studio-yellow">
              <FolderPlus className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold">
              {db.auth
                ? t(`أهلاً ${db.auth.user.name}، حسابك جاهز!`, `Welcome ${db.auth.user.name}, your account is ready!`)
                : t('لا توجد مشاريع بعد', 'No projects yet')}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md leading-relaxed">
              {t(
                'لا توجد مشاريع محفوظة في حسابك السحابي حالياً. أنشئ أول مشروع فيلم لك للبدء في بناء الفكرة والشخصيات والكاركتر شيت والمشاهد والستوري بورد.',
                'No projects are saved in your cloud account yet. Create your first film project to start building your idea, character sheets, scenes, and storyboard.'
              )}
            </p>
            {showNewProjectInput ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = newProjectName.trim();
                  if (!cleaned) return;
                  createProject(cleaned);
                  setNewProjectName('');
                  setShowNewProjectInput(false);
                }}
                className="w-full max-w-sm space-y-3 pt-1"
              >
                <input
                  type="text"
                  autoFocus
                  required
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder={t('اكتب اسم المشروع أو الفيلم...', 'Enter project or film title...')}
                  className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-3 text-sm text-center focus:outline-none focus:border-studio-yellow"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm transition"
                  >
                    {t('إنشاء المشروع', 'Create Project')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewProjectInput(false);
                      setNewProjectName('');
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-900 transition"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewProjectInput(true)}
                className="px-6 py-3 rounded-xl bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center gap-2 transition"
              >
                <FolderPlus className="w-4 h-4" />
                {t('إنشاء أول مشروع فيلم', 'Create First Film Project')}
              </button>
            )}
          </div>
        ) : (
        <>
        {/* Top Workflow Bar */}
        <header className="shrink-0 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/95 px-6 pt-4 pb-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                title={
                  sidebarOpen
                    ? t('إخفاء القائمة الجانبية', 'Hide sidebar')
                    : t('إظهار القائمة الجانبية', 'Show sidebar')
                }
                className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:border-studio-yellow text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition shrink-0"
              >
                {sidebarOpen ? (
                  <PanelRightClose className="w-4 h-4" />
                ) : (
                  <PanelRightOpen className="w-4 h-4" />
                )}
              </button>
              <input
                value={activeProject.title}
                onChange={(e) => updateProject({ title: e.target.value })}
                size={Math.max(8, Math.min(28, (activeProject.title || '').length + 2))}
                className="text-xl font-bold bg-transparent border-b border-transparent focus:border-studio-yellow focus:outline-none truncate max-w-xs sm:max-w-sm"
              />
              <button
                type="button"
                title={t('تبديل بين فيلم ومسلسل', 'Switch between Film and Series')}
                onClick={() =>
                  updateProject({
                    projectType: activeProject.projectType === 'series' ? 'film' : 'series',
                    episodes:
                      activeProject.projectType === 'series'
                        ? activeProject.episodes
                        : activeProject.episodes?.length
                          ? activeProject.episodes
                          : [{ id: uid('ep'), code: 'EP01', title: 'الحلقة الأولى', status: 'كتابة' }],
                  })
                }
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition shrink-0 ${
                  activeProject.projectType === 'series'
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:border-studio-yellow'
                }`}
              >
                {activeProject.projectType === 'series' ? t('مسلسل', 'Series') : t('فيلم', 'Film')}
              </button>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hidden sm:inline shrink-0">
                {activeProject.idea.aspectRatio}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              {syncMessage && (
                <span className="text-amber-500 dark:text-studio-yellow font-semibold">
                  {syncMessage}
                </span>
              )}

              <LangToggle />
              {activeProject && (
                <ActivityBell
                  workerUrl={db.cloudflare.workerUrl}
                  token={db.auth?.accessToken}
                  userId={db.auth?.user.id}
                  projectId={activeProject.id}
                  refreshKey={db.sync?.[activeProject.id]?.base}
                  conflicts={db.conflicts ?? []}
                />
              )}

              <button
                type="button"
                disabled={isSyncing}
                onClick={handleSyncNow}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <CloudUpload className="w-3.5 h-3.5 text-orange-400" />
                {isSyncing
                  ? t('جاري الرفع...', 'Syncing...')
                  : t('مزامنة سحابية', 'Cloud Sync')}
              </button>

              <span
                className={`flex items-center gap-1 transition-opacity ${
                  savedIndicator ? 'text-emerald-400 opacity-100' : 'text-zinc-500 opacity-75'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {savedIndicator ? t('تم الحفظ', 'Saved') : t('حفظ تلقائي', 'Auto-save')}
              </span>
            </div>
          </div>

          {/* Stepper Tabs */}
          <nav className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setFolderLink(null);
                    setActiveTab(tab.id);
                  }}
                  className={`shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
                    isActive
                      ? 'bg-studio-yellow/15 border-studio-yellow text-amber-800 dark:text-studio-yellow'
                      : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] flex items-center justify-center font-bold ${
                      isActive
                        ? 'bg-studio-yellow text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {tab.step}
                  </span>
                  {tab.icon}
                  {t(
                    tab.label,
                    tab.id === 'idea'
                      ? 'Idea'
                      : tab.id === 'characters'
                        ? 'Characters'
                        : tab.id === 'scenes'
                          ? 'Scenes & Action'
                          : tab.id === 'storyboard'
                            ? 'Storyboard'
                            : tab.id === 'prompts'
                              ? 'Prompts'
                            : tab.id === 'team'
                              ? 'Team'
                              : 'Files'
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Scrollable Body */}
        <AssetContext.Provider
          value={{
            workerUrl: db.cloudflare.workerUrl,
            token: db.auth?.accessToken,
            projectId: activeProject.id,
          }}
        >
        <section
          className={`flex-1 overflow-y-auto studio-scrollbar p-6 ${readOnly ? 'read-only' : ''}`}
        >
          {readOnly && (
            <div className="max-w-6xl mx-auto mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-600 dark:text-amber-300">
              {t('عرض فقط — دورك لا يسمح بالتعديل في هذا القسم.', 'View only — your role cannot edit this section.')}
            </div>
          )}
          {activeTab === 'idea' && (
            <IdeaSection
              idea={activeProject.idea}
              onChange={(idea) => updateProject({ idea })}
              onNext={() => setActiveTab('characters')}
            />
          )}

          {activeTab === 'characters' && (
            <CharactersSection
              characters={activeProject.characters}
              scenes={activeProject.scenes}
              onChange={(characters) => updateProject({ characters })}
              onNext={() => setActiveTab('scenes')}
            />
          )}

          {activeTab === 'scenes' && (
            <ScenesSection
              projectType={activeProject.projectType}
              episodes={activeProject.episodes}
              onEpisodesChange={(episodes) => updateProject({ episodes })}
              scenes={activeProject.scenes}
              characters={activeProject.characters}
              onChange={(scenes) => updateProject({ scenes })}
              onNext={() => setActiveTab('storyboard')}
            />
          )}

          {activeTab === 'storyboard' && (
            <StoryboardSection
              key={activeProject.id}
              projectId={activeProject.id}
              initialFolderId={
                folderLink?.projectId === activeProject.id ? folderLink.folderId : undefined
              }
              projectTitle={activeProject.title}
              folders={activeProject.shotFolders}
              onFoldersChange={(shotFolders, shots) =>
                updateProject(shots ? { shotFolders, shots } : { shotFolders })
              }
              projectType={activeProject.projectType}
              episodes={activeProject.episodes}
              scenes={activeProject.scenes}
              shots={activeProject.shots}
              onChange={(shots) => updateProject({ shots })}
            />
          )}

          {activeTab === 'prompts' && (
            <PromptsSection
              key={activeProject.id}
              project={activeProject}
              auth={db.auth}
              workerUrl={db.cloudflare.workerUrl}
              onUpdate={updateProjectWith}
            />
          )}

          {activeTab === 'team' && (
            <TeamSection
              project={activeProject}
              team={activeProject.team}
              auth={db.auth}
              workerUrl={db.cloudflare.workerUrl}
              onChange={(team) => updateProject({ team })}
              onRequireAuth={() => setShowAuthModal(true)}
            />
          )}

          {activeTab === 'files' && (
            <FilesSection
              projectId={activeProject.id}
              auth={db.auth}
              workerUrl={db.cloudflare.workerUrl}
              files={activeProject.files}
              scenes={activeProject.scenes}
              onChange={(files) => updateProject({ files })}
            />
          )}
        </section>
        </AssetContext.Provider>
        </>
        )}
      </main>

      {showAuthModal && (
        <AuthModal
          workerUrl={db.cloudflare.workerUrl}
          session={db.auth}
          onSessionChange={updateAuth}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {pendingInviteToken && (
        <InviteAcceptModal
          workerUrl={db.cloudflare.workerUrl}
          inviteToken={pendingInviteToken}
          onAccepted={handleInviteAccepted}
          onClose={clearInviteFromUrl}
        />
      )}

      {showMcpModal && <McpModal onClose={() => setShowMcpModal(false)} />}

      <UpdateBanner />
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  Eye,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  Maximize2,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AssetCategory, AuthSession, FolderItem, ProjectFile, SceneItem, ShotFolder, StoryboardShot } from '../types';
import { formatBytes, uid } from '../lib/storage';
import { deleteProjectAsset, fetchProjectAssetBlob, uploadProjectAsset } from '../lib/api';
import { fileLocation, folderItem, folderPath, folderTree, placeItem, removeFileRefs, subtreeIds } from '../lib/folders';
import { useI18n } from '../lib/i18n';
import { resolveImage } from './AssetImage';
import { ProjectUpdater } from './FolderItemModal';

interface FilesSectionProps {
  projectId: string;
  auth?: AuthSession | null;
  workerUrl: string;
  files: ProjectFile[];
  scenes: SceneItem[];
  shotFolders?: ShotFolder[];
  rootItems?: FolderItem[];
  shots?: StoryboardShot[];
  onChange: (next: ProjectFile[]) => void;
  onUpdateProject?: ProjectUpdater;
}

const VIEW_MODE_KEY = 'story-studio-files-view';

const CATEGORIES: Array<'الكل' | AssetCategory> = [
  'الكل',
  'نصوص',
  'مراجع صور',
  'صوت وموسيقى',
  'فيديو',
  'مستندات وإنتاج',
];

export function inferCategory(ext: string): AssetCategory {
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'مراجع صور';
  if (['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac'].includes(ext)) return 'صوت وموسيقى';
  if (['mp4', 'mov', 'mkv', 'webm'].includes(ext)) return 'فيديو';
  if (['fountain', 'txt', 'md'].includes(ext)) return 'نصوص';
  return 'مستندات وإنتاج';
}

export function categoryIcon(category: AssetCategory, sizeClass = 'w-5 h-5') {
  if (category === 'مراجع صور') return <FileImage className={`${sizeClass} text-sky-400`} />;
  if (category === 'صوت وموسيقى') return <FileAudio className={`${sizeClass} text-emerald-400`} />;
  if (category === 'فيديو') return <FileVideo className={`${sizeClass} text-purple-400`} />;
  return <FileText className={`${sizeClass} text-amber-400`} />;
}

export const FilesSection: React.FC<FilesSectionProps> = ({
  projectId,
  auth,
  workerUrl,
  files,
  scenes,
  shotFolders = [],
  rootItems = [],
  shots = [],
  onChange,
  onUpdateProject,
}) => {
  const { t } = useI18n();
  const [selectedCat, setSelectedCat] = useState<'الكل' | AssetCategory>('الكل');
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [activeAudio, setActiveAudio] = useState<{ id: string; url: string } | null>(null);
  const [loadingAssetId, setLoadingAssetId] = useState<string | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{ file: ProjectFile; url: string } | null>(null);

  const previewUrlsRef = useRef<Record<string, string>>({});
  const fetchingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    previewUrlsRef.current = previewUrls;
  }, [previewUrls]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // Ignore storage error
    }
  }, [viewMode]);

  const locationOf = (fileId: string) => fileLocation(shotFolders, rootItems, shots, fileId);
  const tree = folderTree(shotFolders);
  const pathOf = (folderId: string) => folderPath(shotFolders, folderId).join(' / ');

  const visible = files.filter((f) => {
    if (selectedCat !== 'الكل' && f.category !== selectedCat) return false;
    if (selectedFolder === '__all__') return true;
    const loc = locationOf(f.id);
    if (selectedFolder === '__unfiled__') return !loc.target;
    if (selectedFolder === '__root__') return loc.target === '__root__';
    const ids = subtreeIds(shotFolders, selectedFolder);
    return Boolean(loc.folderId && ids.has(loc.folderId));
  });

  const moveFile = (file: ProjectFile, targetValue: string) => {
    if (!onUpdateProject) return;
    const target = targetValue === '' ? null : targetValue === '__root__' ? '' : targetValue;
    const kind = file.category === 'صوت وموسيقى' ? 'audio' : 'file';
    onUpdateProject(projectId, (p) =>
      placeItem(p.shotFolders ?? [], p.rootItems ?? [], p.shots, folderItem(kind, file.id), target)
    );
  };

  // Auto-load image and video thumbnails from R2 (cached for the whole session)
  useEffect(() => {
    if (!auth?.accessToken) return;
    const access = { workerUrl, token: auth.accessToken, projectId };
    for (const file of files) {
      if (
        (file.category !== 'مراجع صور' && file.category !== 'فيديو') ||
        !file.assetId ||
        fetchingIdsRef.current.has(file.id)
      ) {
        continue;
      }
      fetchingIdsRef.current.add(file.id);
      resolveImage(`asset:${file.assetId}`, access)
        .then((url) => setPreviewUrls((prev) => ({ ...prev, [file.id]: url })))
        .catch(() => fetchingIdsRef.current.delete(file.id));
    }
  }, [files, auth?.accessToken, workerUrl, projectId]);

  const ensureBlobUrl = async (file: ProjectFile): Promise<string | null> => {
    if (previewUrls[file.id]) return previewUrls[file.id];
    if (!file.assetId || !auth?.accessToken) {
      setUploadError(
        t(
          'هذا الملف غير مرفوع للسحابة بعد — أعد رفعه لمعاينته ومشاركته مع الفريق.',
          'This file is not uploaded to the cloud yet — re-upload it to preview and share.'
        )
      );
      return null;
    }
    setUploadError('');
    setLoadingAssetId(file.id);
    try {
      const blob = await fetchProjectAssetBlob(workerUrl, auth.accessToken, projectId, file.assetId);
      const url = URL.createObjectURL(blob);
      setPreviewUrls((prev) => ({ ...prev, [file.id]: url }));
      return url;
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t('تعذر تحميل الملف', 'Failed to load file'));
      return null;
    } finally {
      setLoadingAssetId(null);
    }
  };

  const handleFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setUploadError('');
    setUploading(true);

    const added: ProjectFile[] = [];
    const newPreviews: Record<string, string> = {};
    try {
      for (const f of Array.from(list)) {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? 'bin';
        const category = inferCategory(ext);
        const fileId = uid('file');

        if (category === 'مراجع صور' || category === 'فيديو') {
          newPreviews[fileId] = URL.createObjectURL(f);
        }

        if (auth?.accessToken) {
          try {
            const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, projectId, f, {
              category,
            });
            added.push({
              id: fileId,
              assetId: uploaded.id,
              name: uploaded.filename,
              category,
              mimeType: f.type || undefined,
              sizeBytes: uploaded.sizeBytes,
              ext,
              syncState: 'متزامن مع R2',
              addedAt: new Date().toISOString().slice(0, 10),
            });
            continue;
          } catch (err) {
            setUploadError(
              err instanceof Error ? err.message : t('تعذر رفع الملف إلى السحابة', 'Upload failed')
            );
          }
        }

        added.push({
          id: fileId,
          name: f.name,
          category,
          mimeType: f.type || undefined,
          sizeBytes: f.size,
          ext,
          syncState: 'جاهز للمزامنة',
          addedAt: new Date().toISOString().slice(0, 10),
        });
      }

      if (Object.keys(newPreviews).length > 0) {
        setPreviewUrls((prev) => ({ ...prev, ...newPreviews }));
      }
      if (added.length > 0) {
        const fresh: ProjectFile[] = [];
        const replaced = new Map<string, ProjectFile>();
        for (const file of added) {
          const local = files.find((f) => !f.assetId && f.name === file.name && !replaced.has(f.id));
          if (local && file.assetId) {
            replaced.set(local.id, { ...file, id: local.id, sceneId: local.sceneId, addedAt: local.addedAt });
            if (newPreviews[file.id]) setPreviewUrls((prev) => ({ ...prev, [local.id]: newPreviews[file.id] }));
          } else {
            fresh.push(file);
          }
        }
        onChange([...fresh, ...files.map((f) => replaced.get(f.id) ?? f)]);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleOpenPreview = async (file: ProjectFile) => {
    const url = await ensureBlobUrl(file);
    if (!url) return;
    if (file.category === 'صوت وموسيقى') {
      setActiveAudio({ id: file.id, url });
    } else {
      setLightbox({ file, url });
    }
  };

  const handleDownload = async (file: ProjectFile) => {
    const url = await ensureBlobUrl(file);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
  };

  const updateSceneLink = (id: string, sceneId: string) => {
    onChange(files.map((f) => (f.id === id ? { ...f, sceneId: sceneId || undefined } : f)));
  };

  const removeFile = (file: ProjectFile) => {
    if (activeAudio?.id === file.id) {
      setActiveAudio(null);
    }
    if (lightbox?.file.id === file.id) {
      setLightbox(null);
    }
    if (previewUrls[file.id]) {
      setPreviewUrls((prev) => {
        const copy = { ...prev };
        delete copy[file.id];
        return copy;
      });
    }
    if (file.assetId && auth?.accessToken) {
      void deleteProjectAsset(workerUrl, auth.accessToken, projectId, file.assetId);
    }
    if (onUpdateProject) {
      onUpdateProject(projectId, (p) => removeFileRefs(p, file.id));
    } else {
      onChange(files.filter((f) => f.id !== file.id));
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {files.some((f) => !f.assetId) && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-600 dark:text-amber-300">
          {t(
            'ملفات غير مرفوعة للسحابة (بدون معاينة). اضغط رفع واخترها مرة تانية وهتتحدث في مكانها:',
            'Files not uploaded to the cloud (no preview). Upload them again and they will be updated in place:'
          )}
          {files
            .filter((f) => !f.assetId)
            .map((f) => (
              <div key={f.id} dir="ltr" className="text-xs font-mono truncate">
                {f.localPath ?? f.name}
              </div>
            ))}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <FolderOpen className="w-6 h-6 text-studio-yellow" />
            {t('مكتبة الملفات والمرفقات', 'Files & Assets')}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {t(
              'اجمع النصوص والمراجع البصرية والصوتية والفيديو مع معاينة مباشرة وربط كل ملف بالمشهد المناسب.',
              'Upload scripts, images, audio, and videos with inline previews and scene linking.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5" />
            {t('التخزين السحابي متصل', 'Cloud Storage Ready')}
          </span>

          <label data-edit className="cursor-pointer px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5 transition">
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            {uploading ? t('جاري الرفع...', 'Uploading...') : t('إضافة ورفع ملفات', 'Upload Files')}
            <input
              type="file"
              multiple
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {uploadError}
        </div>
      )}

      {/* Filter & View Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCat(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                selectedCat === cat
                  ? 'bg-studio-yellow text-zinc-950 border-studio-yellow'
                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-500'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {shotFolders.length > 0 && (
            <select
              data-view
              value={selectedFolder}
              onChange={(e) => setSelectedFolder(e.target.value)}
              title={t('تصفية حسب المجلد', 'Filter by folder')}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
            >
              <option value="__all__">{t('كل المجلدات', 'All folders')}</option>
              <option value="__root__">{t('الجذر', 'Project root')}</option>
              <option value="__unfiled__">{t('غير مرتبة', 'Unfiled')}</option>
              {tree.map(({ folder }) => (
                <option key={folder.id} value={folder.id}>
                  📁 {pathOf(folder.id)}
                </option>
              ))}
            </select>
          )}
          <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition ${
              viewMode === 'grid'
                ? 'bg-studio-yellow text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {t('شبكة', 'Grid')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition ${
              viewMode === 'list'
                ? 'bg-studio-yellow text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            {t('قائمة', 'List')}
          </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {visible.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-12 text-center text-sm text-zinc-500">
          {t('لا توجد ملفات في هذا التصنيف حالياً.', 'No files in this category yet.')}
        </div>
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((file) => {
            const isImage = file.category === 'مراجع صور';
            const isVideo = file.category === 'فيديو';
            const isAudio = file.category === 'صوت وموسيقى';
            const isSynced = file.syncState === 'متزامن مع R2' && Boolean(file.assetId);
            const isBusy = loadingAssetId === file.id;
            const thumbUrl = previewUrls[file.id];

            return (
              <div
                key={file.id}
                className="group rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface overflow-hidden flex flex-col transition hover:border-zinc-400 dark:hover:border-zinc-600"
              >
                {/* Large Preview Area */}
                <div
                  onClick={() => (isSynced || thumbUrl ? void handleOpenPreview(file) : undefined)}
                  className={`relative aspect-video bg-zinc-100 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-center overflow-hidden ${
                    isSynced || thumbUrl ? 'cursor-pointer' : ''
                  }`}
                >
                  {isImage && thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={file.name}
                      className="w-full h-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : isVideo && thumbUrl ? (
                    <video
                      src={thumbUrl}
                      muted
                      preload="metadata"
                      onLoadedMetadata={(e) => (e.currentTarget.currentTime = 0.5)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 text-zinc-500">
                      {categoryIcon(file.category, 'w-10 h-10')}
                      <span className="text-[11px] font-mono uppercase text-zinc-400">
                        .{file.ext}
                      </span>
                    </div>
                  )}

                  {/* Sync Badge */}
                  <span
                    className={`absolute top-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur ${
                      isSynced
                        ? 'bg-emerald-500/80 text-zinc-950'
                        : 'bg-black/75 text-orange-300'
                    }`}
                  >
                    {isSynced ? t('متزامن', 'Synced') : t('غير مرفوع', 'Metadata only')}
                  </span>

                  {/* Hover Action Overlay */}
                  {(isSynced || thumbUrl) && (
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                      <span className="p-2.5 rounded-full bg-studio-yellow text-zinc-950 shadow-lg">
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isVideo || isAudio ? (
                          <Play className="w-4 h-4" />
                        ) : (
                          <Maximize2 className="w-4 h-4" />
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Details */}
                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                  <div className="min-w-0">
                    <div dir="ltr" className="font-semibold text-sm truncate text-right" title={file.name}>
                      {file.name}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
                      <span>{file.category}</span>
                      <span>·</span>
                      <span dir="ltr" className="font-mono">
                        {formatBytes(file.sizeBytes)}
                      </span>
                      <span>·</span>
                      <span dir="ltr" className="font-mono">
                        {file.addedAt}
                      </span>
                    </div>
                    {(() => {
                      const loc = locationOf(file.id);
                      if (!loc.label) return null;
                      return (
                        <div className="text-[11px] text-amber-600 dark:text-studio-yellow/90 truncate mt-1" title={loc.label}>
                          {loc.shotId ? '🎬 ' : '📁 '}
                          {loc.label}
                        </div>
                      );
                    })()}
                  </div>

                  {activeAudio?.id === file.id && (
                    <audio controls autoPlay src={activeAudio.url} className="w-full h-8" />
                  )}

                  {onUpdateProject && (shotFolders.length > 0 || shots.length > 0) && (
                    <select
                      data-edit
                      value={locationOf(file.id).target}
                      onChange={(e) => moveFile(file, e.target.value)}
                      title={t('موقع الملف في المجلدات', 'File location in folders')}
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1 text-[11px]"
                    >
                      <option value="">{t('غير مرتب في المجلدات', 'Unfiled in folders')}</option>
                      <option value="__root__">{t('الجذر', 'Project root')}</option>
                      {tree.map(({ folder }) => (
                        <option key={folder.id} value={folder.id}>
                          📁 {pathOf(folder.id)}
                        </option>
                      ))}
                      {shots.length > 0 && (
                        <optgroup label={t('اللقطات', 'Shots')}>
                          {shots.map((sh, i) => (
                            <option key={sh.id} value={sh.id}>
                              🎬 #{i + 1} {sh.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  )}

                  <div className="mt-auto pt-1 flex items-center gap-1.5">
                    <select
                      value={file.sceneId ?? ''}
                      onChange={(e) => updateSceneLink(file.id, e.target.value)}
                      className="flex-1 min-w-0 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 text-[11px]"
                    >
                      <option value="">{t('غير مرتبط بمشهد', 'Unlinked')}</option>
                      {scenes.map((s, i) => (
                        <option key={s.id} value={s.id}>
                          {t(`مشهد ${i + 1}: ${s.title}`, `Scene ${i + 1}: ${s.title}`)}
                        </option>
                      ))}
                    </select>

                    {isSynced && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDownload(file)}
                        title={t('تحميل', 'Download')}
                        className="p-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-zinc-400 hover:text-white disabled:opacity-50 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button data-edit
                      type="button"
                      onClick={() => removeFile(file)}
                      title={t('حذف الملف', 'Delete file')}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface divide-y divide-zinc-200 dark:divide-zinc-800">
          {visible.map((file) => {
            const isImage = file.category === 'مراجع صور';
            const isVideo = file.category === 'فيديو';
            const isAudio = file.category === 'صوت وموسيقى';
            const isSynced = file.syncState === 'متزامن مع R2' && Boolean(file.assetId);
            const isBusy = loadingAssetId === file.id;
            const thumbUrl = previewUrls[file.id];

            return (
              <div key={file.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Thumbnail */}
                    <button
                      type="button"
                      onClick={() => (isSynced || thumbUrl ? void handleOpenPreview(file) : undefined)}
                      className={`w-20 h-14 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0 overflow-hidden ${
                        isSynced || thumbUrl ? 'cursor-pointer hover:border-studio-yellow' : 'cursor-default'
                      }`}
                    >
                      {isImage && thumbUrl ? (
                        <img src={thumbUrl} alt={file.name} className="w-full h-full object-cover" />
                      ) : isVideo && thumbUrl ? (
                        <video src={thumbUrl} muted preload="metadata"
                      onLoadedMetadata={(e) => (e.currentTarget.currentTime = 0.5)} className="w-full h-full object-cover" />
                      ) : (
                        categoryIcon(file.category, 'w-6 h-6')
                      )}
                    </button>

                    <div className="min-w-0">
                      <div dir="ltr" className="font-semibold text-sm truncate text-right" title={file.name}>
                        {file.name}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{file.category}</span>
                        <span>·</span>
                        <span dir="ltr" className="font-mono">
                          {formatBytes(file.sizeBytes)}
                        </span>
                        <span>·</span>
                        <span dir="ltr" className="font-mono">
                          {file.addedAt}
                        </span>
                        {(() => {
                          const loc = locationOf(file.id);
                          if (!loc.label) return null;
                          return (
                            <>
                              <span>·</span>
                              <span className="text-amber-600 dark:text-studio-yellow/90 truncate max-w-[240px]" title={loc.label}>
                                {loc.shotId ? '🎬 ' : '📁 '}
                                {loc.label}
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(isSynced || thumbUrl) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleOpenPreview(file)}
                        title={isAudio ? t('تشغيل الصوت', 'Play audio') : t('معاينة', 'Preview')}
                        className="p-2 rounded-lg border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isAudio || isVideo ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    {isSynced && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDownload(file)}
                        title={t('تحميل', 'Download')}
                        className="p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-zinc-400 hover:text-white disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {onUpdateProject && (shotFolders.length > 0 || shots.length > 0) && (
                      <select
                        data-edit
                        value={locationOf(file.id).target}
                        onChange={(e) => moveFile(file, e.target.value)}
                        title={t('موقع الملف في المجلدات', 'File location in folders')}
                        className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs max-w-[220px]"
                      >
                        <option value="">{t('غير مرتب في المجلدات', 'Unfiled')}</option>
                        <option value="__root__">{t('الجذر', 'Root')}</option>
                        {tree.map(({ folder }) => (
                          <option key={folder.id} value={folder.id}>
                            📁 {pathOf(folder.id)}
                          </option>
                        ))}
                        {shots.length > 0 && (
                          <optgroup label={t('اللقطات', 'Shots')}>
                            {shots.map((sh, i) => (
                              <option key={sh.id} value={sh.id}>
                                🎬 #{i + 1} {sh.title}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    )}

                    <select
                      value={file.sceneId ?? ''}
                      onChange={(e) => updateSceneLink(file.id, e.target.value)}
                      className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
                    >
                      <option value="">{t('غير مرتبط بمشهد', 'Unlinked')}</option>
                      {scenes.map((s, i) => (
                        <option key={s.id} value={s.id}>
                          {t(`مشهد ${i + 1}: ${s.title}`, `Scene ${i + 1}: ${s.title}`)}
                        </option>
                      ))}
                    </select>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                        isSynced
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-orange-500/20 text-orange-300'
                      }`}
                    >
                      {isSynced ? t('متزامن', 'Synced') : t('غير مرفوع', 'Metadata only')}
                    </span>

                    <button data-edit
                      onClick={() => removeFile(file)}
                      title={t('حذف الملف', 'Delete file')}
                      className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {activeAudio?.id === file.id && (
                  <audio controls autoPlay src={activeAudio.url} className="w-full h-9" />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Fullscreen Lightbox Preview Modal (Images, Video, Documents) */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-[92vw] max-h-[92vh] w-full max-w-5xl bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div dir="ltr" className="font-bold text-sm text-white truncate text-right">
                  {lightbox.file.name}
                </div>
                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <span>{lightbox.file.category}</span>
                  <span>·</span>
                  <span dir="ltr" className="font-mono">
                    {formatBytes(lightbox.file.sizeBytes)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownload(lightbox.file)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-studio-yellow text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('تحميل', 'Download')}
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black p-4 flex items-center justify-center overflow-auto min-h-[320px]">
              {lightbox.file.category === 'مراجع صور' ? (
                <img
                  src={lightbox.url}
                  alt={lightbox.file.name}
                  className="max-w-full max-h-[78vh] object-contain rounded"
                />
              ) : lightbox.file.category === 'فيديو' ? (
                <video
                  src={lightbox.url}
                  controls
                  autoPlay
                  className="max-w-full max-h-[78vh] rounded"
                />
              ) : lightbox.file.ext === 'pdf' ? (
                <iframe
                  src={lightbox.url}
                  title={lightbox.file.name}
                  className="w-full h-[78vh] rounded bg-white"
                />
              ) : (
                <div className="text-center space-y-3 py-10">
                  {categoryIcon(lightbox.file.category, 'w-14 h-14 mx-auto')}
                  <p className="text-sm text-zinc-300">{lightbox.file.name}</p>
                  <button
                    type="button"
                    onClick={() => void handleDownload(lightbox.file)}
                    className="px-5 py-2 rounded-lg bg-studio-yellow text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    {t('تحميل الملف للفتح', 'Download to Open')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

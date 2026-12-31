import React, { useState } from 'react';
import {
  Cloud,
  Download,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Loader2,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { AssetCategory, AuthSession, ProjectFile, SceneItem } from '../types';
import { formatBytes, uid } from '../lib/storage';
import { deleteProjectAsset, fetchProjectAssetBlob, uploadProjectAsset } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface FilesSectionProps {
  projectId: string;
  auth?: AuthSession | null;
  workerUrl: string;
  files: ProjectFile[];
  scenes: SceneItem[];
  onChange: (next: ProjectFile[]) => void;
}

const CATEGORIES: Array<'الكل' | AssetCategory> = [
  'الكل',
  'نصوص',
  'مراجع صور',
  'صوت وموسيقى',
  'فيديو',
  'مستندات وإنتاج',
];

function inferCategory(ext: string): AssetCategory {
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'مراجع صور';
  if (['mp3', 'wav', 'm4a', 'ogg'].includes(ext)) return 'صوت وموسيقى';
  if (['mp4', 'mov', 'mkv', 'webm'].includes(ext)) return 'فيديو';
  if (['fountain', 'txt', 'md'].includes(ext)) return 'نصوص';
  return 'مستندات وإنتاج';
}

function categoryIcon(category: AssetCategory) {
  if (category === 'مراجع صور') return <FileImage className="w-5 h-5 text-sky-400" />;
  if (category === 'صوت وموسيقى') return <FileAudio className="w-5 h-5 text-emerald-400" />;
  if (category === 'فيديو') return <FileVideo className="w-5 h-5 text-purple-400" />;
  return <FileText className="w-5 h-5 text-amber-400" />;
}

export const FilesSection: React.FC<FilesSectionProps> = ({
  projectId,
  auth,
  workerUrl,
  files,
  scenes,
  onChange,
}) => {
  const { t } = useI18n();
  const [selectedCat, setSelectedCat] = useState<'الكل' | AssetCategory>('الكل');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [activeAudio, setActiveAudio] = useState<{ id: string; url: string } | null>(null);
  const [loadingAssetId, setLoadingAssetId] = useState<string | null>(null);

  const visible =
    selectedCat === 'الكل' ? files : files.filter((f) => f.category === selectedCat);

  const handleFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setUploadError('');
    setUploading(true);

    const added: ProjectFile[] = [];
    try {
      for (const f of Array.from(list)) {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? 'bin';
        const category = inferCategory(ext);

        if (auth?.accessToken) {
          try {
            const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, projectId, f, {
              category,
            });
            added.push({
              id: uid('file'),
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
          id: uid('file'),
          name: f.name,
          category,
          mimeType: f.type || undefined,
          sizeBytes: f.size,
          ext,
          syncState: 'جاهز للمزامنة',
          addedAt: new Date().toISOString().slice(0, 10),
        });
      }

      if (added.length > 0) {
        onChange([...added, ...files]);
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePlayAudio = async (file: ProjectFile) => {
    if (!file.assetId || !auth?.accessToken) {
      setUploadError(
        t(
          'هذا الملف غير مرفوع للسحابة بعد — أعد رفعه ليتم تشغيله ومشاركته مع الفريق.',
          'This file is not uploaded to the cloud yet — re-upload it to play and share.'
        )
      );
      return;
    }
    setUploadError('');
    setLoadingAssetId(file.id);
    try {
      const blob = await fetchProjectAssetBlob(workerUrl, auth.accessToken, projectId, file.assetId);
      const url = URL.createObjectURL(blob);
      setActiveAudio({ id: file.id, url });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t('تعذر تشغيل الملف', 'Playback failed'));
    } finally {
      setLoadingAssetId(null);
    }
  };

  const handleDownload = async (file: ProjectFile) => {
    if (!file.assetId || !auth?.accessToken) {
      setUploadError(
        t('هذا الملف غير مرفوع للسحابة بعد.', 'This file is not uploaded to the cloud yet.')
      );
      return;
    }
    setUploadError('');
    setLoadingAssetId(file.id);
    try {
      const blob = await fetchProjectAssetBlob(workerUrl, auth.accessToken, projectId, file.assetId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t('تعذر تحميل الملف', 'Download failed'));
    } finally {
      setLoadingAssetId(null);
    }
  };

  const updateSceneLink = (id: string, sceneId: string) => {
    onChange(files.map((f) => (f.id === id ? { ...f, sceneId: sceneId || undefined } : f)));
  };

  const removeFile = (file: ProjectFile) => {
    if (activeAudio?.id === file.id) {
      URL.revokeObjectURL(activeAudio.url);
      setActiveAudio(null);
    }
    if (file.assetId && auth?.accessToken) {
      void deleteProjectAsset(workerUrl, auth.accessToken, projectId, file.assetId);
    }
    onChange(files.filter((f) => f.id !== file.id));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <FolderOpen className="w-6 h-6 text-studio-yellow" />
            {t('مكتبة الملفات والمرفقات', 'Files & Assets')}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {t(
              'اجمع النصوص والمراجع البصرية والصوتية واربط كل ملف بالمشهد المناسب.',
              'Upload scripts, visual references, and audio files and link each asset to its scene.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5" />
            {t('التخزين السحابي متصل', 'Cloud Storage Ready')}
          </span>

          <label className="cursor-pointer px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5 transition">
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

      {/* Category filters */}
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

      {/* File table */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface divide-y divide-zinc-200 dark:divide-zinc-800">
        {visible.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            {t('لا توجد ملفات في هذا التصنيف حالياً.', 'No files in this category yet.')}
          </div>
        ) : (
          visible.map((file) => {
            const isAudio = file.category === 'صوت وموسيقى';
            const isSynced = file.syncState === 'متزامن مع R2' && Boolean(file.assetId);
            const isBusy = loadingAssetId === file.id;

            return (
              <div key={file.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center shrink-0">
                      {categoryIcon(file.category)}
                    </div>
                    <div className="min-w-0">
                      <div dir="ltr" className="font-semibold text-sm truncate text-right">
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
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isAudio && isSynced && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePlayAudio(file)}
                        title={t('تشغيل الصوت', 'Play audio')}
                        className="p-2 rounded-lg border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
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

                    <button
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
          })
        )}
      </div>
    </div>
  );
};

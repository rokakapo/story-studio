import React, { useState } from 'react';
import {
  Cloud,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  FolderOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import { AssetCategory, ProjectFile, SceneItem } from '../types';
import { formatBytes, uid } from '../lib/storage';

interface FilesSectionProps {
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
  files,
  scenes,
  onChange,
}) => {
  const [selectedCat, setSelectedCat] = useState<'الكل' | AssetCategory>('الكل');

  const visible =
    selectedCat === 'الكل' ? files : files.filter((f) => f.category === selectedCat);

  const handleNativePick = async () => {
    if (window.studioAPI) {
      const picked = await window.studioAPI.pickFiles();
      if (picked.length === 0) return;
      const newItems: ProjectFile[] = picked.map((p) => ({
        id: uid('file'),
        name: p.name,
        category: inferCategory(p.ext),
        sizeBytes: p.size,
        ext: p.ext,
        localPath: p.localPath,
        syncState: 'جاهز للمزامنة',
        addedAt: new Date().toISOString().slice(0, 10),
      }));
      onChange([...newItems, ...files]);
    }
  };

  const handleBrowserPick = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const newItems: ProjectFile[] = Array.from(list).map((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? 'bin';
      return {
        id: uid('file'),
        name: f.name,
        category: inferCategory(ext),
        sizeBytes: f.size,
        ext,
        syncState: 'محلي فقط',
        addedAt: new Date().toISOString().slice(0, 10),
      };
    });
    onChange([...newItems, ...files]);
  };

  const updateSceneLink = (id: string, sceneId: string) => {
    onChange(files.map((f) => (f.id === id ? { ...f, sceneId: sceneId || undefined } : f)));
  };

  const removeFile = (id: string) => {
    onChange(files.filter((f) => f.id !== id));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <FolderOpen className="w-6 h-6 text-studio-yellow" />
            مكتبة الملفات والمرفقات
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            اجمع النصوص والمراجع البصرية والصوتية واربط كل ملف بالمشهد المناسب.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5" />
            التخزين السحابي متصل
          </span>

          {window.studioAPI ? (
            <button
              onClick={handleNativePick}
              className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" />
              إضافة ملفات من الجهاز
            </button>
          ) : (
            <label className="cursor-pointer px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5">
              <Upload className="w-4 h-4" />
              إضافة ملفات
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleBrowserPick(e.target.files)}
              />
            </label>
          )}
        </div>
      </div>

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
            لا توجد ملفات في هذا التصنيف حالياً.
          </div>
        ) : (
          visible.map((file) => (
            <div key={file.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center shrink-0">
                  {categoryIcon(file.category)}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{file.name}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {file.category} · {formatBytes(file.sizeBytes)} · {file.addedAt}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={file.sceneId ?? ''}
                  onChange={(e) => updateSceneLink(file.id, e.target.value)}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="">غير مرتبط بمشهد</option>
                  {scenes.map((s, i) => (
                    <option key={s.id} value={s.id}>
                      مشهد {i + 1}: {s.title}
                    </option>
                  ))}
                </select>

                <span
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                    file.syncState === 'متزامن مع R2'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : file.syncState === 'جاهز للمزامنة'
                        ? 'bg-orange-500/20 text-orange-300'
                        : 'bg-zinc-700/60 text-zinc-300'
                  }`}
                >
                  {file.syncState === 'متزامن مع R2' ? 'متزامن' : file.syncState}
                </span>

                <button
                  onClick={() => removeFile(file.id)}
                  className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

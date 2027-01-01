import { AssetImg } from './AssetImage';
import React, { useEffect, useState } from 'react';
import {
  Camera,
  LayoutGrid,
  List,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CameraMovement, EpisodeItem, ProjectType, SceneItem, ShotFolder, ShotType, StoryboardShot } from '../types';
import { ShotFolders } from './ShotFolders';
import { folderTree, subtreeIds } from '../lib/folders';
import { uid } from '../lib/storage';

interface StoryboardSectionProps {
  projectId: string;
  initialFolderId?: string;
  projectTitle: string;
  folders?: ShotFolder[];
  onFoldersChange: (folders: ShotFolder[], shots?: StoryboardShot[]) => void;
  projectType?: ProjectType;
  episodes?: EpisodeItem[];
  scenes: SceneItem[];
  shots: StoryboardShot[];
  onChange: (next: StoryboardShot[]) => void;
}

const SHOT_TYPES: ShotType[] = [
  'لقطة عامة (Wide)',
  'لقطة متوسطة (Medium)',
  'لقطة قريبة (Close-Up)',
  'لقطة مقربة جداً (ECU)',
  'فوق الكتف (OTS)',
  'زاوية منخفضة (Low Angle)',
  'زاوية مرتفعة (High Angle)',
];

const MOVEMENTS: CameraMovement[] = [
  'ثابتة (Static)',
  'حركة أفقية (Pan)',
  'حركة رأسية (Tilt)',
  'تقدم/تراجع (Dolly)',
  'تتبع (Tracking)',
  'كاميرا محمولة (Handheld)',
  'كرين/درون (Crane/Drone)',
];

export const StoryboardSection: React.FC<StoryboardSectionProps> = ({
  projectId,
  initialFolderId,
  projectTitle,
  folders = [],
  onFoldersChange,
  projectType = 'film',
  episodes = [],
  scenes,
  shots,
  onChange,
}) => {
  const isSeries = projectType === 'series';
  const [filterEpId, setFilterEpId] = useState<string>('all');
  const [filterSceneId, setFilterSceneId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [isAnimaticOpen, setIsAnimaticOpen] = useState(false);
  const [animaticIndex, setAnimaticIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [folderId, setFolderId] = useState<string>(initialFolderId ?? 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  // A teammate may delete the open folder; fall back to the project root
  const activeFolderId = folders.some((f) => f.id === folderId) ? folderId : 'all';

  const episodeScenes =
    isSeries && filterEpId !== 'all'
      ? scenes.filter((s) => s.episodeId === filterEpId)
      : scenes;
  const allowedSceneIds = new Set(episodeScenes.map((s) => s.id));

  const folderIds = activeFolderId === 'all' ? null : subtreeIds(folders, activeFolderId);
  const visibleShots = shots.filter((s) => {
    if (folderIds && !(s.folderId && folderIds.has(s.folderId))) return false;
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (isSeries && filterEpId !== 'all' && !allowedSceneIds.has(s.sceneId)) return false;
    if (filterSceneId !== 'all' && s.sceneId !== filterSceneId) return false;
    return true;
  });

  const totalSeconds = visibleShots.reduce((acc, s) => acc + (s.durationSec || 0), 0);

  useEffect(() => {
    if (!isAnimaticOpen || !isPlaying || visibleShots.length === 0) return;
    const current = visibleShots[animaticIndex] ?? visibleShots[0];
    const timer = window.setTimeout(() => {
      setAnimaticIndex((prev) => (prev + 1) % visibleShots.length);
    }, Math.max(1, current.durationSec || 3) * 1000);
    return () => window.clearTimeout(timer);
  }, [isAnimaticOpen, isPlaying, animaticIndex, visibleShots]);

  const addShot = () => {
    const defaultSceneId =
      filterSceneId !== 'all' ? filterSceneId : scenes[0]?.id ?? '';
    const item: StoryboardShot = {
      id: uid('shot'),
      sceneId: defaultSceneId,
      ...(activeFolderId !== 'all' ? { folderId: activeFolderId } : {}),
      title: `لقطة ${shots.length + 1}`,
      shotType: 'لقطة متوسطة (Medium)',
      cameraMovement: 'ثابتة (Static)',
      lens: '35mm',
      durationSec: 4,
      description: '',
      audioNote: '',
      status: 'مسودة',
    };
    onChange([...shots, item]);
  };

  const updateShot = (id: string, patch: Partial<StoryboardShot>) => {
    onChange(shots.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const deleteShot = (id: string) => {
    onChange(shots.filter((s) => s.id !== id));
  };

  const handleImagePick = (id: string, file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateShot(id, { imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const sceneLabel = (sceneId: string) => {
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return 'بدون مشهد';
    return `مشهد ${idx + 1}: ${scenes[idx].title}`;
  };

  const statusColor = (status: StoryboardShot['status']) => {
    if (status === 'معتمد') return 'bg-emerald-500/20 text-emerald-400';
    if (status === 'قيد المراجعة') return 'bg-amber-500/20 text-amber-300';
    return 'bg-zinc-700/60 text-zinc-300';
  };

  const activeAnimaticShot = visibleShots[animaticIndex];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Camera className="w-6 h-6 text-studio-yellow" />
            الستوري بورد وقائمة اللقطات (Storyboard & Shot List)
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {visibleShots.length} لقطات · المدة الإجمالية التقديرية: {totalSeconds} ثانية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSeries && episodes.length > 0 && (
            <select data-view
              value={filterEpId}
              onChange={(e) => {
                setFilterEpId(e.target.value);
                setFilterSceneId('all');
                setAnimaticIndex(0);
              }}
              className="rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 px-3 py-2 text-sm font-semibold"
            >
              <option value="all">كل الحلقات</option>
              {episodes.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.code} — {ep.title}
                </option>
              ))}
            </select>
          )}

          <select data-view
            value={filterSceneId}
            onChange={(e) => {
              setFilterSceneId(e.target.value);
              setAnimaticIndex(0);
            }}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm"
          >
            <option value="all">كل المشاهد ({episodeScenes.length})</option>
            {episodeScenes.map((scene, i) => (
              <option key={scene.id} value={scene.id}>
                مشهد {i + 1}: {scene.title}
              </option>
            ))}
          </select>

          <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden">
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-2 text-sm flex items-center gap-1 ${
                viewMode === 'grid'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'bg-white dark:bg-zinc-900 text-zinc-500'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              بطاقات
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-2 text-sm flex items-center gap-1 ${
                viewMode === 'table'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'bg-white dark:bg-zinc-900 text-zinc-500'
              }`}
            >
              <List className="w-4 h-4" />
              Shot List
            </button>
          </div>

          <button
            disabled={visibleShots.length === 0}
            onClick={() => {
              setAnimaticIndex(0);
              setIsPlaying(true);
              setIsAnimaticOpen(true);
            }}
            className="px-3.5 py-2 rounded-lg border border-studio-yellow/70 text-amber-700 dark:text-studio-yellow hover:bg-studio-yellow/10 text-sm font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <Play className="w-4 h-4" />
            معاينة Animatic
          </button>

          <button data-edit
            onClick={addShot}
            className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            إضافة لقطة
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row items-start gap-5">
      <ShotFolders
        projectId={projectId}
        projectTitle={projectTitle}
        folders={folders}
        shots={shots}
        activeId={activeFolderId}
        statusFilter={statusFilter}
        onSelect={(id) => {
          setFolderId(id);
          setAnimaticIndex(0);
        }}
        onStatusFilter={(status) => {
          setStatusFilter(status);
          setAnimaticIndex(0);
        }}
        onChange={onFoldersChange}
      />
      <div className="flex-1 min-w-0 w-full">
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5">
          {visibleShots.map((shot, idx) => (
            <div
              key={shot.id}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface overflow-hidden flex flex-col"
            >
              {/* Frame canvas */}
              <div className="relative aspect-video bg-zinc-950 flex items-center justify-center border-b border-zinc-800 group overflow-hidden">
                {shot.imageDataUrl ? (
                  <AssetImg
                    src={shot.imageDataUrl}
                    alt={shot.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center px-4">
                    <Camera className="w-8 h-8 text-zinc-700 mx-auto mb-2" />
                    <p className="text-xs text-zinc-500">{shot.shotType}</p>
                    <p className="text-[11px] text-zinc-600 mt-0.5">{shot.cameraMovement}</p>
                  </div>
                )}

                <span className="absolute top-2 right-2 text-[11px] font-bold px-2 py-0.5 rounded bg-black/75 text-studio-yellow">
                  #{idx + 1}
                </span>

                <label data-edit className="absolute bottom-2 left-2 cursor-pointer px-2.5 py-1 rounded bg-black/75 hover:bg-black text-white text-[11px] flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                  <Upload className="w-3.5 h-3.5" />
                  رفع صورة/رسم
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImagePick(shot.id, e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              {/* Fields */}
              <div className="p-4 space-y-3 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <input
                    value={shot.title}
                    onChange={(e) => updateShot(shot.id, { title: e.target.value })}
                    className="font-bold text-sm bg-transparent border-b border-transparent focus:border-studio-yellow focus:outline-none w-full"
                  />
                  <button data-edit
                    onClick={() => deleteShot(shot.id)}
                    className="text-zinc-500 hover:text-red-400 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <select
                    value={shot.sceneId}
                    onChange={(e) => updateShot(shot.id, { sceneId: e.target.value })}
                    className="flex-1 text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1"
                  >
                    {scenes.map((s, i) => (
                      <option key={s.id} value={s.id}>
                        مشهد {i + 1}: {s.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shot.status}
                    onChange={(e) =>
                      updateShot(shot.id, { status: e.target.value as StoryboardShot['status'] })
                    }
                    className={`text-[11px] font-semibold rounded px-2 py-1 border-0 ${statusColor(shot.status)}`}
                  >
                    <option value="مسودة">مسودة</option>
                    <option value="قيد المراجعة">قيد المراجعة</option>
                    <option value="معتمد">معتمد</option>
                  </select>
                </div>

                {folders.length > 0 && (
                  <select
                    value={shot.folderId ?? ''}
                    onChange={(e) => updateShot(shot.id, { folderId: e.target.value || undefined })}
                    className="w-full text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                  >
                    <option value="">{projectTitle} (بدون مجلد فرعي)</option>
                    {folderTree(folders).map(({ folder: f, depth }) => (
                      <option key={f.id} value={f.id}>
                        {'— '.repeat(depth)}📁 {f.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={shot.shotType}
                    onChange={(e) => updateShot(shot.id, { shotType: e.target.value as ShotType })}
                    className="text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                  >
                    {SHOT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shot.cameraMovement}
                    onChange={(e) =>
                      updateShot(shot.id, { cameraMovement: e.target.value as CameraMovement })
                    }
                    className="text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                  >
                    {MOVEMENTS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={shot.lens}
                    onChange={(e) => updateShot(shot.id, { lens: e.target.value })}
                    placeholder="العدسة (مثال: 35mm)"
                    className="text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                  />
                  <div className="flex items-center gap-1 text-xs">
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={shot.durationSec}
                      onChange={(e) =>
                        updateShot(shot.id, { durationSec: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                    />
                    <span className="text-zinc-500 shrink-0">ث</span>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={shot.description}
                  onChange={(e) => updateShot(shot.id, { description: e.target.value })}
                  placeholder="وصف الكادر وما يحدث فيه..."
                  className="w-full text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-2 leading-relaxed"
                />

                <input
                  value={shot.audioNote}
                  onChange={(e) => updateShot(shot.id, { audioNote: e.target.value })}
                  placeholder="ملاحظة صوت / حوار / مؤثر..."
                  className="w-full text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-zinc-100 dark:bg-zinc-900 text-xs text-zinc-500 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">اللقطة</th>
                <th className="px-4 py-3">المشهد</th>
                <th className="px-4 py-3">نوع الكادر</th>
                <th className="px-4 py-3">حركة الكاميرا</th>
                <th className="px-4 py-3">العدسة</th>
                <th className="px-4 py-3">المدة</th>
                <th className="px-4 py-3">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {visibleShots.map((shot, idx) => (
                <tr key={shot.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-4 py-3 font-bold text-amber-600 dark:text-studio-yellow">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3 font-semibold">{shot.title}</td>
                  <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                    {sceneLabel(shot.sceneId)}
                  </td>
                  <td className="px-4 py-3 text-xs">{shot.shotType}</td>
                  <td className="px-4 py-3 text-xs">{shot.cameraMovement}</td>
                  <td className="px-4 py-3 text-xs font-mono">{shot.lens}</td>
                  <td className="px-4 py-3 text-xs">{shot.durationSec} ث</td>
                  <td className="px-4 py-3">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded ${statusColor(shot.status)}`}>
                      {shot.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      </div>
      </div>

      {/* Animatic Player Modal */}
      {isAnimaticOpen && activeAnimaticShot && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-6">
          <div className="w-full max-w-4xl bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
              <div className="text-sm font-semibold text-white">
                معاينة Animatic — لقطة {animaticIndex + 1} من {visibleShots.length} ({activeAnimaticShot.durationSec}ث)
              </div>
              <button
                onClick={() => setIsAnimaticOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto studio-scrollbar">
              {activeAnimaticShot.imageDataUrl && (
                <div className="h-[48vh] bg-black flex items-center justify-center">
                  <AssetImg
                    src={activeAnimaticShot.imageDataUrl}
                    alt={activeAnimaticShot.title}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <div
                className={`text-center mx-auto max-w-2xl px-8 ${
                  activeAnimaticShot.imageDataUrl ? 'py-4' : 'py-24'
                }`}
              >
                <span className="inline-block text-xs px-3 py-1 rounded-full bg-studio-yellow/15 text-studio-yellow mb-2">
                  {activeAnimaticShot.shotType} · {activeAnimaticShot.cameraMovement}
                </span>
                <h3 className="text-xl font-bold text-white">{activeAnimaticShot.title}</h3>
                <p dir="auto" className="text-zinc-300 text-sm mt-2 leading-relaxed whitespace-pre-line">
                  {activeAnimaticShot.description}
                </p>
                {activeAnimaticShot.audioNote && (
                  <p dir="auto" className="text-xs text-zinc-500 mt-3">🎙 {activeAnimaticShot.audioNote}</p>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-zinc-800 flex items-center justify-between">
              <button
                onClick={() => setIsPlaying((p) => !p)}
                className="px-4 py-1.5 rounded-lg bg-studio-yellow text-zinc-950 font-semibold text-sm flex items-center gap-1.5"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              </button>
              <div className="flex gap-1.5">
                {visibleShots.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => setAnimaticIndex(i)}
                    className={`h-2 rounded-full transition-all ${
                      i === animaticIndex ? 'w-7 bg-studio-yellow' : 'w-2 bg-zinc-700'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

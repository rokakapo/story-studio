import { AssetContext, AssetImg, resolveImage } from './AssetImage';
import React, { useContext, useEffect, useState, useRef } from 'react';
import {
  Camera,
  Download,
  GripVertical,
  LayoutGrid,
  List,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AuthSession, CameraMovement, FilmProject, ProjectFile, ShotType, StoryboardShot } from '../types';
import { DRAG_TYPE, ShotFolders } from './ShotFolders';
import { ProjectUpdater } from './FolderItemModal';
import { folderItem, folderPath, folderTree, moveBefore, newShot, placeItem, removeShot, shotFolderOf, shotsFor } from '../lib/folders';
import { canEdit } from '../lib/permissions';
import { uploadProjectAsset } from '../lib/api';
import { uid } from '../lib/storage';

interface StoryboardSectionProps {
  project: FilmProject;
  auth?: AuthSession | null;
  workerUrl: string;
  initialFolderId?: string;
  onUpdate: ProjectUpdater;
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
  project,
  auth,
  workerUrl,
  initialFolderId,
  onUpdate,
}) => {
  const { scenes, shots } = project;
  const folders = project.shotFolders ?? [];
  const [selection, setSelection] = useState<string>(initialFolderId ?? 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [isAnimaticOpen, setIsAnimaticOpen] = useState(false);
  const [animaticIndex, setAnimaticIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [uploadingShotId, setUploadingShotId] = useState<string | null>(null);
  const [downloadingShotId, setDownloadingShotId] = useState<string | null>(null);
  const [imageError, setImageError] = useState('');
  const assetAccess = useContext(AssetContext);

  // A teammate may delete the open folder or scene; fall back to the project root
  const activeId =
    folders.some((f) => f.id === selection) || scenes.some((s) => `scene:${s.id}` === selection)
      ? selection
      : 'all';
  const visibleShots = shotsFor(folders, shots, activeId).filter(
    (s) => statusFilter === 'all' || s.status === statusFilter
  );
  const onChange = (next: StoryboardShot[]) => onUpdate(project.id, () => ({ shots: next }));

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
    const folder = folders.find((f) => f.id === activeId);
    const defaultSceneId = activeId.startsWith('scene:')
      ? activeId.slice(6)
      : folder?.items?.find((i) => i.kind === 'scene' && scenes.some((s) => s.id === i.refId))?.refId ??
        scenes[0]?.id ??
        '';
    onChange([...shots, newShot(shots.length, defaultSceneId, folder?.id)]);
  };

  const updateShot = (id: string, patch: Partial<StoryboardShot>) => {
    onChange(shots.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const deleteShot = (id: string) => {
    onUpdate(project.id, (p) => removeShot(p.shotFolders ?? [], p.rootItems ?? [], p.shots, id));
  };

  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تعذر قراءة الصورة')));
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      reader.readAsDataURL(file);
    });

  const handleImagePick = async (id: string, file: File | null) => {
    if (!file) return;
    setImageError('');
    setUploadingShotId(id);
    const shot = shots.find((s) => s.id === id);
    const sceneId = shot?.sceneId || undefined;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const addedAt = new Date().toISOString().slice(0, 10);

    try {
      let imageDataUrl: string | undefined;
      let fileRecord: ProjectFile;

      if (auth?.accessToken) {
        try {
          const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, project.id, file, {
            category: 'مراجع صور',
            sceneId,
          });
          imageDataUrl = `asset:${uploaded.id}`;
          fileRecord = {
            id: uid('file'),
            assetId: uploaded.id,
            name: uploaded.filename,
            category: 'مراجع صور',
            mimeType: file.type || undefined,
            sizeBytes: uploaded.sizeBytes,
            ext,
            sceneId,
            syncState: 'متزامن مع R2',
            addedAt,
          };
        } catch (err) {
          setImageError(err instanceof Error ? err.message : 'تعذر رفع الصورة إلى السحابة — تم حفظها محلياً.');
          imageDataUrl = await readAsDataUrl(file);
          fileRecord = {
            id: uid('file'),
            name: file.name,
            category: 'مراجع صور',
            mimeType: file.type || undefined,
            sizeBytes: file.size,
            ext,
            sceneId,
            syncState: 'جاهز للمزامنة',
            addedAt,
          };
        }
      } else {
        imageDataUrl = await readAsDataUrl(file);
        fileRecord = {
          id: uid('file'),
          name: file.name,
          category: 'مراجع صور',
          mimeType: file.type || undefined,
          sizeBytes: file.size,
          ext,
          sceneId,
          syncState: 'جاهز للمزامنة',
          addedAt,
        };
      }

      onUpdate(project.id, (p) => {
        const existing =
          fileRecord.assetId ? p.files.find((f) => f.assetId === fileRecord.assetId) : undefined;
        const linkedFile = existing ?? fileRecord;
        const files = existing ? p.files : [fileRecord, ...p.files];
        const placed = placeItem(
          p.shotFolders ?? [],
          p.rootItems ?? [],
          p.shots,
          folderItem('file', linkedFile.id),
          id
        );
        return {
          files,
          shotFolders: placed.shotFolders,
          rootItems: placed.rootItems,
          shots: placed.shots.map((s) => (s.id === id ? { ...s, imageDataUrl } : s)),
        };
      });
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'تعذر إضافة الصورة');
    } finally {
      setUploadingShotId(null);
    }
  };

  const downloadFilenameFor = (shot: StoryboardShot): string => {
    const src = shot.imageDataUrl ?? '';
    if (src.startsWith('asset:')) {
      const assetId = src.slice(6);
      const match = project.files.find((f) => f.assetId === assetId);
      if (match?.name) return match.name;
    }
    const base = (shot.title || 'shot').trim().replace(/[\\/:*?"<>|]+/g, '_') || 'shot';
    const mimeMatch = /^data:image\/([a-z0-9+.-]+);base64,/i.exec(src);
    const ext = mimeMatch ? mimeMatch[1].replace('jpeg', 'jpg').replace('+xml', '') : 'jpg';
    return `${base}.${ext}`;
  };

  const handleDownloadShot = async (shot: StoryboardShot) => {
    if (!shot.imageDataUrl) return;
    setImageError('');
    setDownloadingShotId(shot.id);
    try {
      const access = assetAccess.workerUrl ? assetAccess : { workerUrl, token: auth?.accessToken, projectId: project.id };
      const url = await resolveImage(shot.imageDataUrl, access);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadFilenameFor(shot);
      a.click();
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'تعذر تحميل الصورة');
    } finally {
      setDownloadingShotId(null);
    }
  };

  const sceneLabel = (sceneId: string) => {
    const idx = scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return 'بدون مشهد';
    return `مشهد ${idx + 1}: ${scenes[idx].title}`;
  };

  const pathLabel = (folderId: string) => [project.title, ...folderPath(folders, folderId)].join(' / ');

  const statusColor = (status: StoryboardShot['status']) => {
    if (status === 'معتمد') return 'bg-emerald-500/20 text-emerald-400';
    if (status === 'قيد المراجعة') return 'bg-amber-500/20 text-amber-300';
    return 'bg-zinc-700/60 text-zinc-300';
  };

  const activeAnimaticShot = visibleShots[animaticIndex];

  // Clicking a shot in the folders panel brings its card into view
  const openShot = (id: string) => {
    if (!visibleShots.some((s) => s.id === id)) {
      setSelection('all');
      setStatusFilter('all');
    }
    setViewMode('grid');
    window.setTimeout(() => document.getElementById(`card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  // Dragging a card onto another one reorders the shots
  const canReorder = canEdit(project.myRole, 'storyboard');
  const dragged = useRef<string | null>(null);
  const [mark, setMark] = useState<{ id: string; after: boolean; side: boolean } | null>(null);
  // Cards side by side split left/right (the page is right-to-left); a single column splits top/bottom
  const dropSpot = (e: React.DragEvent<HTMLElement>, id: string) => {
    const card = e.currentTarget;
    const box = card.getBoundingClientRect();
    const side = box.width < card.parentElement!.clientWidth * 0.9;
    const rtl = getComputedStyle(card).direction === 'rtl';
    const pastMiddle = side ? e.clientX > box.left + box.width / 2 : e.clientY > box.top + box.height / 2;
    return { id, side, after: side && rtl ? !pastMiddle : pastMiddle };
  };
  const markStyle = (id: string): React.CSSProperties => {
    if (mark?.id !== id) return {};
    const rtl = document.documentElement.dir !== 'ltr';
    const step = mark.after ? 5 : -5;
    return { boxShadow: mark.side ? `${rtl ? -step : step}px 0 0 #facc15` : `0 ${step}px 0 #facc15` };
  };
  const reorderShot = (id: string, target: string, after: boolean) => {
    if (id === target) return;
    let next = moveBefore(shots, id, target);
    if (after) next = moveBefore(next, target, id);
    onChange(next);
  };

  return (
    <div className="max-w-[100rem] w-full mx-auto flex flex-col gap-5 md:flex-1 md:min-h-0">
      <div className="shrink-0 flex flex-wrap items-start justify-between gap-4">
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

      {imageError && (
        <div className="shrink-0 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-600 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{imageError}</span>
          <button
            type="button"
            onClick={() => setImageError('')}
            className="p-0.5 rounded hover:bg-red-500/10"
            aria-label="إغلاق"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row items-stretch gap-5 md:flex-1 md:min-h-0">
      <ShotFolders
        project={project}
        auth={auth}
        workerUrl={workerUrl}
        onUpdate={onUpdate}
        activeId={activeId}
        statusFilter={statusFilter}
        onSelect={(id) => {
          setSelection(id);
          setAnimaticIndex(0);
        }}
        onOpenShot={openShot}
        onStatusFilter={(status) => {
          setStatusFilter(status);
          setAnimaticIndex(0);
        }}
      />
      <div className="flex-1 min-w-0 w-full md:h-full md:min-h-0 md:overflow-y-auto md:overscroll-contain studio-scrollbar md:pe-1 md:pb-2">
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-5">
          {visibleShots.map((shot, idx) => (
            <div
              key={shot.id}
              id={`card-${shot.id}`}
              // The whole card drags to a folder, except when the press starts on a field (text selection)
              onMouseDown={(e) => {
                e.currentTarget.draggable = !(e.target as HTMLElement).closest('input, textarea, select, button, label');
              }}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ type: 'shot', id: shot.id }));
                e.dataTransfer.effectAllowed = 'move';
                dragged.current = shot.id;
              }}
              onDragEnd={() => {
                dragged.current = null;
                setMark(null);
              }}
              onDragOver={(e) => {
                if (!canReorder || !dragged.current || dragged.current === shot.id) return;
                e.preventDefault();
                setMark(dropSpot(e, shot.id));
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMark(null);
              }}
              onDrop={(e) => {
                const id = dragged.current;
                if (!canReorder || !id) return;
                e.preventDefault();
                dragged.current = null;
                setMark(null);
                reorderShot(id, shot.id, dropSpot(e, shot.id).after);
              }}
              style={markStyle(shot.id)}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface overflow-hidden flex flex-col"
            >
              {/* Frame canvas */}
              <div className="relative aspect-video bg-zinc-950 flex items-center justify-center border-b border-zinc-800 group overflow-hidden">
                {shot.imageDataUrl ? (
                  <AssetImg
                    src={shot.imageDataUrl}
                    alt={shot.title}
                    draggable={false}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center px-4">
                    <Camera className="w-8 h-8 text-zinc-700 mx-auto mb-2" />
                    <p className="text-xs text-zinc-500">{shot.shotType}</p>
                    <p className="text-[11px] text-zinc-600 mt-0.5">{shot.cameraMovement}</p>
                  </div>
                )}

                <span data-edit
                  title="اسحب اللقطة لترتيبها أو إلى مجلد"
                  className="absolute top-2 left-2 cursor-grab p-1 rounded bg-black/75 text-white"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>

                {/* Typing a number moves the shot to that position */}
                <span className="absolute top-2 right-2 flex items-center text-[11px] font-bold px-2 py-0.5 rounded bg-black/75 text-studio-yellow">
                  #
                  <input
                    key={`${shot.id}-${idx}`}
                    defaultValue={idx + 1}
                    inputMode="numeric"
                    title="رقم اللقطة: اكتب رقم جديد لنقلها"
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const to = Math.min(visibleShots.length, Math.max(1, Math.floor(Number(e.target.value)) || idx + 1)) - 1;
                      e.target.value = String(idx + 1);
                      if (canReorder && to !== idx) reorderShot(shot.id, visibleShots[to].id, to > idx);
                    }}
                    className="w-7 bg-transparent text-center focus:outline-none focus:bg-zinc-800 rounded"
                  />
                </span>

                <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                  <label
                    data-edit
                    className={`cursor-pointer px-2.5 py-1 rounded bg-black/75 hover:bg-black text-white text-[11px] flex items-center gap-1 transition ${
                      uploadingShotId === shot.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {uploadingShotId === shot.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadingShotId === shot.id ? 'جاري الرفع...' : 'رفع صورة/رسم'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingShotId === shot.id}
                      className="hidden"
                      onChange={(e) => {
                        void handleImagePick(shot.id, e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {shot.imageDataUrl && (
                    <button
                      type="button"
                      disabled={downloadingShotId === shot.id}
                      onClick={() => void handleDownloadShot(shot)}
                      title="تحميل الصورة إلى الجهاز"
                      className={`px-2 py-1 rounded bg-black/75 hover:bg-black text-white text-[11px] flex items-center gap-1 transition disabled:opacity-60 ${
                        downloadingShotId === shot.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {downloadingShotId === shot.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      تحميل
                    </button>
                  )}
                </div>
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
                    {!scenes.some((s) => s.id === shot.sceneId) && <option value={shot.sceneId}>بدون مشهد</option>}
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

                {/* The path follows drag & drop; picking another folder moves the shot there */}
                <select
                  title="مسار اللقطة"
                  value={folders.some((f) => f.id === shot.folderId) ? shot.folderId : ''}
                  onChange={(e) => updateShot(shot.id, { folderId: e.target.value || undefined })}
                  className="w-full text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5"
                >
                  <option value="">
                    📁 {pathLabel(shotFolderOf(folders, { ...shot, folderId: undefined }))} (حسب المشهد)
                  </option>
                  {folderTree(folders).map(({ folder: f }) => (
                    <option key={f.id} value={f.id}>
                      📁 {pathLabel(f.id)}
                    </option>
                  ))}
                </select>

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
              <div className="flex items-center gap-2">
                {activeAnimaticShot.imageDataUrl && (
                  <button
                    type="button"
                    disabled={downloadingShotId === activeAnimaticShot.id}
                    onClick={() => void handleDownloadShot(activeAnimaticShot)}
                    title="تحميل الصورة إلى الجهاز"
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-xs flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {downloadingShotId === activeAnimaticShot.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    تحميل
                  </button>
                )}
                <button
                  onClick={() => setIsAnimaticOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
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

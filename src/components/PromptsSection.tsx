import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Download,
  FileText,
  Plus,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  AssetCategory,
  AuthSession,
  FilmProject,
  ProjectFile,
  PromptItem,
  PromptRef,
} from '../types';
import { uid } from '../lib/storage';
import { fetchProjectAssetBlob, uploadProjectAsset } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface PromptsSectionProps {
  project: FilmProject;
  auth?: AuthSession | null;
  workerUrl: string;
  // Functional update so async uploads never overwrite newer edits
  onUpdate: (projectId: string, fn: (p: FilmProject) => Partial<FilmProject>) => void;
  // Show a single prompt (inside the folder popup)
  onlyId?: string;
}

interface ResolvedRef {
  key: string;
  ref: Omit<PromptRef, 'id'>;
  label: string;
  src?: string;
  assetId?: string;
  isImage: boolean;
  ext: string;
}

const dataUrlExt = (url: string) => (url.startsWith('data:image/png') ? 'png' : 'jpg');

function collectRefs(project: FilmProject): ResolvedRef[] {
  const out: ResolvedRef[] = [];

  project.shots.forEach((s) => {
    if (!s.imageDataUrl) return;
    out.push({
      key: `shot:${s.id}`,
      ref: { kind: 'shot', sourceId: s.id },
      label: s.title,
      src: s.imageDataUrl,
      isImage: true,
      ext: dataUrlExt(s.imageDataUrl),
    });
  });

  project.characters.forEach((c) => {
    const sheet = c.sheet;
    if (!sheet) return;
    const slots = [
      { id: 'fullSheetImage', label: 'Sheet', imageDataUrl: sheet.fullSheetImage },
      { id: 'heroImage', label: 'Hero', imageDataUrl: sheet.heroImage },
      ...[
        sheet.fullBodyTurnaround,
        sheet.headDetails,
        sheet.expressions,
        sheet.poses,
        sheet.detailShots,
        sheet.materials,
      ].flatMap((list) => list ?? []),
    ];
    slots.forEach((slot) => {
      if (!slot.imageDataUrl) return;
      out.push({
        key: `character:${c.id}:${slot.id}`,
        ref: { kind: 'character', sourceId: c.id, slotId: slot.id },
        label: `${c.name} — ${slot.label}`,
        src: slot.imageDataUrl,
        isImage: true,
        ext: dataUrlExt(slot.imageDataUrl),
      });
    });
  });

  project.files.forEach((f) => {
    if (!f.assetId) return;
    out.push({
      key: `file:${f.id}`,
      ref: { kind: 'file', sourceId: f.id },
      label: f.name,
      assetId: f.assetId,
      isImage: f.category === 'مراجع صور',
      ext: f.ext,
    });
  });

  // Frames and sheet images already moved to R2 are referenced as "asset:<id>"
  return out.map((r) =>
    r.src?.startsWith('asset:') ? { ...r, assetId: r.src.slice(6), src: undefined, ext: 'jpg' } : r
  );
}

const refKey = (r: PromptRef) =>
  r.kind === 'character' ? `character:${r.sourceId}:${r.slotId}` : `${r.kind}:${r.sourceId}`;

export const PromptsSection: React.FC<PromptsSectionProps> = ({
  project,
  auth,
  workerUrl,
  onUpdate,
  onlyId,
}) => {
  const { t } = useI18n();
  const prompts = project.prompts ?? [];
  const available = collectRefs(project);
  const byKey = new Map(available.map((r) => [r.key, r]));

  const [urls, setUrls] = useState<Record<string, string>>({});
  const requested = useRef<Set<string>>(new Set());
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadAsset = async (assetId: string): Promise<string> => {
    if (urls[assetId]) return urls[assetId];
    if (!auth?.accessToken) throw new Error(t('سجّل الدخول لتحميل الملف', 'Sign in to load the file'));
    const blob = await fetchProjectAssetBlob(workerUrl, auth.accessToken, project.id, assetId);
    const url = URL.createObjectURL(blob);
    setUrls((prev) => ({ ...prev, [assetId]: url }));
    return url;
  };

  // Thumbnails for image references stored in R2
  useEffect(() => {
    if (!auth?.accessToken) return;
    prompts
      .flatMap((p) => p.refs)
      .forEach((r) => {
        const found = byKey.get(refKey(r));
        if (!found?.assetId || !found.isImage || requested.current.has(found.assetId)) return;
        requested.current.add(found.assetId);
        loadAsset(found.assetId).catch(() => requested.current.delete(found.assetId!));
      });
  }, [project.prompts, project.files, auth?.accessToken]);

  const thumbSrc = (r?: ResolvedRef) => r?.src ?? (r?.assetId ? urls[r.assetId] : undefined);

  const savePrompts = (fn: (list: PromptItem[]) => PromptItem[]) =>
    onUpdate(project.id, (p) => ({ prompts: fn(p.prompts ?? []) }));

  const patchPrompt = (id: string, fn: (p: PromptItem) => Partial<PromptItem>) =>
    savePrompts((list) =>
      list.map((p) =>
        p.id === id ? { ...p, ...fn(p), updatedAt: new Date().toISOString() } : p
      )
    );

  const addPrompt = () =>
    savePrompts((list) => [
      ...list,
      {
        id: uid('prompt'),
        title: `${t('برومبت', 'Prompt')} ${list.length + 1}`,
        text: '',
        target: '',
        aspectRatio: project.idea.aspectRatio,
        refs: [],
        updatedAt: new Date().toISOString(),
      },
    ]);

  const toggleRef = (promptId: string, item: ResolvedRef) =>
    patchPrompt(promptId, (p) => ({
      refs: p.refs.some((r) => refKey(r) === item.key)
        ? p.refs.filter((r) => refKey(r) !== item.key)
        : [...p.refs, { id: uid('ref'), ...item.ref }],
    }));

  const moveRef = (promptId: string, index: number, delta: number) =>
    patchPrompt(promptId, (p) => {
      const refs = [...p.refs];
      const target = index + delta;
      if (target < 0 || target >= refs.length) return {};
      [refs[index], refs[target]] = [refs[target], refs[index]];
      return { refs };
    });

  const uploadRefs = async (promptId: string, list: FileList | null) => {
    if (!list?.length) return;
    if (!auth?.accessToken) {
      setError(t('سجّل الدخول لرفع الريفرنس', 'Sign in to upload references'));
      return;
    }
    setError('');
    setBusyId(promptId);
    try {
      for (const f of Array.from(list)) {
        const uploaded = await uploadProjectAsset(workerUrl, auth.accessToken, project.id, f, {
          category: f.type.startsWith('video/')
            ? 'فيديو'
            : f.type.startsWith('audio/')
              ? 'صوت وموسيقى'
              : 'مراجع صور',
        });
        const category: AssetCategory = f.type.startsWith('video/')
          ? 'فيديو'
          : f.type.startsWith('audio/')
            ? 'صوت وموسيقى'
            : 'مراجع صور';
        const file: ProjectFile = {
          id: uid('file'),
          assetId: uploaded.id,
          name: uploaded.filename,
          category,
          mimeType: f.type || undefined,
          sizeBytes: uploaded.sizeBytes,
          ext: f.name.split('.').pop()?.toLowerCase() ?? 'bin',
          syncState: 'متزامن مع R2',
          addedAt: new Date().toISOString().slice(0, 10),
        };
        onUpdate(project.id, (p) => ({
          files: [file, ...p.files],
          prompts: (p.prompts ?? []).map((pr) =>
            pr.id === promptId
              ? { ...pr, refs: [...pr.refs, { id: uid('ref'), kind: 'file', sourceId: file.id }] }
              : pr
          ),
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('تعذر رفع الملف', 'Upload failed'));
    } finally {
      setBusyId(null);
    }
  };

  const copyPrompt = async (p: PromptItem) => {
    try {
      await navigator.clipboard.writeText(p.text);
      setCopiedId(p.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setError(t('تعذر النسخ', 'Copy failed'));
    }
  };

  // Downloads are numbered to match "Image 1, Image 2..." in the prompt
  const downloadRefs = async (p: PromptItem) => {
    setError('');
    try {
      for (const [i, r] of p.refs.entries()) {
        const found = byKey.get(refKey(r));
        if (!found) continue;
        const a = document.createElement('a');
        a.href = found.src ?? (await loadAsset(found.assetId!));
        const base = found.label.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-');
        a.download = `${i + 1}-${base}.${found.ext}`;
        a.click();
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('تعذر التحميل', 'Download failed'));
    }
  };

  const picker = prompts.find((p) => p.id === pickerFor);
  const inputClass =
    'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm';
  const buttonClass =
    'px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {!onlyId && (
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Wand2 className="w-6 h-6 text-studio-yellow" />
            {t('تجهيز البرومبت', 'Prompt Preparation')}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {t(
              'جهّز نص البرومبت والريفرنس بالترتيب، ثم انسخهم لأداة التوليد الخارجية.',
              'Prepare the prompt and its ordered references, then use them in your external generator.'
            )}
          </p>
        </div>
        <button data-edit
          onClick={addPrompt}
          className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {t('برومبت جديد', 'New prompt')}
        </button>
      </div>
      )}

      {error && <div className="text-sm text-rose-500">{error}</div>}

      {prompts.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-10 text-center text-sm text-zinc-500">
          {t('لا يوجد برومبت بعد.', 'No prompts yet.')}
        </div>
      )}

      {prompts.filter((p) => !onlyId || p.id === onlyId).map((p) => (
        <div
          key={p.id}
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap gap-2">
            <input
              value={p.title}
              onChange={(e) => patchPrompt(p.id, () => ({ title: e.target.value }))}
              className={`${inputClass} flex-1 min-w-[12rem] font-semibold`}
            />
            <select
              value={p.shotId ?? ''}
              onChange={(e) => patchPrompt(p.id, () => ({ shotId: e.target.value || undefined }))}
              className={inputClass}
            >
              <option value="">{t('بدون لقطة', 'No shot')}</option>
              {project.shots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <input
              value={p.target}
              placeholder={t('أداة/موديل التوليد', 'Target model')}
              onChange={(e) => patchPrompt(p.id, () => ({ target: e.target.value }))}
              className={`${inputClass} w-44`}
            />
            <select
              value={p.aspectRatio}
              onChange={(e) => patchPrompt(p.id, () => ({ aspectRatio: e.target.value }))}
              className={inputClass}
            >
              {['16:9', '9:16', '2.39:1', '4:3', '1:1'].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {p.refs.map((r, i) => {
              const found = byKey.get(refKey(r));
              const src = thumbSrc(found);
              return (
                <div key={r.id} className="w-28">
                  <div className="relative w-28 h-24 rounded-lg overflow-hidden border border-studio-yellow/60 bg-zinc-950 flex items-center justify-center">
                    {found?.isImage && src ? (
                      <img src={src} alt={found.label} className="w-full h-full object-cover" />
                    ) : (
                      <FileText className="w-6 h-6 text-zinc-500" />
                    )}
                    <span className="absolute top-1 start-1 text-[10px] px-1.5 rounded bg-black/70 text-white">
                      Image {i + 1}
                    </span>
                    <button data-edit
                      onClick={() =>
                        patchPrompt(p.id, (cur) => ({ refs: cur.refs.filter((x) => x.id !== r.id) }))
                      }
                      className="absolute top-1 end-1 p-0.5 rounded bg-black/70 text-white"
                      title={t('إزالة', 'Remove')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1 mt-1" dir="ltr">
                    <button data-edit onClick={() => moveRef(p.id, i, -1)} disabled={i === 0} className="disabled:opacity-30">
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="flex-1 truncate text-[11px] text-zinc-500 text-center" title={found?.label}>
                      {found?.label ?? t('محذوف', 'Missing')}
                    </span>
                    <button data-edit
                      onClick={() => moveRef(p.id, i, 1)}
                      disabled={i === p.refs.length - 1}
                      className="disabled:opacity-30"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            <button data-edit
              onClick={() => setPickerFor(p.id)}
              className="w-28 h-24 rounded-lg border border-dashed border-zinc-400 dark:border-zinc-600 text-xs text-zinc-500 flex flex-col items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              {t('من المشروع', 'From project')}
            </button>
            <label data-edit className="cursor-pointer w-28 h-24 rounded-lg border border-dashed border-zinc-400 dark:border-zinc-600 text-xs text-zinc-500 flex flex-col items-center justify-center gap-1">
              <Upload className="w-4 h-4" />
              {busyId === p.id ? t('جاري الرفع...', 'Uploading...') : t('رفع ريفرنس', 'Upload')}
              <input
                type="file"
                multiple
                accept="image/*,video/*,audio/*"
                className="hidden"
                disabled={busyId !== null}
                onChange={(e) => {
                  void uploadRefs(p.id, e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <textarea
            value={p.text}
            dir="auto"
            rows={7}
            placeholder={t('اكتب البرومبت هنا... مثال: Image 1 is the layout...', 'Write the prompt here...')}
            onChange={(e) => patchPrompt(p.id, () => ({ text: e.target.value }))}
            className={`${inputClass} w-full leading-relaxed`}
          />

          <div className="flex flex-wrap gap-2">
            <button onClick={() => void copyPrompt(p)} disabled={!p.text} className={buttonClass}>
              {copiedId === p.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {t('نسخ البرومبت', 'Copy prompt')}
            </button>
            <button onClick={() => void downloadRefs(p)} disabled={!p.refs.length} className={buttonClass}>
              <Download className="w-4 h-4" />
              {t('تحميل الريفرنس', 'Download references')}
            </button>
            <button data-edit
              onClick={() => {
                if (window.confirm(t('حذف البرومبت؟', 'Delete this prompt?'))) {
                  savePrompts((list) => list.filter((x) => x.id !== p.id));
                }
              }}
              className={`${buttonClass} ms-auto text-rose-500`}
            >
              <Trash2 className="w-4 h-4" />
              {t('حذف', 'Delete')}
            </button>
          </div>
        </div>
      ))}

      {picker && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl bg-zinc-950 border border-zinc-800">
            <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between text-white text-sm font-semibold">
              {t('اختر الريفرنس', 'Pick references')}
              <button onClick={() => setPickerFor(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto studio-scrollbar grid grid-cols-3 md:grid-cols-4 gap-3">
              {available.map((item) => {
                const selected = picker.refs.some((r) => refKey(r) === item.key);
                const src = thumbSrc(item);
                return (
                  <button
                    key={item.key}
                    onClick={() => toggleRef(picker.id, item)}
                    className={`rounded-lg overflow-hidden border-2 ${
                      selected ? 'border-studio-yellow' : 'border-zinc-800'
                    }`}
                  >
                    <div className="h-24 bg-black flex items-center justify-center">
                      {item.isImage && src ? (
                        <img src={src} alt={item.label} className="w-full h-full object-contain" />
                      ) : (
                        <FileText className="w-6 h-6 text-zinc-500" />
                      )}
                    </div>
                    <div className="px-2 py-1 text-[11px] text-zinc-300 truncate">{item.label}</div>
                  </button>
                );
              })}
              {available.length === 0 && (
                <div className="col-span-full text-center text-sm text-zinc-500 py-8">
                  {t('لا توجد صور أو ملفات في المشروع بعد.', 'No images or files in this project yet.')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

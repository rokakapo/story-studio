import React, { useContext, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Trash2 } from 'lucide-react';
import { FilmProject, AuthSession, SceneItem, SceneTag, SettingType, TimeOfDay, FolderItemKind, ProjectFile } from '../types';
import { AssetContext, resolveImage } from './AssetImage';
import { PromptsSection } from './PromptsSection';
import { Modal } from './Modal';

export type ProjectUpdater = (projectId: string, fn: (p: FilmProject) => Partial<FilmProject>) => void;

interface Props {
  kind: FolderItemKind;
  refId: string;
  project: FilmProject;
  auth?: AuthSession | null;
  workerUrl: string;
  canEdit: boolean;
  onUpdate: ProjectUpdater;
  onClose: () => void;
}

const SETTINGS: SettingType[] = ['داخلي', 'خارجي', 'داخلي/خارجي'];
const TIMES: TimeOfDay[] = ['نهار', 'ليل', 'مغيب', 'فجر'];
const TAGS: SceneTag[] = ['هووك (Hook)', 'مشهد عادي', 'ذروة (Climax)', 'خاتمة (Ending)'];
const field =
  'w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm';

// Kept as typed until the field loses focus, so separators can be entered
const PropsInput: React.FC<{ value: string[]; onCommit: (next: string[]) => void }> = ({ value, onCommit }) => {
  const [text, setText] = useState(value.join('، '));
  return (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">الإكسسوارات المطلوبة (افصل بينها بفاصلة)</span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onCommit(text.split(/[،,]/).map((p) => p.trim()).filter(Boolean))}
        className={field}
      />
    </label>
  );
};

const AssetPreview: React.FC<{ file: ProjectFile }> = ({ file }) => {
  const access = useContext(AssetContext);
  const [url, setUrl] = useState('');
  const [error, setError] = useState(file.assetId ? '' : 'الملف غير مرفوع للسحابة بعد.');
  useEffect(() => {
    if (!file.assetId) return;
    let alive = true;
    resolveImage(`asset:${file.assetId}`, access)
      .then((src) => alive && setUrl(src))
      .catch(() => alive && setError('تعذر تحميل الملف'));
    return () => {
      alive = false;
    };
  }, [file.assetId, access.token, access.projectId]);
  if (error) return <p className="text-sm text-rose-500">{error}</p>;
  if (!url) return <p className="text-sm text-zinc-500">جاري التحميل...</p>;
  return (
    <div className="space-y-3">
      {file.category === 'صوت وموسيقى' && <audio controls src={url} className="w-full" />}
      {file.category === 'فيديو' && <video controls src={url} className="w-full max-h-[60vh]" />}
      {file.category === 'مراجع صور' && <img src={url} alt={file.name} className="max-w-full max-h-[60vh] mx-auto" />}
      <a href={url} download={file.name} className="inline-flex items-center gap-2 text-sm text-studio-yellow hover:underline">
        <Download className="w-4 h-4" />
        تنزيل الملف
      </a>
    </div>
  );
};

export const FolderItemModal: React.FC<Props> = ({
  kind,
  refId,
  project,
  auth,
  workerUrl,
  canEdit,
  onUpdate,
  onClose,
}) => {
  if (kind === 'prompt') {
    if (!(project.prompts ?? []).some((p) => p.id === refId)) return null;
    return (
      <Modal title="برومبت" onClose={onClose} wide>
        <div className={canEdit ? '' : 'read-only'}>
          <PromptsSection project={project} auth={auth} workerUrl={workerUrl} onUpdate={onUpdate} onlyId={refId} />
        </div>
      </Modal>
    );
  }

  if (kind === 'audio' || kind === 'file') {
    const file = project.files.find((f) => f.id === refId);
    if (!file) return null;
    return (
      <Modal title={file.name} onClose={onClose}>
        <AssetPreview file={file} />
      </Modal>
    );
  }

  const scene = project.scenes.find((s) => s.id === refId);
  if (!scene) return null;
  const patch = (changes: Partial<SceneItem>) =>
    onUpdate(project.id, (p) => ({
      scenes: p.scenes.map((s) => (s.id === refId ? { ...s, ...changes } : s)),
    }));
  const index = project.scenes.findIndex((s) => s.id === refId);
  const move = (delta: number) =>
    onUpdate(project.id, (p) => {
      const list = [...p.scenes];
      const from = list.findIndex((s) => s.id === refId);
      const to = from + delta;
      if (from === -1 || to < 0 || to >= list.length) return {};
      [list[from], list[to]] = [list[to], list[from]];
      return { scenes: list };
    });
  const remove = () => {
    if (!window.confirm('حذف المشهد؟')) return;
    onUpdate(project.id, (p) => ({ scenes: p.scenes.filter((s) => s.id !== refId) }));
    onClose();
  };
  const text = (label: string, key: 'location' | 'lighting' | 'summary' | 'action' | 'dialogue', rows = 1) => (
    <label className="block space-y-1">
      <span className="text-xs text-zinc-500">{label}</span>
      <textarea dir="auto" rows={rows} value={scene[key]} onChange={(e) => patch({ [key]: e.target.value })} className={field} />
    </label>
  );

  return (
    <Modal title="مشهد" onClose={onClose}>
      <div className={`space-y-3 ${canEdit ? '' : 'read-only'}`}>
        <input value={scene.title} onChange={(e) => patch({ title: e.target.value })} className={`${field} font-semibold`} />
        <div className="flex gap-2">
          {project.projectType === 'series' && (
            <select value={scene.episodeId ?? ''} onChange={(e) => patch({ episodeId: e.target.value })} className={field}>
              {(project.episodes ?? []).map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.code} — {ep.title}
                </option>
              ))}
            </select>
          )}
          <select value={scene.tag ?? 'مشهد عادي'} onChange={(e) => patch({ tag: e.target.value as SceneTag })} className={field}>
            {TAGS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select value={scene.setting} onChange={(e) => patch({ setting: e.target.value as SettingType })} className={field}>
            {SETTINGS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select value={scene.timeOfDay} onChange={(e) => patch({ timeOfDay: e.target.value as TimeOfDay })} className={field}>
            {TIMES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {text('المكان', 'location')}
        {text('الإضاءة', 'lighting')}
        {text('ملخص المشهد', 'summary', 2)}
        {text('الحركة', 'action', 3)}
        {text('الحوار', 'dialogue', 3)}
        <PropsInput key={refId} value={scene.props} onCommit={(props) => patch({ props })} />
        {project.characters.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {project.characters.map((c) => (
              <label key={c.id} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={scene.characterIds.includes(c.id)}
                  onChange={(e) =>
                    patch({
                      characterIds: e.target.checked
                        ? [...scene.characterIds, c.id]
                        : scene.characterIds.filter((id) => id !== c.id),
                    })
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
        )}
        {canEdit && (
          <div className="flex items-center gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs">
            <span className="text-zinc-500">ترتيب المشهد: {index + 1} من {project.scenes.length}</span>
            <button title="تحريك لأعلى" disabled={index === 0} onClick={() => move(-1)} className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30">
              <ArrowUp className="w-4 h-4" />
            </button>
            <button title="تحريك لأسفل" disabled={index === project.scenes.length - 1} onClick={() => move(1)} className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30">
              <ArrowDown className="w-4 h-4" />
            </button>
            <button onClick={remove} className="ms-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10">
              <Trash2 className="w-3.5 h-3.5" />
              حذف المشهد
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};

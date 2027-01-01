import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clapperboard,
  Flame,
  Plus,
  ScrollText,
  Trash2,
  Tv,
} from 'lucide-react';
import {
  Character,
  EpisodeItem,
  EpisodeStatus,
  ProjectType,
  SceneItem,
  SceneTag,
  SettingType,
  TimeOfDay,
} from '../types';
import { uid } from '../lib/storage';
import { useI18n } from '../lib/i18n';

interface ScenesSectionProps {
  projectType?: ProjectType;
  episodes?: EpisodeItem[];
  onEpisodesChange?: (next: EpisodeItem[]) => void;
  scenes: SceneItem[];
  characters: Character[];
  onChange: (next: SceneItem[]) => void;
  onNext: () => void;
}

const SCENE_TAGS: SceneTag[] = [
  'هووك (Hook)',
  'مشهد عادي',
  'ذروة (Climax)',
  'خاتمة (Ending)',
];

function tagBadgeClasses(tag: SceneTag) {
  if (tag === 'هووك (Hook)') {
    return 'bg-orange-500/20 text-orange-600 dark:text-orange-300 border border-orange-500/30';
  }
  if (tag === 'ذروة (Climax)') {
    return 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30';
  }
  if (tag === 'خاتمة (Ending)') {
    return 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/30';
  }
  return 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-transparent';
}

export const ScenesSection: React.FC<ScenesSectionProps> = ({
  projectType = 'film',
  episodes = [],
  onEpisodesChange,
  scenes,
  characters,
  onChange,
  onNext,
}) => {
  const { t } = useI18n();
  const isSeries = projectType === 'series';
  const [selectedEpId, setSelectedEpId] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(scenes[0]?.id ?? null);

  const visibleScenes =
    isSeries && selectedEpId !== 'all'
      ? scenes.filter((s) => s.episodeId === selectedEpId)
      : scenes;

  const addEpisode = () => {
    if (!onEpisodesChange) return;
    const nextNum = episodes.length + 1;
    const code = `EP${String(nextNum).padStart(2, '0')}`;
    const item: EpisodeItem = {
      id: uid('ep'),
      code,
      title: `${t('حلقة', 'Episode')} ${nextNum}`,
      status: 'كتابة',
    };
    onEpisodesChange([...episodes, item]);
    setSelectedEpId(item.id);
  };

  const updateEpisode = (id: string, patch: Partial<EpisodeItem>) => {
    if (!onEpisodesChange) return;
    onEpisodesChange(episodes.map((ep) => (ep.id === id ? { ...ep, ...patch } : ep)));
  };

  const deleteEpisode = (id: string) => {
    if (!onEpisodesChange) return;
    if (!window.confirm(t('حذف هذه الحلقة؟ ستبقى المشاهد بدون حذف.', 'Delete this episode? Scenes will remain unlinked.'))) return;
    onEpisodesChange(episodes.filter((ep) => ep.id !== id));
    if (selectedEpId === id) setSelectedEpId('all');
  };

  const addScene = (asHook = false) => {
    const item: SceneItem = {
      id: uid('scene'),
      episodeId: isSeries && selectedEpId !== 'all' ? selectedEpId : episodes[0]?.id,
      title: asHook ? 'افتتاحية خاطفة (Hook)' : `مشهد جديد ${scenes.length + 1}`,
      tag: asHook ? 'هووك (Hook)' : 'مشهد عادي',
      setting: 'داخلي',
      timeOfDay: 'ليل',
      location: '',
      lighting: '',
      summary: '',
      action: '',
      dialogue: '',
      props: [],
      characterIds: [],
    };
    onChange(asHook ? [item, ...scenes] : [...scenes, item]);
    setExpandedId(item.id);
  };

  const updateScene = (id: string, patch: Partial<SceneItem>) => {
    onChange(scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveScene = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    onChange(copy);
  };

  const deleteScene = (id: string) => {
    onChange(scenes.filter((s) => s.id !== id));
  };

  const toggleCharacter = (scene: SceneItem, charId: string) => {
    const exists = scene.characterIds.includes(charId);
    const next = exists
      ? scene.characterIds.filter((id) => id !== charId)
      : [...scene.characterIds, charId];
    updateScene(scene.id, { characterIds: next });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <ScrollText className="w-6 h-6 text-studio-yellow" />
            تفكيك المشاهد والحركة (Scene Breakdown)
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            رتب المشاهد وميّز مشهد الافتتاحية (Hook) أو الذروة أو الخاتمة لتظهر بوضوح في الستوري بورد والـ Animatic.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button data-edit
            onClick={() => addScene(true)}
            className="px-3.5 py-2 rounded-lg border border-orange-400/50 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10 text-sm font-semibold flex items-center gap-1.5 transition"
          >
            <Flame className="w-4 h-4" />
            إضافة هووك
          </button>
          <button data-edit
            onClick={() => addScene(false)}
            className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-sm font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            إضافة مشهد
          </button>
          <button
            onClick={onNext}
            className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center gap-1.5 transition"
          >
            <Clapperboard className="w-4 h-4" />
            تحويل إلى ستوري بورد ←
          </button>
        </div>
      </div>

      {/* Series Episodes Bar */}
      {isSeries && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-400">
              <Tv className="w-4 h-4" />
              {t('الحلقات (Episodes)', 'Episodes')} ({episodes.length})
            </div>
            <button data-edit
              type="button"
              onClick={addEpisode}
              className="px-3 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('حلقة جديدة', 'New Episode')}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedEpId('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                selectedEpId === 'all'
                  ? 'bg-sky-400 text-zinc-950 border-sky-400'
                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-sky-400'
              }`}
            >
              {t(`كل الحلقات (${scenes.length})`, `All Episodes (${scenes.length})`)}
            </button>
            {episodes.map((ep) => {
              const count = scenes.filter((s) => s.episodeId === ep.id).length;
              const active = selectedEpId === ep.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => setSelectedEpId(ep.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-studio-yellow text-zinc-950 border-studio-yellow'
                      : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-studio-yellow'
                  }`}
                >
                  <span className="font-mono">{ep.code}</span>
                  <span>·</span>
                  <span>{ep.title}</span>
                  <span className="opacity-70">({count})</span>
                </button>
              );
            })}
          </div>

          {selectedEpId !== 'all' && (() => {
            const ep = episodes.find((e) => e.id === selectedEpId);
            if (!ep) return null;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-sky-500/20">
                <input
                  dir="ltr"
                  value={ep.code}
                  onChange={(e) => updateEpisode(ep.id, { code: e.target.value })}
                  className="sm:col-span-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-mono"
                />
                <input
                  value={ep.title}
                  onChange={(e) => updateEpisode(ep.id, { title: e.target.value })}
                  placeholder={t('عنوان الحلقة', 'Episode title')}
                  className="sm:col-span-6 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
                />
                <select
                  value={ep.status}
                  onChange={(e) => updateEpisode(ep.id, { status: e.target.value as EpisodeStatus })}
                  className="sm:col-span-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="كتابة">{t('كتابة', 'Writing')}</option>
                  <option value="ستوري بورد">{t('ستوري بورد', 'Storyboard')}</option>
                  <option value="قيد الإنتاج">{t('قيد الإنتاج', 'In Production')}</option>
                  <option value="مكتمل">{t('مكتمل', 'Done')}</option>
                </select>
                <button data-edit
                  type="button"
                  onClick={() => deleteEpisode(ep.id)}
                  className="sm:col-span-1 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 flex items-center justify-center py-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })()}
        </div>
      )}

      <div className="space-y-4">
        {visibleScenes.map((scene, idx) => {
          const isOpen = expandedId === scene.id;
          const sceneTag: SceneTag = scene.tag ?? 'مشهد عادي';
          const isHook = sceneTag === 'هووك (Hook)';
          return (
            <div
              key={scene.id}
              className={`rounded-xl border bg-white dark:bg-studio-surface overflow-hidden transition ${
                isHook
                  ? 'border-orange-400/60 dark:border-orange-500/50'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {/* Scene Header */}
              <div
                onClick={() => setExpandedId(isOpen ? null : scene.id)}
                className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-bold tracking-wider px-2.5 py-1 rounded-md bg-studio-yellow/15 text-amber-700 dark:text-studio-yellow shrink-0">
                    {isHook ? 'HOOK' : `مشهد ${idx + 1}`}
                  </span>
                  {sceneTag !== 'مشهد عادي' && (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${tagBadgeClasses(sceneTag)}`}
                    >
                      {isHook && <Flame className="w-3 h-3" />}
                      {sceneTag}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-base truncate">{scene.title}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {scene.setting} · {scene.timeOfDay}{' '}
                      {scene.location ? `— ${scene.location}` : ''}
                    </div>
                  </div>
                </div>

                <div data-edit className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    title="تحريك لأعلى"
                    disabled={idx === 0}
                    onClick={() => moveScene(idx, -1)}
                    className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    title="تحريك لأسفل"
                    disabled={idx === scenes.length - 1}
                    onClick={() => moveScene(idx, 1)}
                    className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    title="حذف المشهد"
                    onClick={() => deleteScene(scene.id)}
                    className="p-1.5 rounded hover:bg-red-500/15 text-zinc-400 hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Collapsed preview */}
              {!isOpen && scene.summary && (
                <div className="px-5 pb-4 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-2">
                  {scene.summary}
                </div>
              )}

              {/* Expanded editor */}
              {isOpen && (
                <div className="px-5 pb-5 pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    <div className="md:col-span-2 space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">عنوان المشهد</label>
                      <input
                        value={scene.title}
                        onChange={(e) => updateScene(scene.id, { title: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">نوع المشهد</label>
                      <select
                        value={sceneTag}
                        onChange={(e) =>
                          updateScene(scene.id, { tag: e.target.value as SceneTag })
                        }
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      >
                        {SCENE_TAGS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">داخلي / خارجي</label>
                      <select
                        value={scene.setting}
                        onChange={(e) =>
                          updateScene(scene.id, { setting: e.target.value as SettingType })
                        }
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      >
                        <option value="داخلي">داخلي (INT)</option>
                        <option value="خارجي">خارجي (EXT)</option>
                        <option value="داخلي/خارجي">داخلي/خارجي</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">الوقت</label>
                      <select
                        value={scene.timeOfDay}
                        onChange={(e) =>
                          updateScene(scene.id, { timeOfDay: e.target.value as TimeOfDay })
                        }
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      >
                        <option value="نهار">نهار</option>
                        <option value="ليل">ليل</option>
                        <option value="مغيب">مغيب</option>
                        <option value="فجر">فجر</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {isSeries && episodes.length > 0 && (
                      <div className="md:col-span-2 space-y-1">
                        <label className="text-xs text-sky-400 font-semibold">
                          {t('الحلقة التابعة', 'Episode')}
                        </label>
                        <select
                          value={scene.episodeId ?? ''}
                          onChange={(e) =>
                            updateScene(scene.id, { episodeId: e.target.value || undefined })
                          }
                          className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                        >
                          <option value="">{t('غير مرتبط بحلقة', 'Unassigned')}</option>
                          {episodes.map((ep) => (
                            <option key={ep.id} value={ep.id}>
                              {ep.code} — {ep.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">الموقع</label>
                      <input
                        value={scene.location}
                        onChange={(e) => updateScene(scene.id, { location: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">الإضاءة والجو العام</label>
                      <input
                        value={scene.lighting}
                        onChange={(e) => updateScene(scene.id, { lighting: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-zinc-500 dark:text-zinc-400">وصف المشهد</label>
                    <textarea
                      rows={3}
                      value={scene.summary}
                      onChange={(e) => updateScene(scene.id, { summary: e.target.value })}
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-sm leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">
                        الحركة والأكشن (Blocking / Action)
                      </label>
                      <textarea
                        rows={3}
                        value={scene.action}
                        onChange={(e) => updateScene(scene.id, { action: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-sm leading-relaxed"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-500 dark:text-zinc-400">الحوار</label>
                      <textarea
                        rows={3}
                        value={scene.dialogue}
                        onChange={(e) => updateScene(scene.id, { dialogue: e.target.value })}
                        className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-sm leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Props */}
                  <div className="space-y-1">
                    <label className="text-xs text-zinc-500 dark:text-zinc-400">
                      الإكسسوارات المطلوبة (افصل بينها بفاصلة)
                    </label>
                    <input
                      value={scene.props.join('، ')}
                      onChange={(e) =>
                        updateScene(scene.id, {
                          props: e.target.value
                            .split(/[،,]/)
                            .map((p) => p.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                    />
                  </div>

                  {/* Characters in scene */}
                  <div className="space-y-2">
                    <label className="text-xs text-zinc-500 dark:text-zinc-400">
                      الشخصيات المشاركة في المشهد
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {characters.map((char) => {
                        const active = scene.characterIds.includes(char.id);
                        return (
                          <button data-lock
                            key={char.id}
                            type="button"
                            onClick={() => toggleCharacter(scene, char.id)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                              active
                                ? 'border-transparent text-zinc-950'
                                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                            }`}
                            style={active ? { backgroundColor: char.color } : undefined}
                          >
                            {char.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

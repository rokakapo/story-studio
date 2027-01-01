import React, { useEffect, useState } from 'react';
import { Bell, Copy } from 'lucide-react';
import { ActivityEntry, fetchProjectActivity } from '../lib/api';
import { SyncConflict } from '../types';
import { useI18n } from '../lib/i18n';

interface Props {
  workerUrl: string;
  token?: string;
  userId?: string;
  projectId: string;
  refreshKey: unknown;
  conflicts: SyncConflict[];
}

const KINDS: Record<string, [string, string]> = {
  project: ['المشروع', 'project'],
  idea: ['الفكرة', 'idea'],
  episode: ['حلقة', 'episode'],
  character: ['شخصية', 'character'],
  scene: ['مشهد', 'scene'],
  shot: ['لقطة', 'shot'],
  file: ['ملف', 'file'],
  prompt: ['برومبت', 'prompt'],
  member: ['عضو', 'member'],
};
const VERBS: Record<string, [string, string]> = {
  add: ['أضاف', 'added'],
  edit: ['عدّل', 'edited'],
  delete: ['حذف', 'deleted'],
};
const FIELDS: Record<string, string> = {
  title: 'العنوان',
  name: 'الاسم',
  description: 'الوصف',
  imageDataUrl: 'الصورة',
  status: 'الحالة',
  durationSec: 'المدة',
  shotType: 'نوع اللقطة',
  cameraMovement: 'حركة الكاميرا',
  audioNote: 'ملاحظة الصوت',
  summary: 'الملخص',
  action: 'الحركة',
  dialogue: 'الحوار',
  sheet: 'شيت الشخصية',
  text: 'النص',
  refs: 'الريفرنس',
};

export const ActivityBell: React.FC<Props> = ({
  workerUrl,
  token,
  userId,
  projectId,
  refreshKey,
  conflicts,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [error, setError] = useState(false);
  const seenKey = `story-studio-seen-${projectId}`;
  const [seen, setSeen] = useState(() => localStorage.getItem(seenKey) ?? '');
  const mine = conflicts.filter((c) => c.projectId === projectId);

  useEffect(() => setSeen(localStorage.getItem(seenKey) ?? ''), [seenKey]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const load = () =>
      fetchProjectActivity(workerUrl, token, projectId)
        .then((list) => {
          if (!alive) return;
          setItems(list);
          setError(false);
        })
        .catch(() => alive && setError(true));
    const timer = window.setTimeout(load, 800);
    const poll = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [workerUrl, token, projectId, refreshKey]);

  const unread =
    items.filter((i) => i.userId !== userId && i.at > seen).length +
    mine.filter((c) => c.at > seen).length;

  const toggle = () => {
    if (open) {
      const now = new Date().toISOString();
      localStorage.setItem(seenKey, now);
      setSeen(now);
    }
    setOpen(!open);
  };

  const time = (at: string) =>
    new Date(at).toLocaleString(t('ar-EG', 'en-GB'), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="relative">
      <button
        onClick={toggle}
        className="relative p-2 rounded-lg border border-zinc-300 dark:border-zinc-700"
        title={t('سجل النشاط', 'Activity')}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 mt-2 z-40 w-96 max-h-[70vh] overflow-y-auto studio-scrollbar rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl text-sm">
          <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 font-semibold">
            {t('سجل النشاط', 'Activity')}
          </div>
          {mine.map((c) => (
            <div key={c.id} className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-amber-500/10">
              <div className="font-semibold text-amber-600 dark:text-amber-300">
                {t('تعارض', 'Conflict')}: {c.label} · {FIELDS[c.field] ?? c.field}
              </div>
              <div className="text-xs text-zinc-500">
                {t('احتفظنا بنسخة السيرفر. نسختك:', 'The saved version was kept. Yours:')}
              </div>
              <div dir="auto" className="text-xs line-clamp-3">{c.mine}</div>
              <button
                onClick={() => void navigator.clipboard.writeText(c.mine)}
                className="mt-1 text-xs flex items-center gap-1 underline"
              >
                <Copy className="w-3 h-3" />
                {t('نسخ', 'Copy')}
              </button>
            </div>
          ))}
          {items.map((i) => {
            const [kind, verb] = i.action.split('.');
            return (
              <div key={i.entryId} className="px-4 py-2 border-b border-zinc-100 dark:border-zinc-900">
                <div>
                  <b>{i.userName}</b> {t(VERBS[verb]?.[0] ?? verb, VERBS[verb]?.[1] ?? verb)}{' '}
                  {t(KINDS[kind]?.[0] ?? kind, KINDS[kind]?.[1] ?? kind)} {i.name && <>«{i.name}»</>}
                </div>
                <div className="text-xs text-zinc-500">
                  {time(i.at)}
                  {i.fields?.length ? ` · ${i.fields.map((f) => t(FIELDS[f] ?? f, f)).join('، ')}` : ''}
                  {i.source === 'mcp' ? ' · MCP' : ''}
                </div>
              </div>
            );
          })}
          {items.length === 0 && (
            <div className="px-4 py-6 text-center text-zinc-500">
              {error ? t('تعذر تحميل السجل', 'Could not load activity') : t('لا يوجد نشاط بعد', 'No activity yet')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

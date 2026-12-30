import React, { useEffect, useState } from 'react';
import { Film, Lock, ShieldCheck, User, X } from 'lucide-react';
import { AuthSession } from '../types';
import { acceptInvitation, InvitationPreview, previewInvitation } from '../lib/api';

const ROLE_LABELS_AR: Record<string, string> = {
  owner: 'مالك المشروع',
  director: 'مخرج',
  producer: 'منتج',
  creative_director: 'مخرج إبداعي',
  writer: 'كاتب سيناريو',
  prompt_engineer: 'مهندس أوامر (AI Prompts)',
  character_designer: 'مصمم شخصيات',
  storyboard_artist: 'رسام ستوري بورد',
  concept_artist: 'مصمم مفاهيم (Concept Artist)',
  cinematographer: 'مدير تصوير',
  ai_video_artist: 'فنان فيديو بالذكاء الاصطناعي',
  motion_graphics: 'موشن جرافيك',
  vfx_artist: 'مؤثرات بصرية (VFX)',
  colorist: 'مصحح ألوان (Colorist)',
  editor: 'مونتير',
  sound_designer: 'مصمم صوت ومؤثرات',
  voice_artist: 'تعليق صوتي (Voice / AI)',
  viewer: 'مشاهد',
};

interface InviteAcceptModalProps {
  workerUrl: string;
  inviteToken: string;
  onAccepted: (session: AuthSession, projectId: string) => void;
  onClose: () => void;
}

export const InviteAcceptModal: React.FC<InviteAcceptModalProps> = ({
  workerUrl,
  inviteToken,
  onAccepted,
  onClose,
}) => {
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    previewInvitation(workerUrl, inviteToken)
      .then((inv) => {
        if (cancelled) return;
        setPreview(inv);
        setName(inv.name);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'تعذر قراءة رابط الدعوة');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workerUrl, inviteToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين');
      return;
    }

    setSubmitting(true);
    try {
      const res = await acceptInvitation(workerUrl, {
        token: inviteToken,
        name: name.trim(),
        password,
      });
      onAccepted(
        { user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken },
        res.projectId
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تفعيل الدعوة');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-studio-yellow text-zinc-950 flex items-center justify-center">
              <Film className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base">تأكيد الدعوة والانضمام للمشروع</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-zinc-400">
            جاري التحقق من رابط الدعوة...
          </div>
        ) : !preview ? (
          <div className="p-6 space-y-4 text-center">
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
              {error || 'رابط الدعوة غير صالح أو منتهي الصلاحية.'}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold"
            >
              إغلاق
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="rounded-xl border border-studio-yellow/30 bg-studio-yellow/10 p-3.5 space-y-1">
              <div className="text-xs text-zinc-300">تمت دعوتك للمشاركة في مشروع:</div>
              <div className="font-bold text-base text-studio-yellow">{preview.projectTitle}</div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-black/40 text-zinc-200 mt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                الدور: {ROLE_LABELS_AR[preview.role] ?? preview.role}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-300">الاسم الكامل (تأكيد أو تعديل)</label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-9 pl-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-400">البريد الإلكتروني</label>
              <input
                dir="ltr"
                readOnly
                value={preview.email}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm text-zinc-400 cursor-not-allowed"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-300">تعيين كلمة المرور الخاصة بك</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  required
                  dir="ltr"
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-9 pl-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-300">تأكيد كلمة المرور</label>
              <input
                required
                dir="ltr"
                type="password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد كتابة كلمة المرور"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover disabled:opacity-50 text-zinc-950 font-bold text-sm transition"
            >
              {submitting ? 'جاري تفعيل حسابك...' : 'تأكيد البيانات والدخول للمشروع'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

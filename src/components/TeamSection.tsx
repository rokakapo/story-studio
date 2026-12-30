import React, { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users2,
} from 'lucide-react';
import { AuthSession, FilmProject, TeamMember, TeamRole } from '../types';
import { uid } from '../lib/storage';
import { createProjectInvitation, syncProjectToCloud } from '../lib/api';

interface TeamSectionProps {
  project: FilmProject;
  team: TeamMember[];
  auth?: AuthSession | null;
  workerUrl: string;
  onChange: (next: TeamMember[]) => void;
  onRequireAuth?: () => void;
}

const ROLE_GROUPS: Array<{ label: string; roles: TeamRole[] }> = [
  {
    label: 'القيادة والإدارة',
    roles: ['مخرج', 'منتج', 'مخرج إبداعي'],
  },
  {
    label: 'القصة والتصميم البصري',
    roles: [
      'كاتب سيناريو',
      'مهندس أوامر (AI Prompts)',
      'مصمم شخصيات',
      'رسام ستوري بورد',
      'مصمم مفاهيم (Concept Artist)',
    ],
  },
  {
    label: 'التصوير والتوليد والموشن',
    roles: [
      'مدير تصوير',
      'فنان فيديو بالذكاء الاصطناعي',
      'موشن جرافيك',
      'مؤثرات بصرية (VFX)',
      'مصحح ألوان (Colorist)',
    ],
  },
  {
    label: 'الصوت والمونتاج والمراجعة',
    roles: ['مونتير', 'مصمم صوت ومؤثرات', 'تعليق صوتي (Voice / AI)', 'مشاهد'],
  },
];

const ROLE_TO_API: Record<TeamRole, string> = {
  مخرج: 'director',
  منتج: 'producer',
  'مخرج إبداعي': 'creative_director',
  'كاتب سيناريو': 'writer',
  'مهندس أوامر (AI Prompts)': 'prompt_engineer',
  'مصمم شخصيات': 'character_designer',
  'رسام ستوري بورد': 'storyboard_artist',
  'مصمم مفاهيم (Concept Artist)': 'concept_artist',
  'مدير تصوير': 'cinematographer',
  'فنان فيديو بالذكاء الاصطناعي': 'ai_video_artist',
  'موشن جرافيك': 'motion_graphics',
  'مؤثرات بصرية (VFX)': 'vfx_artist',
  'مصحح ألوان (Colorist)': 'colorist',
  مونتير: 'editor',
  'مصمم صوت ومؤثرات': 'sound_designer',
  'تعليق صوتي (Voice / AI)': 'voice_artist',
  مشاهد: 'viewer',
};

const ROLE_PERMISSIONS: Record<TeamRole, string> = {
  مخرج: 'تحكم كامل في المشروع والملفات والفريق',
  منتج: 'إدارة الملفات والجداول وصلاحيات الفريق',
  'مخرج إبداعي': 'توجيه الهوية البصرية والموافقة على الكوادر والمواد',
  'كاتب سيناريو': 'تعديل الفكرة والهووك والشخصيات والمشاهد والحوار',
  'مهندس أوامر (AI Prompts)': 'كتابة وتطوير أوامر التوليد للمشاهد والشخصيات واللقطات',
  'مصمم شخصيات': 'إدارة الكاركتر شيت وتفاصيل الزوايا والألوان والخامات',
  'رسام ستوري بورد': 'رفع وتعديل إطارات الستوري بورد',
  'مصمم مفاهيم (Concept Artist)': 'بناء لوحات الإلهام والمواقع والأسلوب البصري',
  'مدير تصوير': 'تعديل العدسات والإضاءة وحركة الكاميرا وقائمة اللقطات',
  'فنان فيديو بالذكاء الاصطناعي': 'توليد ورفع لقطات الفيديو التجريبية والنهائية للستوري بورد',
  'موشن جرافيك': 'إضافة العناصر المتحركة، العناوين، والانتقالات البصرية',
  'مؤثرات بصرية (VFX)': 'تعديل ورفع لقطات الدمج والمؤثرات البصرية',
  'مصحح ألوان (Colorist)': 'ضبط لوحات الألوان والمراجع اللونية للمشاهد',
  مونتير: 'عرض المشاهد وترتيب الإيقاع ومعاينة Animatic',
  'مصمم صوت ومؤثرات': 'رفع وإدارة المؤثرات الصوتية والموسيقى وربطها بالمشاهد',
  'تعليق صوتي (Voice / AI)': 'رفع ملفات الحوار والتعليق الصوتي للشخصيات والمشاهد',
  مشاهد: 'قراءة فقط ومعاينة المشروع',
};

const COLORS = ['#f5e01d', '#38bdf8', '#4ade80', '#fb7185', '#a78bfa', '#fb923c'];

export const TeamSection: React.FC<TeamSectionProps> = ({
  project,
  team,
  auth,
  workerUrl,
  onChange,
  onRequireAuth,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('رسام ستوري بورد');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [latestInvite, setLatestInvite] = useState<{ name: string; url: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail) return;
    setError('');

    if (!auth) {
      onRequireAuth?.();
      setError('يرجى تسجيل الدخول أولاً لإنشاء رابط دعوة سحابي.');
      return;
    }

    setCreating(true);
    try {
      // Ensure project exists on the cloud before generating an invitation referencing it
      await syncProjectToCloud(workerUrl, auth.accessToken, project);
      const res = await createProjectInvitation(workerUrl, auth.accessToken, project.id, {
        name: cleanName,
        email: cleanEmail,
        role: ROLE_TO_API[role],
      });

      const member: TeamMember = {
        id: uid('tm'),
        name: cleanName,
        email: cleanEmail,
        role,
        status: 'مدعو',
        color: COLORS[team.length % COLORS.length],
        permissions: ROLE_PERMISSIONS[role],
        inviteUrl: res.inviteUrl,
      };
      onChange([...team, member]);
      setLatestInvite({ name: cleanName, url: res.inviteUrl });
      setName('');
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء رابط الدعوة');
    } finally {
      setCreating(false);
    }
  };

  const updateRole = (id: string, nextRole: TeamRole) => {
    onChange(
      team.map((m) =>
        m.id === id ? { ...m, role: nextRole, permissions: ROLE_PERMISSIONS[nextRole] } : m
      )
    );
  };

  const removeMember = (id: string) => {
    onChange(team.filter((m) => m.id !== id));
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Users2 className="w-6 h-6 text-studio-yellow" />
          فريق العمل والصلاحيات
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          أضف بيانات العضو (الاسم، البريد، الدور) وسيتم إنشاء <strong>رابط دعوة خاص</strong> يضبط
          من خلاله كلمة المرور الخاصة به ويدخل مباشرة للمشروع.
        </p>
      </div>

      {/* Invite form */}
      <form
        onSubmit={invite}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="الاسم الكامل"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
          />
          <input
            required
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as TeamRole)}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
          >
            {ROLE_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.roles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover disabled:opacity-50 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-1.5 py-2"
          >
            <UserPlus className="w-4 h-4" />
            {creating ? 'جاري الإنشاء...' : 'إضافة وإنشاء رابط الدعوة'}
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        {latestInvite && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <Link2 className="w-4 h-4" />
              تم إنشاء رابط الدعوة لـ {latestInvite.name} (صالح لمدة 7 أيام):
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                dir="ltr"
                value={latestInvite.url}
                className="flex-1 min-w-[220px] rounded-lg border border-emerald-500/30 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-200"
              />
              <button
                type="button"
                onClick={() => copyText(latestInvite.url, 'latest')}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition"
              >
                {copiedId === 'latest' ? (
                  <>
                    <Check className="w-4 h-4" />
                    تم النسخ!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    نسخ رابط الدعوة
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Roster */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface divide-y divide-zinc-200 dark:divide-zinc-800">
        {team.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            لم يتم إضافة أعضاء لفريق العمل بعد. أضف أول عضو من النموذج بالأعلى.
          </div>
        ) : (
          team.map((member) => (
            <div
              key={member.id}
              className="p-4 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-zinc-950 shrink-0"
                  style={{ backgroundColor: member.color }}
                >
                  {member.name.slice(0, 1)}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <span>{member.name}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        member.status === 'نشط'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {member.status}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">{member.email}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-studio-yellow" />
                    {member.permissions}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {member.inviteUrl && (
                  <button
                    type="button"
                    onClick={() => copyText(member.inviteUrl!, member.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold flex items-center gap-1.5"
                  >
                    {copiedId === member.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        تم النسخ
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        نسخ رابط الدعوة
                      </>
                    )}
                  </button>
                )}

                <select
                  value={member.role}
                  onChange={(e) => updateRole(member.id, e.target.value as TeamRole)}
                  className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs"
                >
                  {ROLE_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button
                  onClick={() => removeMember(member.id)}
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

import React, { useState } from 'react';
import { ShieldCheck, Trash2, UserPlus, Users2 } from 'lucide-react';
import { TeamMember, TeamRole } from '../types';
import { uid } from '../lib/storage';

interface TeamSectionProps {
  team: TeamMember[];
  onChange: (next: TeamMember[]) => void;
}

const ROLES: TeamRole[] = [
  'مخرج',
  'كاتب سيناريو',
  'منتج',
  'مدير تصوير',
  'رسام ستوري بورد',
  'مونتير',
  'مشاهد',
];

const ROLE_PERMISSIONS: Record<TeamRole, string> = {
  مخرج: 'تحكم كامل في المشروع والملفات والفريق',
  'كاتب سيناريو': 'تعديل الفكرة والشخصيات والمشاهد والحوار',
  منتج: 'إدارة الملفات والجداول وصلاحيات الفريق',
  'مدير تصوير': 'تعديل العدسات وحركة الكاميرا وقائمة اللقطات',
  'رسام ستوري بورد': 'رفع وتعديل إطارات الستوري بورد',
  مونتير: 'عرض المشاهد وتصدير معاينة Animatic',
  مشاهد: 'قراءة فقط وإضافة تعليقات',
};

const COLORS = ['#f5e01d', '#38bdf8', '#4ade80', '#fb7185', '#a78bfa', '#fb923c'];

export const TeamSection: React.FC<TeamSectionProps> = ({ team, onChange }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('رسام ستوري بورد');

  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    const member: TeamMember = {
      id: uid('tm'),
      name: name.trim(),
      email: email.trim(),
      role,
      status: 'مدعو',
      color: COLORS[team.length % COLORS.length],
      permissions: ROLE_PERMISSIONS[role],
    };
    onChange([...team, member]);
    setName('');
    setEmail('');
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
          أدر أعضاء المشروع وأدوارهم الإنتاجية تمهيداً لمزامنة النسخ عبر تطبيقات الديسكتوب و Cloudflare.
        </p>
      </div>

      {/* Invite form */}
      <form
        onSubmit={invite}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 grid grid-cols-1 md:grid-cols-4 gap-3"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="الاسم الكامل"
          className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="البريد الإلكتروني"
          className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as TeamRole)}
          className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm flex items-center justify-center gap-1.5 py-2"
        >
          <UserPlus className="w-4 h-4" />
          إضافة للطاقم
        </button>
      </form>

      {/* Roster */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface divide-y divide-zinc-200 dark:divide-zinc-800">
        {team.map((member) => (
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
                        : 'bg-zinc-700 text-zinc-300'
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

            <div className="flex items-center gap-2">
              <select
                value={member.role}
                onChange={(e) => updateRole(member.id, e.target.value as TeamRole)}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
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
        ))}
      </div>
    </div>
  );
};

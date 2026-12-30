import React, { useState } from 'react';
import { Lock, LogOut, ShieldCheck, User, X } from 'lucide-react';
import { AuthSession } from '../types';
import { loginCloud, logoutCloud, registerCloud } from '../lib/api';
import { LangToggle, useI18n } from '../lib/i18n';

interface AuthModalProps {
  workerUrl: string;
  session: AuthSession | null | undefined;
  onSessionChange: (next: AuthSession | null) => void;
  onClose: () => void;
  closable?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  workerUrl,
  session,
  onSessionChange,
  onClose,
  closable = true,
}) => {
  const { t, isRTL } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const next =
        mode === 'login'
          ? await loginCloud(workerUrl, email, password)
          : await registerCloud(workerUrl, name, email, password);
      onSessionChange(next);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('تعذر الاتصال بالخادم', 'Unable to reach server')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (session?.refreshToken) {
      await logoutCloud(workerUrl, session.refreshToken);
    }
    onSessionChange(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
          <h3 className="font-bold flex items-center gap-2 text-base">
            <Lock className="w-4 h-4 text-studio-yellow shrink-0" />
            {session
              ? t('حسابك وصلاحياتك السحابية', 'Your Account & Access')
              : t('تسجيل الدخول إلى ستوري ستوديو', 'Sign In to Story Studio')}
          </h3>
          <div className="flex items-center gap-2">
            <LangToggle className="text-zinc-200 border-zinc-700" />
            {closable && (
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {session ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-studio-yellow text-zinc-950 font-bold text-lg flex items-center justify-center shrink-0">
                {session.user.name.slice(0, 1)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold truncate">{session.user.name}</div>
                <div className="text-xs text-zinc-400 truncate">{session.user.email}</div>
                <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {session.user.systemRole === 'owner'
                    ? t('مالك النظام (Owner)', 'System Owner')
                    : t('عضو فريق (Member)', 'Team Member')}
                </div>
              </div>
            </div>

            <div className="text-xs text-zinc-400 leading-relaxed">
              {t(
                'حسابك متصل بأمان. يمكنك الآن مزامنة مشاريعك وضبط أدوار فريق العمل لكل فيلم.',
                'Your account is securely connected. You can sync projects and manage team roles across devices.'
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 py-2.5 rounded-lg border border-red-500/40 text-red-400 hover:bg-red-500/10 text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" />
                {t('تسجيل الخروج', 'Sign Out')}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-sm font-semibold"
              >
                {t('إغلاق', 'Close')}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {/* Switcher */}
            <div className="grid grid-cols-2 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition ${
                  mode === 'login' ? 'bg-studio-yellow text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('تسجيل الدخول', 'Sign In')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-1.5 rounded-md text-xs font-semibold transition ${
                  mode === 'register' ? 'bg-studio-yellow text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t('حساب جديد', 'Create Account')}
              </button>
            </div>

            {mode === 'register' && (
              <div className="space-y-1">
                <label className="text-xs text-zinc-300">{t('الاسم الكامل', 'Full Name')}</label>
                <div className="relative">
                  <User
                    className={`w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 ${
                      isRTL ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('مثال: سامح المنصوري', 'e.g. Alex Morgan')}
                    className={`w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 text-sm focus:outline-none focus:border-studio-yellow ${
                      isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs text-zinc-300">{t('البريد الإلكتروني', 'Email')}</label>
              <input
                required
                dir="ltr"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@studio.com"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-300">{t('كلمة المرور', 'Password')}</label>
              <input
                required
                dir="ltr"
                type="password"
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'register' ? t('8 أحرف على الأقل', 'At least 8 characters') : '••••••••'
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
              />
            </div>

            {mode === 'register' && (
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                {t(
                  'أول حساب يُسجّل على الخادم يحصل تلقائياً على صلاحية مالك النظام (Owner).',
                  'The first account registered on the server automatically becomes the System Owner.'
                )}
              </p>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover disabled:opacity-50 text-zinc-950 font-semibold text-sm transition"
            >
              {loading
                ? t('جاري الاتصال...', 'Connecting...')
                : mode === 'login'
                  ? t('دخول آمن', 'Sign In')
                  : t('إنشاء الحساب', 'Create Account')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { UpdateStatusPayload } from '../types';
import { useI18n } from '../lib/i18n';

/**
 * Consent-based Desktop update prompt.
 * Never downloads or installs without explicit user confirmation.
 */
export const UpdateBanner: React.FC = () => {
  const { t, isRTL } = useI18n();
  const [status, setStatus] = useState<UpdateStatusPayload | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const api = window.studioAPI;
    if (!api?.onUpdateStatus) return;
    return api.onUpdateStatus((next) => {
      if (next.state === 'error') return;
      setStatus(next);
      setDismissed(false);
    });
  }, []);

  if (!status || dismissed) return null;

  const handleApproveDownload = () => {
    setStatus({ state: 'downloading', version: status.version, percent: 0 });
    void window.studioAPI?.downloadUpdate?.();
  };

  const handleInstallNow = () => {
    void window.studioAPI?.installUpdate?.();
  };

  return (
    <div
      className={`fixed bottom-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-700 bg-zinc-950/95 backdrop-blur text-zinc-100 shadow-2xl p-4 space-y-3 ${
        isRTL ? 'left-4' : 'right-4'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-sm font-bold flex items-center gap-1.5 text-studio-yellow">
            {status.state === 'downloaded' ? (
              <RefreshCw className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {status.state === 'available' &&
              t(`يتوفر تحديث جديد ${status.version ?? ''}`, `New update available ${status.version ?? ''}`)}
            {status.state === 'downloading' &&
              t('جاري تحميل التحديث في الخلفية...', 'Downloading update in background...')}
            {status.state === 'downloaded' &&
              t(`اكتمل تحميل التحديث ${status.version ?? ''}`, `Update downloaded ${status.version ?? ''}`)}
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            {status.state === 'available' &&
              t(
                'لن يتم تحميل أي ملفات إلا بعد موافقتك. مشاريعك وبياناتك محفوظة بالكامل.',
                'Nothing downloads without your approval. All your projects stay safe.'
              )}
            {status.state === 'downloading' &&
              t(
                `يمكنك متابعة عملك بشكل طبيعي أثناء التحميل (${status.percent ?? 0}%).`,
                `Keep working normally while downloading (${status.percent ?? 0}%).`
              )}
            {status.state === 'downloaded' &&
              t(
                'اضغط لإعادة تشغيل التطبيق وتثبيت الإصدار الجديد.',
                'Click to restart and install the new version.'
              )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          title={t('لاحقاً', 'Later')}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-500 hover:text-zinc-200 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {status.state === 'downloading' && (
        <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
          <div
            className="h-full bg-studio-yellow transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(2, status.percent ?? 0))}%` }}
          />
        </div>
      )}

      {status.state === 'available' && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleApproveDownload}
            className="flex-1 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-xs transition"
          >
            {t('موافقة وتحميل', 'Approve & Download')}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-semibold text-zinc-300 transition"
          >
            {t('لاحقاً', 'Later')}
          </button>
        </div>
      )}

      {status.state === 'downloaded' && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleInstallNow}
            className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs transition"
          >
            {t('إعادة التشغيل والتثبيت', 'Restart & Install')}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-3.5 py-2 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-semibold text-zinc-300 transition"
          >
            {t('لاحقاً', 'Later')}
          </button>
        </div>
      )}
    </div>
  );
};

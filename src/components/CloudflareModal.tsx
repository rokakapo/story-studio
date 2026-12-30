import React from 'react';
import { Cloud, ShieldAlert, X } from 'lucide-react';
import { CloudflareConfig } from '../types';

interface CloudflareModalProps {
  config: CloudflareConfig;
  onChange: (next: CloudflareConfig) => void;
  onClose: () => void;
}

export const CloudflareModal: React.FC<CloudflareModalProps> = ({
  config,
  onChange,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="font-bold flex items-center gap-2">
            <Cloud className="w-5 h-5 text-orange-400" />
            إعدادات مزامنة Cloudflare R2 + Workers
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-zinc-800 text-zinc-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 flex gap-2.5 text-xs text-orange-200 leading-relaxed">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-orange-400" />
            <p>
              لأمان الفريق، لا تضع مفاتيح Cloudflare R2 السرية داخل تطبيق الديسكتوب أبداً. يتصل التطبيق
              بـ <strong>Cloudflare Worker</strong> الذي يولّد روابط رفع/تحميل مؤقتة (Presigned URLs).
            </p>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-zinc-400">رابط Cloudflare Worker API</label>
            <input
              dir="ltr"
              value={config.workerUrl}
              onChange={(e) => onChange({ ...config, workerUrl: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-zinc-400">اسم الـ Bucket في R2</label>
            <input
              dir="ltr"
              value={config.bucketName}
              onChange={(e) => onChange({ ...config, bucketName: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={config.autoSync}
              onChange={(e) => onChange({ ...config, autoSync: e.target.checked })}
              className="w-4 h-4 accent-yellow-400"
            />
            <span className="text-sm">تفعيل المزامنة التلقائية عند الاتصال بالإنترنت</span>
          </label>
        </div>

        <div className="px-5 py-3 border-t border-zinc-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm"
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Check, Copy, Plug, RefreshCw, X } from 'lucide-react';
import { AgentIntegrationStatus } from '../types';
import { useI18n } from '../lib/i18n';

interface McpModalProps {
  onClose: () => void;
}

export const McpModal: React.FC<McpModalProps> = ({ onClose }) => {
  const { t } = useI18n();
  const [url, setUrl] = useState('http://127.0.0.1:47821/mcp');
  const [agents, setAgents] = useState<AgentIntegrationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const load = async (autoRegister = false) => {
    const api = window.studioAPI;
    if (!api?.getMcpInfo) return;
    setLoading(true);
    try {
      const res =
        autoRegister && api.autoRegisterMcp
          ? await api.autoRegisterMcp()
          : await api.getMcpInfo();
      setUrl(res.url);
      setAgents(res.agents);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const handleToggle = async (agent: AgentIntegrationStatus) => {
    if (!window.studioAPI?.toggleMcpAgent || !agent.installed) return;
    setLoading(true);
    try {
      const res = await window.studioAPI.toggleMcpAgent(agent.id, !agent.connected);
      setAgents(res.agents);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
          <h3 className="font-bold flex items-center gap-2 text-base">
            <Plug className="w-4 h-4 text-studio-yellow" />
            {t('تكاملات الذكاء الاصطناعي (MCP HTTP)', 'AI Integrations (MCP HTTP)')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-zinc-400 leading-relaxed">
            {t(
              'يضيف ستوري ستوديو رابط الـ MCP تلقائياً للأدوات المثبتة على جهازك فقط (ولا ينشئ ملفات لأي أداة غير مثبتة). أي تعديل يتم من خلالها ينعكس فوراً في التطبيق والويب.',
              'Story Studio automatically registers its local HTTP MCP only in agents installed on your machine (skipping non-installed ones cleanly).'
            )}
          </p>

          {/* Local endpoint */}
          <div className="flex items-center gap-2">
            <input
              readOnly
              dir="ltr"
              value={url}
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-200"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-studio-yellow text-xs font-semibold flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t('تم النسخ', 'Copied') : t('نسخ', 'Copy')}
            </button>
          </div>

          {/* Agents list */}
          <div className="rounded-xl border border-zinc-800 divide-y divide-zinc-800/90 bg-zinc-900/40">
            {agents.map((agent) => (
              <div key={agent.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-sm flex items-center gap-2">
                    <span>{agent.name}</span>
                    {!agent.installed ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
                        {t('غير مثبت', 'Not installed')}
                      </span>
                    ) : agent.connected ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                        {t('متصل تلقائياً', 'Connected')}
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                        {t('مفصول', 'Disconnected')}
                      </span>
                    )}
                  </div>
                  {agent.error && (
                    <div className="text-[11px] text-red-400 mt-0.5 truncate">{agent.error}</div>
                  )}
                </div>

                {agent.installed && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleToggle(agent)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 disabled:opacity-50 ${
                      agent.connected
                        ? 'border border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-400'
                        : 'bg-studio-yellow text-zinc-950 hover:bg-studio-yellow-hover'
                    }`}
                  >
                    {agent.connected ? t('فصل', 'Disconnect') : t('ربط', 'Connect')}
                  </button>
                )}
              </div>
            ))}

            {agents.length === 0 && (
              <div className="p-6 text-center text-xs text-zinc-500">
                {loading
                  ? t('جاري فحص الأدوات المثبتة...', 'Scanning installed agents...')
                  : t('متاح فقط داخل تطبيق سطح المكتب.', 'Available in the desktop app only.')}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={() => void load(true)}
              className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-studio-yellow text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-studio-yellow ${loading ? 'animate-spin' : ''}`} />
              {t('إعادة فحص وربط تلقائي', 'Re-scan & Auto-connect')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-xs font-bold"
            >
              {t('إغلاق', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

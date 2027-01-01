import React, { useState } from 'react';
import { Clapperboard, Flame, Plus, Sparkles, X } from 'lucide-react';
import { IdeaData } from '../types';

interface IdeaSectionProps {
  idea: IdeaData;
  onChange: (next: IdeaData) => void;
  onNext: () => void;
}

export const IdeaSection: React.FC<IdeaSectionProps> = ({ idea, onChange, onNext }) => {
  const [keyword, setKeyword] = useState('');

  const addKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyword.trim();
    if (!cleaned || idea.visualKeywords.includes(cleaned)) return;
    onChange({ ...idea, visualKeywords: [...idea.visualKeywords, cleaned] });
    setKeyword('');
  };

  const removeKeyword = (word: string) => {
    onChange({
      ...idea,
      visualKeywords: idea.visualKeywords.filter((w) => w !== word),
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-studio-yellow" />
            بناء الفكرة والرؤية البصرية
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            اضبط الفكرة الأساسية والنوع والنغمة الإخراجية قبل الانتقال للشخصيات وتفكيك المشاهد.
          </p>
        </div>
        <button
          onClick={onNext}
          className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-sm transition"
        >
          التالي: الشخصيات ←
        </button>
      </div>

      {/* Logline */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 space-y-2">
        <label className="block text-sm font-semibold">الفكرة المركّزة (Logline)</label>
        <textarea
          rows={3}
          value={idea.logline}
          onChange={(e) => onChange({ ...idea, logline: e.target.value })}
          placeholder="جملة أو جملتان تلخصان الصراع الرئيسي والبطل والرهان..."
          className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-sm leading-relaxed focus:outline-none focus:border-studio-yellow"
        />
      </div>

      {/* Hook */}
      <div className="rounded-xl border border-orange-400/40 bg-orange-500/5 dark:bg-orange-500/10 p-5 space-y-2">
        <label className="text-sm font-semibold flex items-center gap-1.5 text-orange-600 dark:text-orange-400">
          <Flame className="w-4 h-4" />
          الخطاف الافتتاحي (Hook — أول 3 إلى 15 ثانية)
        </label>
        <textarea
          rows={2}
          value={idea.hook ?? ''}
          onChange={(e) => onChange({ ...idea, hook: e.target.value })}
          placeholder="ما هي اللقطة أو اللحظة الخاطفة التي ستجذب المشاهد فوراً في البداية (Cold Open)؟"
          className="w-full rounded-lg border border-orange-300/60 dark:border-orange-500/30 bg-white dark:bg-zinc-950 p-3 text-sm leading-relaxed focus:outline-none focus:border-orange-400"
        />
      </div>

      {/* Metadata grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-2">
          <label className="block text-sm font-semibold">نوع الفيلم (Genre)</label>
          <input
            type="text"
            value={idea.genre}
            onChange={(e) => onChange({ ...idea, genre: e.target.value })}
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
          />
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-2">
          <label className="block text-sm font-semibold">المدة المتوقعة</label>
          <input
            type="text"
            value={idea.targetDuration}
            onChange={(e) => onChange({ ...idea, targetDuration: e.target.value })}
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
          />
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-2">
          <label className="block text-sm font-semibold">النغمة البصرية والدرامية (Tone)</label>
          <input
            type="text"
            value={idea.tone}
            onChange={(e) => onChange({ ...idea, tone: e.target.value })}
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
          />
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-2">
          <label className="block text-sm font-semibold flex items-center gap-1.5">
            <Clapperboard className="w-4 h-4 text-studio-yellow" />
            أبعاد الكادر (Aspect Ratio)
          </label>
          <select
            value={idea.aspectRatio}
            onChange={(e) =>
              onChange({ ...idea, aspectRatio: e.target.value as IdeaData['aspectRatio'] })
            }
            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
          >
            <option value="2.39:1">2.39:1 — سينمائي عريض (Anamorphic)</option>
            <option value="16:9">16:9 — قياسي (HD / YouTube)</option>
            <option value="4:3">4:3 — كلاسيكي فني</option>
            <option value="9:16">9:16 — عمودي (Reels / Shorts)</option>
          </select>
        </div>
      </div>

      {/* Synopsis */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 space-y-2">
        <label className="block text-sm font-semibold">الملخص الكامل للقصة (Synopsis)</label>
        <textarea
          rows={5}
          value={idea.synopsis}
          onChange={(e) => onChange({ ...idea, synopsis: e.target.value })}
          placeholder="اكتب مسار القصة من البداية حتى النهاية..."
          className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-3 text-sm leading-relaxed focus:outline-none focus:border-studio-yellow"
        />
      </div>

      {/* Visual keywords */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 space-y-3">
        <label className="block text-sm font-semibold">الكلمات المفتاحية للجو العام والمزاج البصري</label>
        <div className="flex flex-wrap gap-2">
          {idea.visualKeywords.map((word) => (
            <span
              key={word}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-medium"
            >
              {word}
              <button data-edit
                onClick={() => removeKeyword(word)}
                className="text-zinc-400 hover:text-red-400"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={addKeyword} className="flex gap-2">
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="مثال: ضباب، إضاءة دافئة، انعكاسات..."
            className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:border-studio-yellow"
          />
          <button data-edit
            type="submit"
            className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-sm font-semibold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            إضافة
          </button>
        </form>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Clapperboard, Plus, Sparkles, X } from 'lucide-react';
import { IdeaData, ProjectType } from '../types';

// w/h: size in px of the preview frame, kept to the real ratio
const RATIOS: Array<{ value: IdeaData['aspectRatio']; label: string; w: number; h: number }> = [
  { value: '2.39:1', label: 'سينمائي عريض', w: 48, h: 20 },
  { value: '16:9', label: 'قياسي HD', w: 48, h: 27 },
  { value: '4:3', label: 'كلاسيكي', w: 44, h: 33 },
  { value: '9:16', label: 'عمودي Reels', w: 22, h: 39 },
];

interface IdeaSectionProps {
  idea: IdeaData;
  projectType: ProjectType;
  onTypeChange: (type: ProjectType) => void;
  onChange: (next: IdeaData) => void;
  onNext: () => void;
}

export const IdeaSection: React.FC<IdeaSectionProps> = ({ idea, projectType, onTypeChange, onChange, onNext }) => {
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

      {/* Metadata grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold">نوع العمل</span>
          <div className="flex gap-2">
            {(['film', 'series'] as const).map((type) => (
              <button
                data-edit
                key={type}
                type="button"
                aria-pressed={projectType === type}
                onClick={() => onTypeChange(type)}
                className={`px-5 py-1.5 rounded-lg border text-sm font-semibold transition ${
                  projectType === type
                    ? 'border-studio-yellow bg-studio-yellow/10'
                    : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                }`}
              >
                {type === 'film' ? 'فيلم' : 'مسلسل'}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-4 space-y-2">
          <label className="block text-sm font-semibold">التصنيف (Genre)</label>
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
          <div className="grid grid-cols-2 gap-2">
            {RATIOS.map(({ value, label, w, h }) => (
              <button
                data-edit
                key={value}
                type="button"
                aria-pressed={idea.aspectRatio === value}
                onClick={() => onChange({ ...idea, aspectRatio: value })}
                className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-start transition ${
                  idea.aspectRatio === value
                    ? 'border-studio-yellow bg-studio-yellow/10'
                    : 'border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow/60'
                }`}
              >
                {/* Frame drawn to the real ratio, with thirds guides like a viewfinder */}
                <span className="flex w-12 h-10 shrink-0 items-center justify-center">
                  <span
                    style={{ width: w, height: h }}
                    className="relative block rounded-sm border-2 border-current bg-current/10"
                  >
                    <span className="absolute inset-y-0 left-1/3 right-1/3 border-x border-current opacity-30" />
                    <span className="absolute inset-x-0 top-1/3 bottom-1/3 border-y border-current opacity-30" />
                  </span>
                </span>
                <span className="min-w-0">
                  <span dir="ltr" className="block text-sm font-bold text-start">{value}</span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{label}</span>
                </span>
              </button>
            ))}
          </div>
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

import { AssetImg } from './AssetImage';
import React, { useState } from 'react';
import {
  Download,
  ImagePlus,
  Maximize2,
  Printer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CharacterSheet } from '../types';
import { useI18n } from '../lib/i18n';

interface CharacterSheetViewProps {
  characterName: string;
  characterRole: string;
  sheet: CharacterSheet;
  onChange: (next: CharacterSheet) => void;
}

export function createDefaultSheet(accentHex = '#00BFFF'): CharacterSheet {
  return {
    fullSheetImage: undefined,
    fullBodyTurnaround: [],
    headDetails: [],
    expressions: [],
    poses: [],
    detailShots: [],
    colorPalette: [{ id: 'cp-1', name: 'أساسي', hex: accentHex }],
    materials: [],
  };
}

function readFileAsDataUrl(file: File, cb: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') cb(reader.result);
  };
  reader.readAsDataURL(file);
}

export const CharacterSheetView: React.FC<CharacterSheetViewProps> = ({
  characterName,
  characterRole,
  sheet,
  onChange,
}) => {
  const { t } = useI18n();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const imageUrl = sheet.fullSheetImage ?? sheet.heroImage;

  const setSheetImage = (url: string | undefined) => {
    onChange({
      ...sheet,
      fullSheetImage: url,
      heroImage: url,
    });
  };

  const handleFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    readFileAsDataUrl(file, (url) => setSheetImage(url));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleDownload = () => {
    if (!imageUrl) return;
    const a = document.createElement('a');
    a.href = imageUrl;
    a.download = `${characterName || 'character'}-sheet.png`;
    a.click();
  };

  return (
    <div className="print-sheet space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight">
            {t(`كاركتر شيت — ${characterName}`, `Character Sheet — ${characterName}`)}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {characterRole ||
              t(
                'صورة الكاركتر شيت الكاملة لتثبيت شكل الشخصية عبر كل المشاهد والستوري بورد',
                'Full character reference sheet to keep visual consistency across scenes and storyboard'
              )}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {imageUrl && (
            <>
              <label data-edit className="cursor-pointer px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-xs font-semibold flex items-center gap-1.5 transition">
                <Upload className="w-3.5 h-3.5" />
                {t('تغيير الصورة', 'Replace Image')}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>

              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                {t('تحميل', 'Download')}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-1.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('طباعة / PDF', 'Print / PDF')}
              </button>

              <button data-edit
                type="button"
                onClick={() => setSheetImage(undefined)}
                title={t('حذف الصورة', 'Remove image')}
                className="p-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Full-Image Area */}
      {imageUrl ? (
        <div className="group relative rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 overflow-hidden flex items-center justify-center p-2">
          <AssetImg
            src={imageUrl}
            alt={characterName}
            onClick={() => setPreviewOpen(true)}
            className="w-full h-auto max-h-[78vh] object-contain rounded-lg cursor-zoom-in"
          />

          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            title={t('عرض بالحجم الكامل', 'View full size')}
            className="no-print absolute top-4 left-4 p-2 rounded-lg bg-black/70 hover:bg-studio-yellow text-white hover:text-zinc-950 opacity-0 group-hover:opacity-100 transition shadow-lg"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <label data-lock
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`no-print cursor-pointer rounded-2xl border-2 border-dashed transition min-h-[420px] flex flex-col items-center justify-center gap-3 p-10 text-center ${
            isDragging
              ? 'border-studio-yellow bg-studio-yellow/10 text-studio-yellow'
              : 'border-zinc-300 dark:border-zinc-700 bg-zinc-100/60 dark:bg-zinc-950/60 hover:border-studio-yellow/70 text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <div className="w-16 h-16 rounded-2xl bg-studio-yellow/15 text-studio-yellow flex items-center justify-center">
            <ImagePlus className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {t('ارفع صورة الكاركتر شيت الكاملة', 'Upload Full Character Sheet Image')}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md leading-relaxed">
              {t(
                'اضغط هنا لاختيار الصورة أو اسحبها وأفلتها مباشرة (PNG, JPG, WebP). ستُعرض بالحجم الكامل ويمكنك تكبيرها أو طباعتها PDF.',
                'Click to choose or drag and drop your full character sheet image (PNG, JPG, WebP).'
              )}
            </p>
          </div>
          <span className="mt-2 px-5 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition">
            <Upload className="w-4 h-4" />
            {t('اختيار صورة الكاركتر شيت', 'Choose Image')}
          </span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </label>
      )}

      {/* Lightbox Fullscreen Preview */}
      {previewOpen && imageUrl && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-w-[95vw] max-h-[95vh] flex flex-col bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-4">
              <span className="text-sm font-bold text-white truncate">
                {t(`كاركتر شيت — ${characterName}`, `Character Sheet — ${characterName}`)}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3 py-1 rounded-lg border border-zinc-700 hover:border-studio-yellow text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('تحميل', 'Download')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-3 bg-black overflow-auto flex items-center justify-center">
              <AssetImg
                src={imageUrl}
                alt={characterName}
                className="max-w-full max-h-[85vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

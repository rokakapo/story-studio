import React, { useState } from 'react';
import {
  ImagePlus,
  Maximize2,
  Palette,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CharacterSheet, PaletteColor, SheetSlot } from '../types';
import { uid } from '../lib/storage';

interface CharacterSheetViewProps {
  characterName: string;
  characterRole: string;
  sheet: CharacterSheet;
  onChange: (next: CharacterSheet) => void;
}

export function createDefaultSheet(accentHex = '#00BFFF'): CharacterSheet {
  return {
    fullBodyTurnaround: [
      { id: 'tb-front', label: 'أمامي (FRONT)' },
      { id: 'tb-3q', label: 'ثلاثة أرباع (3/4)' },
      { id: 'tb-side', label: 'جانبي (SIDE)' },
      { id: 'tb-back', label: 'خلفي (BACK)' },
    ],
    headDetails: [
      { id: 'hd-front', label: 'أمامي (FRONT)' },
      { id: 'hd-3q', label: 'ثلاثة أرباع (3/4)' },
      { id: 'hd-profile', label: 'جانبي (PROFILE)' },
    ],
    expressions: [
      { id: 'ex-1', label: 'محايد' },
      { id: 'ex-2', label: 'جاهز / نشط' },
      { id: 'ex-3', label: 'رصد خطر' },
      { id: 'ex-4', label: 'طاقة منخفضة' },
      { id: 'ex-5', label: 'مندهش' },
      { id: 'ex-6', label: 'تركيز / معايرة' },
      { id: 'ex-7', label: 'وضع قتالي' },
      { id: 'ex-8', label: 'حاسم' },
    ],
    poses: [
      { id: 'po-1', label: 'وقوف محايد' },
      { id: 'po-2', label: 'مشي / دورية' },
      { id: 'po-3', label: 'جلوس / إعادة تشغيل' },
      { id: 'po-4', label: 'استرخاء / انتظار' },
      { id: 'po-5', label: 'متوتر / دفاعي' },
      { id: 'po-6', label: 'استعداد للحركة' },
    ],
    detailShots: [
      { id: 'dt-1', label: 'الرقبة / الياقة' },
      { id: 'dt-2', label: 'الصدر / النواة' },
      { id: 'dt-3', label: 'درع الكتف' },
      { id: 'dt-4', label: 'الساق / المفاصل' },
      { id: 'dt-5', label: 'اليد / التفاصيل' },
      { id: 'dt-6', label: 'القدم / الحذاء' },
    ],
    colorPalette: [
      { id: 'cp-1', name: 'فضي تيتانيوم', hex: '#909497' },
      { id: 'cp-2', name: 'رمادي داكن', hex: '#2C3034' },
      { id: 'cp-3', name: 'كروم فاتح', hex: '#D5D8DC' },
      { id: 'cp-4', name: 'لون أساسي', hex: accentHex },
      { id: 'cp-5', name: 'أسود كربوني', hex: '#1B1E21' },
      { id: 'cp-6', name: 'إضاءة ثانوية', hex: '#0DE5FF' },
    ],
    materials: [
      { id: 'mt-1', label: 'معدن مصقول' },
      { id: 'mt-2', label: 'نسيج / عضلات' },
      { id: 'mt-3', label: 'ألياف كربونية' },
      { id: 'mt-4', label: 'إضاءة / طاقة' },
      { id: 'mt-5', label: 'معدن مطفي' },
    ],
  };
}

function readFileAsDataUrl(file: File, cb: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') cb(reader.result);
  };
  reader.readAsDataURL(file);
}

interface SlotCardProps {
  slot: SheetSlot;
  aspectClass?: string;
  onImageChange: (url: string | undefined) => void;
  onLabelChange: (label: string) => void;
  onPreview: (url: string, title: string) => void;
  onDelete?: () => void;
}

const SlotCard: React.FC<SlotCardProps> = ({
  slot,
  aspectClass = 'aspect-[3/4]',
  onImageChange,
  onLabelChange,
  onPreview,
  onDelete,
}) => {
  return (
    <div className="group flex flex-col gap-1.5">
      <div
        className={`relative ${aspectClass} rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 overflow-hidden flex items-center justify-center`}
      >
        {slot.imageDataUrl ? (
          <>
            <img
              src={slot.imageDataUrl}
              alt={slot.label}
              className="w-full h-full object-cover"
            />
            <div className="no-print absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1.5">
              <button
                type="button"
                title="معاينة كاملة"
                onClick={() => onPreview(slot.imageDataUrl!, slot.label)}
                className="p-1.5 rounded-md bg-zinc-900/90 text-white hover:bg-studio-yellow hover:text-zinc-950"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <label
                title="تغيير الصورة"
                className="cursor-pointer p-1.5 rounded-md bg-zinc-900/90 text-white hover:bg-studio-yellow hover:text-zinc-950"
              >
                <Upload className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFileAsDataUrl(f, onImageChange);
                  }}
                />
              </label>
              <button
                type="button"
                title="إزالة الصورة"
                onClick={() => onImageChange(undefined)}
                className="p-1.5 rounded-md bg-zinc-900/90 text-red-400 hover:bg-red-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <label className="no-print w-full h-full cursor-pointer flex flex-col items-center justify-center gap-1 text-zinc-400 hover:text-studio-yellow transition p-2 text-center">
            <ImagePlus className="w-5 h-5" />
            <span className="text-[10px]">رفع صورة</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFileAsDataUrl(f, onImageChange);
              }}
            />
          </label>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            title="حذف الخانة"
            className="no-print absolute top-1 left-1 p-1 rounded bg-black/70 text-zinc-300 hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>

      <input
        value={slot.label}
        onChange={(e) => onLabelChange(e.target.value)}
        className="w-full text-center text-[11px] font-semibold bg-transparent border-b border-transparent focus:border-studio-yellow focus:outline-none text-zinc-700 dark:text-zinc-300 py-0.5"
      />
    </div>
  );
};

export const CharacterSheetView: React.FC<CharacterSheetViewProps> = ({
  characterName,
  characterRole,
  sheet,
  onChange,
}) => {
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);

  const updateListSlot = (
    key: 'fullBodyTurnaround' | 'headDetails' | 'expressions' | 'poses' | 'detailShots' | 'materials',
    id: string,
    patch: Partial<SheetSlot>
  ) => {
    onChange({
      ...sheet,
      [key]: sheet[key].map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const addListSlot = (
    key: 'expressions' | 'poses' | 'detailShots' | 'materials',
    defaultLabel: string
  ) => {
    onChange({
      ...sheet,
      [key]: [...sheet[key], { id: uid('slot'), label: defaultLabel }],
    });
  };

  const removeListSlot = (
    key: 'expressions' | 'poses' | 'detailShots' | 'materials',
    id: string
  ) => {
    onChange({
      ...sheet,
      [key]: sheet[key].filter((item) => item.id !== id),
    });
  };

  const updateColor = (id: string, patch: Partial<PaletteColor>) => {
    onChange({
      ...sheet,
      colorPalette: sheet.colorPalette.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const addColor = () => {
    onChange({
      ...sheet,
      colorPalette: [
        ...sheet.colorPalette,
        { id: uid('cp'), name: 'لون جديد', hex: '#f5e01d' },
      ],
    });
  };

  const removeColor = (id: string) => {
    onChange({
      ...sheet,
      colorPalette: sheet.colorPalette.filter((c) => c.id !== id),
    });
  };

  return (
    <div className="print-sheet space-y-5">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight">
            كاركتر شيت — {characterName}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {characterRole || 'ورقة مرجعية بصرية كاملة لتثبيت شكل الشخصية عبر كل المشاهد والستوري بورد'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print px-3.5 py-1.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition"
        >
          <Printer className="w-4 h-4" />
          طباعة / تصدير PDF
        </button>
      </div>

      {/* Row 1: HERO IMAGE + FULL-BODY TURNAROUND */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Hero Image */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
              HERO IMAGE · الصورة الرئيسية
            </span>
          </div>
          <div className="relative group aspect-[4/3] rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 overflow-hidden flex items-center justify-center">
            {sheet.heroImage ? (
              <>
                <img
                  src={sheet.heroImage}
                  alt={characterName}
                  className="w-full h-full object-cover"
                />
                <div className="no-print absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview({ url: sheet.heroImage!, title: `HERO — ${characterName}` })}
                    className="p-2 rounded-lg bg-zinc-900/90 text-white hover:bg-studio-yellow hover:text-zinc-950"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                  <label className="cursor-pointer p-2 rounded-lg bg-zinc-900/90 text-white hover:bg-studio-yellow hover:text-zinc-950">
                    <Upload className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readFileAsDataUrl(f, (url) => onChange({ ...sheet, heroImage: url }));
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => onChange({ ...sheet, heroImage: undefined })}
                    className="p-2 rounded-lg bg-zinc-900/90 text-red-400 hover:bg-red-500 hover:text-white"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <label className="no-print w-full h-full cursor-pointer flex flex-col items-center justify-center gap-2 text-zinc-400 hover:text-studio-yellow transition">
                <ImagePlus className="w-8 h-8" />
                <span className="text-xs font-semibold">ارفع الصورة الرئيسية للبطل</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFileAsDataUrl(f, (url) => onChange({ ...sheet, heroImage: url }));
                  }}
                />
              </label>
            )}
          </div>
        </div>

        {/* Full-Body Turnaround */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <span className="block text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
            FULL-BODY TURNAROUND · الجسم من كل الزوايا
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {sheet.fullBodyTurnaround.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                aspectClass="aspect-[3/5]"
                onImageChange={(url) =>
                  updateListSlot('fullBodyTurnaround', slot.id, { imageDataUrl: url })
                }
                onLabelChange={(label) => updateListSlot('fullBodyTurnaround', slot.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: HEAD & IDENTITY DETAILS + EXPRESSION SHEET */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Head details */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <span className="block text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
            HEAD & IDENTITY DETAILS · تفاصيل الرأس والهوية
          </span>
          <div className="grid grid-cols-3 gap-2.5">
            {sheet.headDetails.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                aspectClass="aspect-[3/4]"
                onImageChange={(url) => updateListSlot('headDetails', slot.id, { imageDataUrl: url })}
                onLabelChange={(label) => updateListSlot('headDetails', slot.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
              />
            ))}
          </div>
        </div>

        {/* Expression Sheet */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
              EXPRESSION SHEET · لوحة التعبيرات
            </span>
            <button
              type="button"
              onClick={() => addListSlot('expressions', 'تعبير جديد')}
              className="no-print text-[11px] font-semibold text-amber-600 dark:text-studio-yellow flex items-center gap-1 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة تعبير
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {sheet.expressions.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                aspectClass="aspect-square"
                onImageChange={(url) => updateListSlot('expressions', slot.id, { imageDataUrl: url })}
                onLabelChange={(label) => updateListSlot('expressions', slot.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
                onDelete={
                  sheet.expressions.length > 1
                    ? () => removeListSlot('expressions', slot.id)
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: POSE & BODY LANGUAGE + MECHANICAL/COSTUME DETAILS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Poses */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
              POSE & BODY LANGUAGE · الوضعيات ولغة الجسد
            </span>
            <button
              type="button"
              onClick={() => addListSlot('poses', 'وضعية جديدة')}
              className="no-print text-[11px] font-semibold text-amber-600 dark:text-studio-yellow flex items-center gap-1 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة وضعية
            </button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {sheet.poses.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                aspectClass="aspect-[2/3]"
                onImageChange={(url) => updateListSlot('poses', slot.id, { imageDataUrl: url })}
                onLabelChange={(label) => updateListSlot('poses', slot.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
                onDelete={
                  sheet.poses.length > 1 ? () => removeListSlot('poses', slot.id) : undefined
                }
              />
            ))}
          </div>
        </div>

        {/* Details */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200">
              DETAILS · تفاصيل الأجزاء والملابس
            </span>
            <button
              type="button"
              onClick={() => addListSlot('detailShots', 'تفصيل جديد')}
              className="no-print text-[11px] font-semibold text-amber-600 dark:text-studio-yellow flex items-center gap-1 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة تفصيل
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {sheet.detailShots.map((slot) => (
              <SlotCard
                key={slot.id}
                slot={slot}
                aspectClass="aspect-square"
                onImageChange={(url) => updateListSlot('detailShots', slot.id, { imageDataUrl: url })}
                onLabelChange={(label) => updateListSlot('detailShots', slot.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
                onDelete={
                  sheet.detailShots.length > 1
                    ? () => removeListSlot('detailShots', slot.id)
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* Row 4: COLOUR & MATERIAL PALETTE */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-wider uppercase text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-studio-yellow" />
            COLOUR & MATERIAL PALETTE · لوحة الألوان والخامات
          </span>
          <div className="no-print flex items-center gap-3">
            <button
              type="button"
              onClick={addColor}
              className="text-[11px] font-semibold text-amber-600 dark:text-studio-yellow flex items-center gap-1 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              لون جديد
            </button>
            <button
              type="button"
              onClick={() => addListSlot('materials', 'خامة جديدة')}
              className="text-[11px] font-semibold text-amber-600 dark:text-studio-yellow flex items-center gap-1 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              خامة جديدة
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Colors */}
          <div className="lg:col-span-6 grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {sheet.colorPalette.map((color) => (
              <div key={color.id} className="group flex flex-col gap-1 relative">
                <label className="cursor-pointer block aspect-square rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden shadow-inner" style={{ backgroundColor: color.hex }}>
                  <input
                    type="color"
                    value={color.hex}
                    onChange={(e) => updateColor(color.id, { hex: e.target.value.toUpperCase() })}
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
                {sheet.colorPalette.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeColor(color.id)}
                    className="no-print absolute top-1 left-1 p-0.5 rounded bg-black/70 text-white hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <input
                  value={color.name}
                  onChange={(e) => updateColor(color.id, { name: e.target.value })}
                  className="text-[10px] font-semibold text-center bg-transparent focus:outline-none focus:text-studio-yellow truncate"
                />
                <input
                  dir="ltr"
                  value={color.hex}
                  onChange={(e) => updateColor(color.id, { hex: e.target.value })}
                  className="text-[10px] font-mono text-zinc-500 text-center bg-transparent focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Materials */}
          <div className="lg:col-span-6 grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {sheet.materials.map((mat) => (
              <SlotCard
                key={mat.id}
                slot={mat}
                aspectClass="aspect-square"
                onImageChange={(url) => updateListSlot('materials', mat.id, { imageDataUrl: url })}
                onLabelChange={(label) => updateListSlot('materials', mat.id, { label })}
                onPreview={(url, title) => setPreview({ url, title })}
                onDelete={
                  sheet.materials.length > 1
                    ? () => removeListSlot('materials', mat.id)
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      </div>

      {/* Lightbox Preview */}
      {preview && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-6"
          onClick={() => setPreview(null)}
        >
          <div
            className="max-w-4xl w-full bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">{preview.title}</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-black max-h-[80vh]">
              <img src={preview.url} alt={preview.title} className="max-h-[75vh] object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

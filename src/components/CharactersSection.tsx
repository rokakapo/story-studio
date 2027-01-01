import { AssetImg } from './AssetImage';
import React, { useState } from 'react';
import { FileUser, LayoutTemplate, Plus, Search, Trash2, Users } from 'lucide-react';
import { Character, CharacterSheet, SceneItem } from '../types';
import { uid } from '../lib/storage';
import { CharacterSheetView, createDefaultSheet } from './CharacterSheetView';

interface CharactersSectionProps {
  characters: Character[];
  scenes: SceneItem[];
  onChange: (next: Character[]) => void;
  onNext: () => void;
}

const PALETTE = ['#f5e01d', '#38bdf8', '#4ade80', '#fb7185', '#a78bfa', '#fb923c'];

export const CharactersSection: React.FC<CharactersSectionProps> = ({
  characters,
  scenes,
  onChange,
  onNext,
}) => {
  const [selectedId, setSelectedId] = useState<string>(characters[0]?.id ?? '');
  const [subTab, setSubTab] = useState<'profile' | 'sheet'>('sheet');
  const [search, setSearch] = useState('');

  const addCharacter = () => {
    const color = PALETTE[characters.length % PALETTE.length];
    const newChar: Character = {
      id: uid('char'),
      name: 'شخصية جديدة',
      role: 'دور مساعد',
      age: '',
      color,
      appearance: '',
      motivation: '',
      arc: '',
      notes: '',
      sheet: createDefaultSheet(color),
    };
    onChange([...characters, newChar]);
    setSelectedId(newChar.id);
  };

  const updateCharacter = (id: string, patch: Partial<Character>) => {
    onChange(characters.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const updateSheet = (char: Character, sheet: CharacterSheet) => {
    updateCharacter(char.id, { sheet });
  };

  const deleteCharacter = (id: string) => {
    const next = characters.filter((c) => c.id !== id);
    onChange(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? '');
  };

  const filteredCharacters = characters.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.role.toLowerCase().includes(q);
  });

  const active = characters.find((c) => c.id === selectedId) ?? characters[0];
  const activeSheet = active
    ? active.sheet ?? createDefaultSheet(active.color || '#00BFFF')
    : undefined;

  return (
    <div className="flex flex-col lg:flex-row gap-5 min-h-[calc(100vh-185px)]">
      {/* Second Sidebar: Characters List */}
      <aside className="no-print w-full lg:w-64 shrink-0 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface flex flex-col overflow-hidden lg:sticky lg:top-0 lg:max-h-[calc(100vh-175px)]">
        <div className="p-3.5 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm flex items-center gap-1.5">
              <Users className="w-4 h-4 text-studio-yellow" />
              الشخصيات ({characters.length})
            </span>
            <button data-edit
              type="button"
              onClick={addCharacter}
              className="px-2.5 py-1 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 text-xs font-semibold flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              جديد
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2" />
            <input data-view
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث عن شخصية..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-studio-yellow"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto studio-scrollbar p-2.5 space-y-1.5">
          {filteredCharacters.length === 0 ? (
            <div className="text-center text-xs text-zinc-500 py-6">لا توجد شخصيات مطابقة.</div>
          ) : (
            filteredCharacters.map((char) => {
              const linkedCount = scenes.filter((s) => s.characterIds.includes(char.id)).length;
              const isSelected = active?.id === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => setSelectedId(char.id)}
                  className={`w-full text-right rounded-xl border p-2.5 flex items-center gap-2.5 transition ${
                    isSelected
                      ? 'border-studio-yellow bg-studio-yellow/10 dark:bg-zinc-800/90 shadow-sm'
                      : 'border-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div
                    className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center font-bold text-zinc-950 text-sm overflow-hidden"
                    style={{ backgroundColor: char.color }}
                  >
                    {char.sheet?.fullSheetImage ?? char.sheet?.heroImage ? (
                      <AssetImg
                        src={char.sheet?.fullSheetImage ?? char.sheet?.heroImage}
                        alt={char.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      char.name.slice(0, 1) || '؟'
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm truncate">{char.name}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {char.role || 'بدون دور'}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      يظهر في {linkedCount} مشاهد
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              {active ? active.name : 'بناء الشخصيات والكاركتر شيت'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {active?.role || 'اختر شخصية من القائمة الجانبية لعرض بياناتها أو الكاركتر شيت.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {active && (
              <div className="flex rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900">
                <button
                  type="button"
                  onClick={() => setSubTab('sheet')}
                  className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition ${
                    subTab === 'sheet'
                      ? 'bg-studio-yellow text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <LayoutTemplate className="w-4 h-4" />
                  كاركتر شيت
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('profile')}
                  className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition ${
                    subTab === 'profile'
                      ? 'bg-studio-yellow text-zinc-950'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  <FileUser className="w-4 h-4" />
                  بيانات الشخصية
                </button>
              </div>
            )}

            <button
              onClick={onNext}
              className="px-4 py-1.5 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-semibold text-xs transition"
            >
              التالي: المشاهد والحركة ←
            </button>
          </div>
        </div>

        {active ? (
          subTab === 'sheet' && activeSheet ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-studio-surface p-4 sm:p-5">
              <CharacterSheetView
                characterName={active.name}
                characterRole={active.role}
                sheet={activeSheet}
                onChange={(sheet) => updateSheet(active, sheet)}
              />
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-studio-surface p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-zinc-950"
                    style={{ backgroundColor: active.color }}
                  >
                    {active.name.slice(0, 1) || '؟'}
                  </div>
                  <span className="font-bold text-lg">{active.name}</span>
                </div>
                <button data-edit
                  onClick={() => deleteCharacter(active.id)}
                  className="text-xs text-red-500 hover:text-red-400 flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  حذف
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-500 dark:text-zinc-400">الاسم</label>
                  <input
                    value={active.name}
                    onChange={(e) => updateCharacter(active.id, { name: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-500 dark:text-zinc-400">الدور</label>
                  <input
                    value={active.role}
                    onChange={(e) => updateCharacter(active.id, { role: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-500 dark:text-zinc-400">العمر</label>
                  <input
                    value={active.age}
                    onChange={(e) => updateCharacter(active.id, { age: e.target.value })}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-500 dark:text-zinc-400">المظهر والملابس</label>
                <textarea
                  rows={2}
                  value={active.appearance}
                  onChange={(e) => updateCharacter(active.id, { appearance: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-500 dark:text-zinc-400">الدافع الرئيسي</label>
                <textarea
                  rows={2}
                  value={active.motivation}
                  onChange={(e) => updateCharacter(active.id, { motivation: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-500 dark:text-zinc-400">القوس الدرامي (تطور الشخصية)</label>
                <textarea
                  rows={2}
                  value={active.arc}
                  onChange={(e) => updateCharacter(active.id, { arc: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-500 dark:text-zinc-400">ملاحظات إخراجية للممثل</label>
                <textarea
                  rows={2}
                  value={active.notes}
                  onChange={(e) => updateCharacter(active.id, { notes: e.target.value })}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-2.5 text-sm"
                />
              </div>
            </div>
          )
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 flex items-center justify-center p-12 text-sm text-zinc-500">
            أضف أول شخصية من القائمة الجانبية للبدء.
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { TeamRole } from '../types';

export const ROLE_COLUMNS: Array<{
  groups: Array<{ label: string; roles: TeamRole[] }>;
}> = [
  {
    groups: [
      {
        label: 'القيادة والإدارة',
        roles: ['مخرج', 'منتج', 'مخرج إبداعي'],
      },
      {
        label: 'الصوت والمونتاج والمراجعة',
        roles: ['مونتير', 'مصمم صوت ومؤثرات', 'تعليق صوتي (Voice / AI)', 'مشاهد'],
      },
    ],
  },
  {
    groups: [
      {
        label: 'القصة والتصميم البصري',
        roles: [
          'كاتب سيناريو',
          'مهندس أوامر (AI Prompts)',
          'مصمم شخصيات',
          'رسام ستوري بورد',
          'مصمم مفاهيم (Concept Artist)',
        ],
      },
    ],
  },
  {
    groups: [
      {
        label: 'التصوير والتوليد والموشن',
        roles: [
          'مدير تصوير',
          'فنان فيديو بالذكاء الاصطناعي',
          'موشن جرافيك',
          'مؤثرات بصرية (VFX)',
          'مصحح ألوان (Colorist)',
        ],
      },
    ],
  },
];

interface RolePickerProps {
  value: TeamRole;
  onChange: (next: TeamRole) => void;
  compact?: boolean;
  align?: 'right' | 'left';
}

export const RolePicker: React.FC<RolePickerProps> = ({
  value,
  onChange,
  compact = false,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:border-studio-yellow focus:outline-none focus:border-studio-yellow transition ${
          compact ? 'px-3 py-1.5 text-xs min-w-[165px]' : 'px-3 py-2 text-sm'
        }`}
      >
        <span className="truncate font-medium">{value}</span>
        <ChevronDown
          className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-2 w-[92vw] sm:w-[640px] md:w-[700px] max-h-[75vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 shadow-2xl p-4 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ROLE_COLUMNS.map((col, colIdx) => (
              <div
                key={colIdx}
                className={`space-y-4 ${
                  colIdx < 2 ? 'md:border-l md:border-zinc-200 dark:md:border-zinc-800 md:pl-3' : ''
                }`}
              >
                {col.groups.map((group) => (
                  <div key={group.label} className="space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-600 dark:text-studio-yellow px-2 pb-1 border-b border-zinc-200 dark:border-zinc-800">
                      {group.label}
                    </div>
                    <div className="space-y-1">
                      {group.roles.map((r) => {
                        const active = r === value;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              onChange(r);
                              setOpen(false);
                            }}
                            className={`w-full text-right px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition ${
                              active
                                ? 'bg-studio-yellow text-zinc-950 font-bold'
                                : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/80'
                            }`}
                          >
                            <span className="truncate">{r}</span>
                            {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

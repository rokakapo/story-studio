import React, { createContext, useContext, useEffect, useState } from 'react';
import { Globe } from 'lucide-react';

export type AppLang = 'ar' | 'en';

const LANG_KEY = 'story-studio-lang';

interface I18nContextValue {
  lang: AppLang;
  isRTL: boolean;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (ar: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'ar',
  isRTL: true,
  setLang: () => undefined,
  toggleLang: () => undefined,
  t: (ar) => ar,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLang>(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  useEffect(() => {
    const isRTL = lang === 'ar';
    document.documentElement.lang = lang;
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  const setLang = (next: AppLang) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === 'ar' ? 'en' : 'ar'));
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);

  return (
    <I18nContext.Provider value={{ lang, isRTL: lang === 'ar', setLang, toggleLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  return useContext(I18nContext);
}

export const LangToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { lang, toggleLang } = useI18n();
  return (
    <button
      type="button"
      onClick={toggleLang}
      title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:border-studio-yellow text-xs font-semibold transition ${className}`}
    >
      <Globe className="w-3.5 h-3.5 text-studio-yellow" />
      <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
    </button>
  );
};

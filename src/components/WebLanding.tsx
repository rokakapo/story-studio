import React, { useEffect, useState } from 'react';
import {
  Camera,
  Cloud,
  Download,
  Film,
  Flame,
  FolderOpen,
  LayoutTemplate,
  LogIn,
  Monitor,
  ScrollText,
  Users2,
} from 'lucide-react';
import { LangToggle, useI18n } from '../lib/i18n';

interface WebLandingProps {
  onOpenAuth: () => void;
}

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface LatestReleaseInfo {
  tag: string;
  windowsUrl?: string;
  linuxAppImageUrl?: string;
  linuxDebUrl?: string;
  macUrl?: string;
}

const RELEASES_FALLBACK_URL = 'https://github.com/rokakapo/story-studio/releases/latest';
const RELEASES_API_URL = 'https://api.github.com/repos/rokakapo/story-studio/releases/latest';

function detectVisitorOS(): 'windows' | 'linux' | 'mac' | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'mac';
  if (ua.includes('linux')) return 'linux';
  return null;
}

export const WebLanding: React.FC<WebLandingProps> = ({ onOpenAuth }) => {
  const { t } = useI18n();
  const [release, setRelease] = useState<LatestReleaseInfo | null>(null);
  const visitorOS = detectVisitorOS();

  const stages = [
    {
      step: '01',
      title: t('الفكرة والخطاف الافتتاحي (Hook)', 'Idea & Opening Hook'),
      desc: t(
        'صياغة الـ Logline والنغمة البصرية وأبعاد الكادر مع خانة مخصصة لأول 15 ثانية تجذب المشاهد.',
        'Craft your logline, visual tone, aspect ratio, and a dedicated opening hook for the first 15 seconds.'
      ),
      icon: <Flame className="w-5 h-5 text-orange-400" />,
    },
    {
      step: '02',
      title: t('الشخصيات والكاركتر شيت', 'Characters & Character Sheet'),
      desc: t(
        'لوحة مرجعية كاملة: Hero Image، زوايا الجسم، الرأس، التعبيرات، الوضعيات، الألوان والخامات.',
        'Complete visual reference sheet: hero image, full-body turnaround, head details, expressions, poses, colors & materials.'
      ),
      icon: <LayoutTemplate className="w-5 h-5 text-sky-400" />,
    },
    {
      step: '03',
      title: t('تفكيك المشاهد والحركة', 'Scene Breakdown & Action'),
      desc: t(
        'ترتيب المشاهد وربط الشخصيات والموقع والإضاءة والحوار والإكسسوارات بوضوح تام.',
        'Organize scenes with locations, lighting, blocking, dialogue, props, and linked characters.'
      ),
      icon: <ScrollText className="w-5 h-5 text-studio-yellow" />,
    },
    {
      step: '04',
      title: t('الستوري بورد والـ Animatic', 'Storyboard & Animatic'),
      desc: t(
        'بطاقات بصرية وجدول Shot List مع معاينة متحركة بالتسلسل الزمني قبل يوم التصوير.',
        'Visual shot cards, structured shot list table, and timed animatic playback before shoot day.'
      ),
      icon: <Camera className="w-5 h-5 text-emerald-400" />,
    },
    {
      step: '05',
      title: t('فريق العمل والصلاحيات', 'Team & Role Permissions'),
      desc: t(
        'أدوار محددة (مخرج، كاتب، منتج، مدير تصوير، رسام ستوري بورد، مشاهد) مع مزامنة فورية.',
        'Modern production roles including AI Video, Prompt Engineering, Motion Graphics, VFX, and invite links.'
      ),
      icon: <Users2 className="w-5 h-5 text-rose-400" />,
    },
    {
      step: '06',
      title: t('الملفات السحابية', 'Cloud Project Files'),
      desc: t(
        'تخزين آمن للنصوص والمراجع الصوتية والبصرية متزامن لحظياً بين الويب والديسكتوب.',
        'Organized asset library for scripts, references, audio, and videos synced seamlessly across devices.'
      ),
      icon: <FolderOpen className="w-5 h-5 text-purple-400" />,
    },
  ];

  useEffect(() => {
    let cancelled = false;
    fetch(RELEASES_API_URL, { headers: { Accept: 'application/vnd.github+json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tag_name?: string; assets?: ReleaseAsset[] } | null) => {
        if (cancelled || !data || !Array.isArray(data.assets)) return;
        const assets = data.assets;
        const findExt = (ext: string) =>
          assets.find((a) => a.name.toLowerCase().endsWith(ext))?.browser_download_url;

        setRelease({
          tag: data.tag_name ?? '',
          windowsUrl: findExt('.exe'),
          linuxAppImageUrl: findExt('.appimage'),
          linuxDebUrl: findExt('.deb'),
          macUrl: findExt('.dmg'),
        });
      })
      .catch(() => {
        // Silent fallback to releases/latest page
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const downloads = [
    {
      id: 'windows',
      label: 'Windows (.exe)',
      href: release?.windowsUrl ?? RELEASES_FALLBACK_URL,
      recommended: visitorOS === 'windows',
    },
    {
      id: 'linux-appimage',
      label: 'Linux (.AppImage)',
      href: release?.linuxAppImageUrl ?? RELEASES_FALLBACK_URL,
      recommended: visitorOS === 'linux',
    },
    {
      id: 'linux-deb',
      label: 'Linux (.deb)',
      href: release?.linuxDebUrl ?? RELEASES_FALLBACK_URL,
      recommended: false,
    },
    {
      id: 'mac',
      label: 'macOS (.dmg)',
      href: release?.macUrl ?? RELEASES_FALLBACK_URL,
      recommended: visitorOS === 'mac',
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-arabic flex flex-col">
      {/* Navbar */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-studio-yellow text-zinc-950 flex items-center justify-center">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base leading-tight">
                {t('ستوري ستوديو', 'Story Studio')}
              </div>
              <div className="text-[11px] text-zinc-400">
                {t('منصة تطوير وإنتاج الأفلام', 'Film Pre-Production Studio')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <LangToggle className="text-zinc-200 border-zinc-700" />
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center gap-2 transition"
            >
              <LogIn className="w-4 h-4" />
              {t('دخول للاستوديو', 'Sign In')}
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-14 text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-semibold">
          <Cloud className="w-3.5 h-3.5" />
          {t(
            'مزامنة لحظية بين تطبيق سطح المكتب والويب',
            'Realtime sync between Desktop & Web'
          )}
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.25] max-w-3xl mx-auto">
          {t('طوّر فيلمك من ', 'Develop your film from ')}
          <span className="text-studio-yellow">{t('الفكرة', 'Idea')}</span>
          {t(' إلى ', ' to ')}
          <span className="text-studio-yellow">{t('الستوري بورد', 'Storyboard')}</span>
          {t(' في مكان واحد', ' in one studio')}
        </h1>

        <p className="text-zinc-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          {t(
            'بيئة متكاملة للمخرجين والكتّاب وفرق الإنتاج. اعمل بسلاسة على تطبيق سطح المكتب وتابع كل تعديل فورياً من المتصفح مع فريقك على نفس الحساب.',
            'An all-in-one workspace for directors, writers, and production crews. Collaborate in real time across Desktop and Web on the same account.'
          )}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-7 py-3.5 rounded-xl bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center gap-2 transition shadow-lg shadow-yellow-500/10"
          >
            <Monitor className="w-4 h-4" />
            {t('افتح الاستوديو على الويب', 'Open Web Studio')}
          </button>

          <a
            href="#downloads"
            className="px-6 py-3.5 rounded-xl border border-zinc-700 hover:border-zinc-500 text-zinc-200 font-semibold text-sm flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            {t('تحميل تطبيق سطح المكتب', 'Download Desktop App')}
          </a>
        </div>
      </section>

      {/* Workflow Grid */}
      <section className="max-w-6xl mx-auto px-6 py-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {stages.map((stage) => (
          <div
            key={stage.step}
            className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-5 space-y-2.5 hover:border-zinc-700 transition"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center">
                {stage.icon}
              </div>
              <span className="text-xs font-mono text-zinc-500">{stage.step}</span>
            </div>
            <h3 className="font-bold text-base">{stage.title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">{stage.desc}</p>
          </div>
        ))}
      </section>

      {/* Desktop Downloads */}
      <section id="downloads" className="max-w-6xl mx-auto px-6 py-14 w-full">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center space-y-5">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <h2 className="text-2xl font-bold">{t('نسخة سطح المكتب', 'Desktop App')}</h2>
            {release?.tag && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-studio-yellow/15 text-studio-yellow border border-studio-yellow/40">
                {release.tag}
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-400 max-w-xl mx-auto">
            {t(
              'متزامنة تلقائياً مع نسخة الويب وفريق العمل. اختر نظام التشغيل الخاص بك للتحميل المباشر من أحدث إصدار:',
              'Synced automatically with Web and your team. Pick your operating system for direct download:'
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {downloads.map((item) => (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`px-5 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 transition ${
                  item.recommended
                    ? 'border-studio-yellow bg-studio-yellow text-zinc-950 hover:bg-studio-yellow-hover'
                    : 'border-zinc-700 hover:border-studio-yellow bg-zinc-950 text-zinc-200 hover:text-white'
                }`}
              >
                <Download
                  className={`w-4 h-4 ${item.recommended ? 'text-zinc-950' : 'text-studio-yellow'}`}
                />
                <span>{item.label}</span>
                {item.recommended && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/15">
                    {t('لجهازك', 'Your OS')}
                  </span>
                )}
              </a>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">
            {t(
              'تُبنى نسخ التثبيت وتُحدّث روابطها تلقائياً مع كل إصدار جديد على',
              'Installers are built and updated automatically on every release via'
            )}{' '}
            <a
              href="https://github.com/rokakapo/story-studio/releases"
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-300 hover:text-studio-yellow underline"
            >
              GitHub Releases
            </a>
            .
          </p>
        </div>
      </section>

      <footer className="mt-auto border-t border-zinc-900 py-6 text-center text-xs text-zinc-500">
        {t(
          'ستوري ستوديو — جميع الحقوق محفوظة © 2026',
          'Story Studio — All rights reserved © 2026'
        )}
      </footer>
    </div>
  );
};

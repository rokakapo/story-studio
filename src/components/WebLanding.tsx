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

const STAGES = [
  {
    step: '01',
    title: 'الفكرة والخطاف الافتتاحي (Hook)',
    desc: 'صياغة الـ Logline والنغمة البصرية وأبعاد الكادر مع خانة مخصصة لأول 15 ثانية تجذب المشاهد.',
    icon: <Flame className="w-5 h-5 text-orange-400" />,
  },
  {
    step: '02',
    title: 'الشخصيات والكاركتر شيت',
    desc: 'لوحة مرجعية كاملة: Hero Image، زوايا الجسم، الرأس، التعبيرات، الوضعيات، الألوان والخامات.',
    icon: <LayoutTemplate className="w-5 h-5 text-sky-400" />,
  },
  {
    step: '03',
    title: 'تفكيك المشاهد والحركة',
    desc: 'ترتيب المشاهد وربط الشخصيات والموقع والإضاءة والحوار والإكسسوارات بوضوح تام.',
    icon: <ScrollText className="w-5 h-5 text-studio-yellow" />,
  },
  {
    step: '04',
    title: 'الستوري بورد والـ Animatic',
    desc: 'بطاقات بصرية وجدول Shot List مع معاينة متحركة بالتسلسل الزمني قبل يوم التصوير.',
    icon: <Camera className="w-5 h-5 text-emerald-400" />,
  },
  {
    step: '05',
    title: 'فريق العمل والصلاحيات',
    desc: 'أدوار محددة (مخرج، كاتب، منتج، مدير تصوير، رسام ستوري بورد، مشاهد) مع مزامنة فورية.',
    icon: <Users2 className="w-5 h-5 text-rose-400" />,
  },
  {
    step: '06',
    title: 'الملفات السحابية (R2)',
    desc: 'تخزين آمن للنصوص والمراجع الصوتية والبصرية متزامن لحظياً بين الويب والديسكتوب.',
    icon: <FolderOpen className="w-5 h-5 text-purple-400" />,
  },
];

export const WebLanding: React.FC<WebLandingProps> = ({ onOpenAuth }) => {
  const [release, setRelease] = useState<LatestReleaseInfo | null>(null);
  const visitorOS = detectVisitorOS();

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
      direct: Boolean(release?.windowsUrl),
      recommended: visitorOS === 'windows',
    },
    {
      id: 'linux-appimage',
      label: 'Linux (.AppImage)',
      href: release?.linuxAppImageUrl ?? RELEASES_FALLBACK_URL,
      direct: Boolean(release?.linuxAppImageUrl),
      recommended: visitorOS === 'linux',
    },
    {
      id: 'linux-deb',
      label: 'Linux (.deb)',
      href: release?.linuxDebUrl ?? RELEASES_FALLBACK_URL,
      direct: Boolean(release?.linuxDebUrl),
      recommended: false,
    },
    {
      id: 'mac',
      label: 'macOS (.dmg)',
      href: release?.macUrl ?? RELEASES_FALLBACK_URL,
      direct: Boolean(release?.macUrl),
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
              <div className="font-bold text-base leading-tight">ستوري ستوديو</div>
              <div className="text-[11px] text-zinc-400">منصة تطوير وإنتاج الأفلام</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center gap-2 transition"
          >
            <LogIn className="w-4 h-4" />
            دخول للاستوديو
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-16 pb-14 text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-semibold">
          <Cloud className="w-3.5 h-3.5" />
          مزامنة لحظية بين تطبيق الديسكتوب والويب عبر Cloudflare
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.25] max-w-3xl mx-auto">
          طوّر فيلمك من <span className="text-studio-yellow">الفكرة</span> إلى{' '}
          <span className="text-studio-yellow">الستوري بورد</span> في مكان واحد
        </h1>

        <p className="text-zinc-400 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
          بيئة عربية متكاملة للمخرجين والكتّاب وفرق الإنتاج. اعمل على تطبيق الديسكتوب أوفلاين
          وتابع كل تعديل فورياً من المتصفح مع فريقك على نفس الحساب.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-7 py-3.5 rounded-xl bg-studio-yellow hover:bg-studio-yellow-hover text-zinc-950 font-bold text-sm flex items-center gap-2 transition shadow-lg shadow-yellow-500/10"
          >
            <Monitor className="w-4 h-4" />
            افتح الاستوديو على الويب
          </button>

          <a
            href="#downloads"
            className="px-6 py-3.5 rounded-xl border border-zinc-700 hover:border-zinc-500 text-zinc-200 font-semibold text-sm flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            تحميل تطبيق الديسكتوب
          </a>
        </div>
      </section>

      {/* Workflow Grid */}
      <section className="max-w-6xl mx-auto px-6 py-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {STAGES.map((stage) => (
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
            <h2 className="text-2xl font-bold">نسخة سطح المكتب (Electron)</h2>
            {release?.tag && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-studio-yellow/15 text-studio-yellow border border-studio-yellow/40">
                {release.tag}
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-400 max-w-xl mx-auto">
            تعمل أوفلاين وتزامن تلقائياً مع نسخة الويب وفريق العمل. اختر نظام التشغيل الخاص بك
            للتحميل المباشر من أحدث إصدار على GitHub Releases:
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
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/15">لجهازك</span>
                )}
              </a>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">
            تُبنى نسخ التثبيت وتُحدّث روابطها تلقائياً عند نشر أي إصدار جديد على{' '}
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
        ستوري ستوديو — مزامنة سحابية آمنة عبر Cloudflare Workers + D1 + R2 + Durable Objects
      </footer>
    </div>
  );
};

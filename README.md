# ستوري ستوديو — Story Studio Desktop

تطبيق سطح مكتب عربي (**RTL**) مبني بـ **Electron + React + TypeScript + Tailwind CSS** لتطوير الأفلام والستوري بورد من الفكرة حتى الإنتاج، مع دعم جاهز للتخزين والمزامنة عبر **Cloudflare R2 + Workers** والتوزيع على **Linux / Windows / macOS** عبر **GitHub Releases**.

## الأقسام المتاحة
1. **الفكرة والرؤية البصرية:** Logline، النوع، النغمة، أبعاد الكادر، الملخص، الكلمات المفتاحية.
2. **الشخصيات:** ملفات الشخصيات وربطها التلقائي بالمشاهد.
3. **المشاهد والحركة:** تفكيك المشاهد (إعادة ترتيب، داخلي/خارجي، الوقت، الموقع، الإضاءة، الحركة، الحوار، الإكسسوارات).
4. **الستوري بورد وقائمة اللقطات (Shot List):** بطاقات لقطات مع رفع الصور/الرسومات، جدول Shot List، ومعاينة **Animatic** متحركة.
5. **فريق العمل:** إدارة الأعضاء والأدوار والصلاحيات.
6. **الملفات وتخزين Cloudflare R2:** إضافة الملفات من الجهاز عبر نافذة Electron الأصلية، تصنيفها، وربطها بالمشاهد.

## التشغيل المحلي

```bash
npm install
npm start
```

## بناء ملفات التثبيت

- **Linux (`.AppImage` / `.deb`):** `npm run dist:linux`
- **Windows (`.exe`):** `npm run dist:win`
- **macOS (`.dmg`):** `npm run dist:mac`

## البناء التلقائي عبر GitHub Actions
يوجد ملف جاهز في `.github/workflows/release.yml` يقوم ببناء نسخ Linux و Windows و macOS تلقائياً عند رفع Tag جديد يبدأ بـ `v` (مثال: `v0.1.0`).

راجع [`cloudflare/README.md`](cloudflare/README.md) لبنية الربط الآمن مع **Cloudflare R2 + Workers + D1**.

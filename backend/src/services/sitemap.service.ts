// backend/src/services/sitemap.service.ts
//
// خريطة الموقع — تُبنى من قاعدة البيانات لا من ملف ثابت.
//
// واجهات التجّار هي معظم محتوى المنصة القابل للفهرسة، وهي تتغيّر يومياً:
// ملف ثابت يصير قديماً بعد أول متجر جديد. ولأن التطبيق يُصيَّر في المتصفح،
// لا تجد الزواحف روابط الواجهات بالتنقّل — الخريطة هي طريقها الوحيد إليها.
//
// المتاجر الموقوفة لا تُدرَج: رابط يُرجع صفحة «غير موجود» في الخريطة يُنقص
// ثقة الزاحف بها كلها.

import prisma from './prisma';
import { getDirectory } from './souq.service';
import { resolveBusinessSeo } from './seo.service';
// الرابط بالاسم نفسه الذي تحوّل إليه الحافّة — انظر productSlug.ts
import { productParam } from '../utils/productSlug';
import { LONG_TTL_MS, createDataCache } from '../utils/dataCache';

const SITE = 'https://shamstores.com';

/**
 * صفحات المنصة الثابتة وأولويتها النسبية.
 *
 * لا صفحات دخولٍ ولا تسجيل: نماذج بلا محتوى يُبحث عنه، يعدّها الزاحف
 * رقيقةً فتُنقص ثقته بالخريطة كلها. وكانت `/user/login` بعنوان المنصّة العامّ.
 *
 * `updated` تاريخٌ ثابت يتغيّر مع المحتوى لا مع النشر: تاريخٌ يتجدّد بلا تغيير
 * يجعل جوجل يتجاهل lastmod كلّه. صفحات الهبوط تطابق `updated` في landing.json
 * (اختبار landingContent.test.ts)، والبقيّة تُحدَّث هنا حين يتغيّر نصّها.
 * `/souq` بلا تاريخ: محتواها يتغيّر يومياً.
 */
export const STATIC_PAGES: Array<{ path: string; priority: string; changefreq: string; updated?: string }> = [
  { path: '/', priority: '1.0', changefreq: 'weekly', updated: '2026-12-21' },
  { path: '/platform', priority: '0.9', changefreq: 'monthly', updated: '2026-12-17' },
  // صفحات الهبوط للكلمات المهمة — frontend/src/content/landing.json
  { path: '/menu-qr', priority: '0.9', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/online-store-syria', priority: '0.9', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/pricing', priority: '0.8', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/restaurant-online-ordering', priority: '0.8', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/cafe-menu', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/clothing-store', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/electronics-store', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/beauty-store', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/pharmacy-online', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  { path: '/grocery-online', priority: '0.7', changefreq: 'monthly', updated: '2026-12-19' },
  // «سوق شام ستورز» — الصفحة العامّة الوحيدة التي تتغيّر يومياً على نطاق المنصّة
  { path: '/souq', priority: '0.9', changefreq: 'daily' },
  { path: '/about', priority: '0.6', changefreq: 'monthly', updated: '2026-12-18' },
  { path: '/contact', priority: '0.6', changefreq: 'monthly', updated: '2026-12-18' },
  { path: '/faq', priority: '0.6', changefreq: 'monthly', updated: '2026-12-18' },
  { path: '/terms', priority: '0.3', changefreq: 'yearly', updated: '2026-12-18' },
  { path: '/privacy', priority: '0.3', changefreq: 'yearly', updated: '2026-12-18' }
];

/**
 * الأدلّة المنشورة — frontend/src/content/guides. **المسوّدة لا تُدرج** (هي
 * noindex على الحافّة). حين يُنشر دليل (draft: false) يُضاف هنا بتاريخ
 * `updated` نفسه؛ اختبار backend/tests/landingContent.test.ts يتأكد من التطابق.
 * و/guides نفسها تدخل الخريطة مع أوّل دليلٍ منشور، فقبله هي فهرسٌ فارغ.
 */
export const GUIDE_PAGES: Array<{ slug: string; updated: string }> = [
  { slug: 'how-to-create-online-store-syria', updated: '2026-12-22' },
  { slug: 'how-to-make-qr-menu', updated: '2026-12-22' },
  { slug: 'online-payment-syria', updated: '2026-12-22' },
  { slug: 'usd-pricing-syp-sales', updated: '2026-12-22' },
  { slug: 'delivery-fees-syria', updated: '2026-12-22' },
  { slug: 'whatsapp-vs-online-store', updated: '2026-12-22' }
];

/** الحد الأقصى لروابط ملف واحد في معيار sitemap هو ٥٠ ألفاً */
const MAX_URLS = 45000;

const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const urlEntry = (loc: string, lastmod?: Date | null, changefreq = 'weekly', priority = '0.8') =>
  [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    lastmod ? `    <lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : null,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority}</priority>`,
    '  </url>'
  ]
    .filter(Boolean)
    .join('\n');

export const buildSitemap = async (onPartial?: () => void): Promise<string> => {
  const entries: string[] = STATIC_PAGES.map(({ path, priority, changefreq, updated }) =>
    urlEntry(`${SITE}${path}`, updated ? new Date(updated) : null, changefreq, priority)
  );
  if (GUIDE_PAGES.length) {
    const newest = GUIDE_PAGES.map((g) => g.updated).sort().pop();
    entries.push(urlEntry(`${SITE}/guides`, newest ? new Date(newest) : null, 'weekly', '0.7'));
    for (const g of GUIDE_PAGES) {
      entries.push(urlEntry(`${SITE}/guides/${g.slug}`, new Date(g.updated), 'monthly', '0.7'));
    }
  }

  try {
    const businessSelect = {
      id: true,
      name: true,
      slug: true,
      subdomain: true,
      customDomain: true,
      customDomainVerified: true,
      seoSettings: true,
      updatedAt: true
    } as const;
    const [restaurants, stores] = await Promise.all([
      prisma.restaurant.findMany({ where: { isActive: true }, select: businessSelect, take: 5000 }),
      prisma.store.findMany({ where: { isActive: true }, select: businessSelect, take: 5000 })
    ]);

    // العنوان من resolveBusinessSeo نفسها التي تكتب `canonical` في الصفحة:
    // خريطةٌ تقول رابطاً والصفحة تقول غيره يجعل جوجل يتجاهل الاثنين.
    // ومن طلب التاجر إخفاءه (`noindex`) لا يُدرَج هو ولا منتجاته.
    const origins = new Map<string, string>();
    const slugs = new Map<string, string>();
    for (const [type, list] of [['restaurant', restaurants], ['store', stores]] as const) {
      for (const business of list) {
        const seo = resolveBusinessSeo(business, type);
        if (seo.noindex) continue;
        const origin = seo.canonical.replace(/\/$/, '');
        origins.set(`${type}:${business.id}`, origin);
        slugs.set(`${type}:${business.id}`, business.slug);
        // النطاق الفرعي هو العنوان القانوني للواجهة — وهو ما يضعه التاجر في
        // إعلاناته، فالفهرسة عليه لا على مسار فرعي في النطاق الرئيسي
        entries.push(urlEntry(`${origin}/`, business.updatedAt, 'daily', '0.7'));
      }
    }

    // **صفحات المنتجات والوجبات** — هي ما يبحث عنه الناس فعلاً («عسل جبلي
    // جردي»، «شاورما فراريج»). كانت الخريطة تقف عند واجهة كل متجر، فلم يكن
    // للزاحف طريقٌ إليها: الواجهة تُصيَّر في المتصفح وروابطها لا تظهر في HTML.
    //
    // الروابط على نطاق المتجر لا على shamstores.com. جوجل يقبلها من خريطة
    // هذا النطاق ما دام النطاق كلّه موثَّقاً في Search Console (خاصيّة Domain).
    const room = Math.max(0, MAX_URLS - entries.length - 100);
    const [products, items] = await Promise.all([
      prisma.product.findMany({
        where: { isAvailable: true, store: { isActive: true } },
        select: { id: true, name: true, storeId: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: room
      }),
      prisma.menuItem.findMany({
        where: { isAvailable: true, restaurant: { isActive: true } },
        select: { id: true, name: true, restaurantId: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: room
      })
    ]);

    let added = 0;
    for (const product of products) {
      const origin = origins.get(`store:${product.storeId}`);
      if (!origin || added >= room) continue;
      entries.push(urlEntry(`${origin}/product/${encodeURIComponent(productParam(product.id, product.name))}`, product.updatedAt, 'weekly', '0.6'));
      added++;
    }
    // **الوجبة على مسار المنصّة لا على نطاق المطعم.** صفحتها المستقلّة لا
    // توجد إلا في `shamstores.com/<slug>/item/<id>` (انظر
    // functions/[slug]/item و_productSeo.js) وهناك `canonical` نفسه. كانت
    // الخريطة تضعها على `<sub>.shamstores.com/item/<id>` — والنطاق الفرعيّ لا
    // مسار له بهذا الشكل، فيحوّل الزائر إلى الواجهة: رابطٌ في الخريطة
    // يقول أصله غيره.
    for (const item of items) {
      const key = `restaurant:${item.restaurantId}`;
      const slug = slugs.get(key);
      if (!origins.has(key) || !slug || added >= room) continue;
      entries.push(
        urlEntry(`${SITE}/${encodeURIComponent(slug)}/item/${encodeURIComponent(productParam(item.id, item.name))}`, item.updatedAt, 'weekly', '0.5')
      );
      added++;
    }

    // صفحات المحافظات في السوق — ما فيه ثلاثة متاجر فأكثر: صفحةٌ بمتجرٍ أو
    // اثنين يعدّها الزاحف محتوىً رقيقاً فيخفض ثقته بالباقي، وهي noindex
    // على الحافّة حتى تمتلئ (SOUQ_MIN_STORES في functions/_souqSeo.js)
    const perGovernorate = new Map<string, number>();
    for (const b of await getDirectory()) {
      if (b.governorate) perGovernorate.set(b.governorate, (perGovernorate.get(b.governorate) || 0) + 1);
    }
    const souqGovernorates = [...perGovernorate].filter(([, n]) => n >= 3).map(([code]) => code);
    for (const code of souqGovernorates) {
      entries.push(urlEntry(`${SITE}/souq/${code}`, null, 'daily', '0.7'));
    }
  } catch (error) {
    // خريطة بالصفحات الثابتة خير من خطأ ٥٠٠ يجعل الزاحف يهجرها
    console.error('تعذّر إدراج واجهات التجّار في خريطة الموقع:', error);
    onPartial?.();
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries.join('\n'),
    '</urlset>'
  ].join('\n');
};

const sitemapCache = createDataCache<string>({ ttlMs: LONG_TTL_MS });

class PartialSitemapError extends Error {
  constructor(public readonly xml: string) {
    super('partial sitemap');
  }
}

/** الخريطة من الذاكرة. والناقصة تُخدم ولا تُحفظ: عطلُ لحظةٍ لا يُخفي المتاجر يوماً */
export const getSitemap = async (): Promise<string> => {
  try {
    return await sitemapCache('xml', async () => {
      let partial = false;
      const xml = await buildSitemap(() => { partial = true; });
      if (partial) throw new PartialSitemapError(xml);
      return xml;
    });
  } catch (error) {
    if (error instanceof PartialSitemapError) return error.xml;
    throw error;
  }
};

export default { buildSitemap, getSitemap };

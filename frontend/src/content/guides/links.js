// frontend/src/content/guides/links.js
//
// روابط الأدلّة بلا نصوصها — لما يقع في كل صفحة (التذييل، الرئيسية، صفحات
// الهبوط). index.js يجلب نصوص الأدلة كاملةً فيبقى لقطعة GuidesPage وحدها.
//
// **لا رابط إلى مسوّدة:** صفحةٌ noindex لم تُراجَع بعد. حين يصير draft هنا
// false (مع ملفّ الدليل نفسه) تظهر روابطه في كل مكانٍ دفعةً واحدة.
// backend/tests/landingContent.test.ts يتأكد أن القائمة تطابق ملفّات الأدلة.

import links from './_links.json';

/** «الأدلة» في التذييل والتنقّل: تظهر مع أوّل دليلٍ منشور */
export const hasPublishedGuides = links.some((g) => !g.draft);

/** أسماء أدلّة (`guides` في landing.json) ← روابط المنشور منها */
export const guideLinks = (slugs = []) =>
  slugs
    .map((slug) => links.find((g) => g.slug === slug && !g.draft))
    .filter(Boolean)
    .map((g) => ({ href: `/guides/${g.slug}`, label: g.h1 }));

const isDraftLink = (href) => links.some((g) => g.draft && href === `/guides/${g.slug}`);

/** «اقرأ أيضاً» في الدليل: المسوّدة تعرض كل روابطها للمراجعة، والمنشور لا يربط بمسوّدة */
export const relatedLinks = (guide) => guide.related.filter((r) => guide.draft || !isDraftLink(r.href));

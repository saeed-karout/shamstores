// frontend/src/content/guides/index.js
//
// قائمة الأدلة بترتيب عرضها في /guides. مصدرٌ واحد يقرؤه المتصفّح
// (pages/GuidesPage.tsx) والزاحف (functions/_platformSeo.js).
//
// **draft: true** يعني: الصفحة تُفتح برابطها للمراجعة لكنها noindex، ولا
// تظهر في فهرس /guides ولا في خريطة الموقع ولا في llms.txt.
// للنشر: draft إلى false هنا وفي _links.json، وحدّث updated، وأضف الدليل إلى
// GUIDE_PAGES في backend/src/services/sitemap.service.ts (اختبارٌ هناك يتأكد
// من تطابق الثلاثة).
//
// **لا يُستورد هذا الملفّ في الحزمة الرئيسية** (التذييل، الرئيسية، صفحات
// الهبوط): نصوص الأدلة كاملةً هنا، فتبقى في قطعة GuidesPage وحدها. روابطها
// من بقيّة الصفحات تأتي من links.js: العناوين وحدها، والمنشور فقط.
//
// online-store-license-syria.json ليس هنا عمداً: ملفٌّ فارغ ينتظر مختصاً.

import howToCreateOnlineStore from './how-to-create-online-store-syria.json';
import onlinePayment from './online-payment-syria.json';
import qrMenu from './how-to-make-qr-menu.json';
import usdPricing from './usd-pricing-syp-sales.json';
import deliveryFees from './delivery-fees-syria.json';
import whatsappVsStore from './whatsapp-vs-online-store.json';
import meta from './_index.json';

export const GUIDES_META = meta;

export const GUIDES = [howToCreateOnlineStore, qrMenu, onlinePayment, usdPricing, deliveryFees, whatsappVsStore];

export const guideBySlug = (slug) => GUIDES.find((g) => g.slug === slug) || null;

/** ما يُعرض للزوّار في الفهرس ويدخل الخريطة وllms.txt */
export const publishedGuides = GUIDES.filter((g) => !g.draft);

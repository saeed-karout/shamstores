// backend/src/config/souq.ts
//
// «سوق شام ستورز» — تصنيفات الدليل العامّ وأوزان ترتيبه.
//
// **لماذا قائمةٌ مغلقة لا نصٌّ حرّ:** التصنيف هنا فلترٌ يضغطه الزبون، ونصٌّ
// حرّ يصير «ملابس» و«ألبسة» و«أزياء» لثلاثة متاجر تبيع الشيء نفسه — فيختار
// الزبون واحداً ولا يرى الآخرَين. والرمز لاتينيّ للسبب نفسه في config/syria.ts:
// يُخزَّن ويمرّ في الروابط.
//
// **والأوزان هنا لا في الخدمة:** كي تُقرأ وتُراجَع في موضعٍ واحد، ويُعرض
// شرحها للزبون والتاجر كما هي — لا ترتيب خفيّ لا يعرف أحد سببه.

export interface SouqCategory {
  code: string;
  name: string;
  nameEn: string;
  /** لأيّ نوع نشاطٍ يصلح — المطعم لا يُصنَّف «إلكترونيات» */
  kinds: Array<'store' | 'restaurant'>;
}

export const SOUQ_CATEGORIES: SouqCategory[] = [
  { code: 'restaurants', name: 'مطاعم', nameEn: 'Restaurants', kinds: ['restaurant'] },
  { code: 'cafes', name: 'مقاهٍ وحلويات', nameEn: 'Cafés & sweets', kinds: ['restaurant', 'store'] },
  { code: 'fashion', name: 'أزياء وأحذية', nameEn: 'Fashion & shoes', kinds: ['store'] },
  { code: 'electronics', name: 'إلكترونيات وجوالات', nameEn: 'Electronics & phones', kinds: ['store'] },
  { code: 'beauty', name: 'تجميل وعناية', nameEn: 'Beauty & care', kinds: ['store'] },
  { code: 'grocery', name: 'بقالة ومواد غذائية', nameEn: 'Grocery & food', kinds: ['store', 'restaurant'] },
  { code: 'home', name: 'منزل ومطبخ', nameEn: 'Home & kitchen', kinds: ['store'] },
  { code: 'kids', name: 'أطفال وألعاب', nameEn: 'Kids & toys', kinds: ['store'] },
  { code: 'health', name: 'صحة وصيدلية', nameEn: 'Health & pharmacy', kinds: ['store'] },
  { code: 'sports', name: 'رياضة', nameEn: 'Sports', kinds: ['store'] },
  { code: 'books', name: 'كتب وقرطاسية', nameEn: 'Books & stationery', kinds: ['store'] },
  { code: 'gifts', name: 'هدايا وإكسسوارات', nameEn: 'Gifts & accessories', kinds: ['store'] },
  { code: 'other', name: 'أخرى', nameEn: 'Other', kinds: ['store', 'restaurant'] }
];

const BY_CODE = new Map(SOUQ_CATEGORIES.map((c) => [c.code, c]));

export const isSouqCategory = (code: unknown): code is string => typeof code === 'string' && BY_CODE.has(code);

// ==================== تصنيف المنتج في السوق ====================
//
// تصنيف النشاط وحده لا يكفي: متجرٌ واحد يبيع ثياباً وأدوات مطبخ وزينة،
// فيضيع نصف ما يبيعه تحت «أخرى». فلكلّ قسمٍ من أقسام التاجر تصنيفٌ في
// السوق: يختاره التاجر، وإلا يُخمَّن من اسم القسم، وإلا يرث تصنيف النشاط.
//
// التخمين كلماتٌ مفتاحية لا ذكاء: يخطئ أحياناً، والتاجر يصحّحه من لوحته.
// الأولوية لترتيب الجدول: أول تصنيفٍ تطابقه كلمةٌ يفوز.

const CATEGORY_KEYWORDS: Array<[string, string[]]> = [
  ['electronics', ['هاتف', 'هواتف', 'جوال', 'موبايل', 'حاسوب', 'حواسيب', 'لابتوب', 'كمبيوتر', 'شاش', 'كاميرا', 'كاميرات', 'صوتيات', 'سماع', 'ساعات ذكي', 'ساعه ذكي', 'شاحن', 'الكترون', 'تابلت', 'العاب فيديو', 'phone', 'laptop', 'electronic', 'audio', 'camera']],
  ['beauty', ['عطر', 'عطور', 'مكياج', 'ميكب', 'تجميل', 'عنايه', 'بشره', 'شعر', 'اظافر', 'perfume', 'makeup', 'beauty', 'skin']],
  ['kids', ['اطفال', 'طفل', 'بيبي', 'رضع', 'العاب', 'لعب', 'kids', 'baby', 'toys']],
  ['fashion', ['البسه', 'ملابس', 'ازياء', 'فستان', 'فساتين', 'رجالي', 'نسائي', 'احذيه', 'حذاء', 'شنط', 'حقائب', 'حقيبه', 'مانطو', 'جاكيت', 'قميص', 'بنطال', 'عبايه', 'سيت', 'طلعه', 'حجاب', 'fashion', 'clothes', 'shoes', 'bags', 'dress']],
  ['grocery', ['عسل', 'بهارات', 'توابل', 'زهورات', 'اعشاب', 'غذاء', 'مواد غذائيه', 'بقاله', 'زيت', 'زيتون', 'مكسرات', 'تمور', 'قهوه', 'شاي', 'ارز', 'حبوب', 'مونه', 'honey', 'spices', 'grocery', 'food']],
  ['cafes', ['حلويات', 'حلو', 'كيك', 'معجنات', 'شوكولا', 'بوظه', 'مشروبات', 'sweets', 'cake', 'dessert']],
  ['home', ['منزل', 'منزليه', 'مطبخ', 'اواني', 'طاوله', 'طاولات', 'اغطيه', 'مفارش', 'ديكور', 'زينه', 'اثاث', 'سجاد', 'ستائر', 'بليكسي', 'تنظيف', 'home', 'kitchen', 'decor']],
  ['health', ['صيدليه', 'دواء', 'ادويه', 'صحه', 'فيتامين', 'مكملات', 'طبي', 'pharmacy', 'health', 'vitamin']],
  ['sports', ['رياضه', 'رياضي', 'جيم', 'لياقه', 'دراجه', 'sport', 'fitness', 'gym']],
  ['books', ['كتب', 'كتاب', 'قرطاسيه', 'دفاتر', 'اقلام', 'مكتبه', 'books', 'stationery']],
  ['gifts', ['هدايا', 'هديه', 'اكسسوار', 'اكسسوارات', 'طواق', 'سلاسل', 'مجوهرات', 'ذهب', 'فضه', 'gift', 'accessor', 'jewel']]
];

/** تطبيقٌ خفيف يكفي للمطابقة: همزات، تاء مربوطة، ألف مقصورة، تشكيل */
const fold = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

const FOLDED_KEYWORDS = CATEGORY_KEYWORDS.map(([code, words]) => [code, words.map(fold)] as const);

/** تخمين تصنيف السوق من اسم قسم التاجر — null إن لم تطابق كلمة */
export const guessSouqCategory = (categoryName: unknown): string | null => {
  if (typeof categoryName !== 'string' || !categoryName.trim()) return null;
  const name = fold(categoryName);
  for (const [code, words] of FOLDED_KEYWORDS) {
    if (words.some((w) => name.includes(w))) return code;
  }
  return null;
};

/** تصنيفات السوق المسموحة لأقسام نشاطٍ من هذا النوع */
export const souqCategoriesFor = (type: 'store' | 'restaurant'): SouqCategory[] =>
  SOUQ_CATEGORIES.filter((c) => c.kinds.includes(type));

/**
 * تصنيف المنتج في السوق: اختيار التاجر لقسمه، ثم التخمين من اسم القسم،
 * ثم تصنيف النشاط.
 */
export const productSouqCategory = (
  category: { name?: string | null; souqCategory?: string | null } | null | undefined,
  businessCategory: string
): string => {
  if (category?.souqCategory && isSouqCategory(category.souqCategory)) return category.souqCategory;
  return guessSouqCategory(category?.name) || businessCategory;
};

/** تصنيف من لم يختر — المطعم مطعم، والمتجر «أخرى» حتى يختار */
export const defaultSouqCategory = (type: 'store' | 'restaurant'): string =>
  type === 'restaurant' ? 'restaurants' : 'other';

/**
 * أوزان الترتيب — مجموعها الأقصى نحو ١٠٠، وكلٌّ منها يُشرح في الواجهة.
 *
 * **الاشتراك المدفوع أكبرها لكنه ليس كلّها:** متجرٌ مجانيّ نشط بطلباتٍ
 * وتقييمات يسبق مدفوعاً خاملاً بلا منتجات. ولولا ذلك لصار الترتيب إعلاناً
 * مدفوعاً متنكّراً في هيئة «الأفضل» — وهذا ما لا نفعله. والأولوية المدفوعة
 * مذكورةٌ صراحةً في شرح الترتيب على الصفحة.
 */
export const SOUQ_WEIGHTS = {
  /** خطة مدفوعة سارية */
  paidPlan: 30,
  /** الطلبات في آخر ٣٠ يوماً — لوغاريتمياً: المئة الأولى تُحسب، الألف لا تبتلع الباقي */
  recentOrders: 25,
  /** التقييمات: المتوسّط مرجَّحاً بعددها — خمسة نجوم من تقييمٍ واحد لا تكفي */
  reviews: 15,
  /** اكتمال الواجهة: شعار وغلاف ووصف وعدد معروضات */
  completeness: 15,
  /** التحديث الأخير — نشاطٌ حيّ لا واجهةٌ منسيّة */
  freshness: 5,
  /** شارة «موثَّق» إن وُجدت */
  verified: 10
} as const;

/** نافذة «الطلبات الأخيرة» */
export const SOUQ_ORDERS_WINDOW_DAYS = 30;

/** أقلّ عددٍ من المعروضات كي يُدرَج النشاط — واجهةٌ فارغة تُخيّب من ضغطها */
export const SOUQ_MIN_ITEMS = 1;

export default SOUQ_CATEGORIES;

// frontend/src/utils/productSlug.js
//
// رابط المنتج والصنف المقروء: `/product/كاميرا-فورية-cmxxxx` بدل
// `/product/cmxxxx`. الاسم يقول لجوجل وللزبون ما في الصفحة قبل فتحها،
// والمعرّف في آخره هو ما يُبحث به فعلاً — فتغيير الاسم لا يكسر الرابط.
//
// **ملفّ واحد لطرفين:** الواجهة تستورده، ووظائف الحافّة (`functions/`
// والـ Worker) كذلك — جافاسكربت عاديّة بلا نوع حتى يقرأها الاثنان. ونسخته
// في الخادم (backend/src/utils/productSlug.ts) يجب أن تُخرج الحروف نفسها:
// رابطٌ في الخريطة يختلف عمّا تحوّل إليه الحافّة يصير تحويلاً لا صفحة.

/** حركات التشكيل والتطويل — «شَاي» و«شاي» رابطٌ واحد */
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** معرّفات Prisma (cuid). غيرها يبقى رابطه كما هو بلا اسم */
const CUID = /^c[a-z0-9]{20,32}$/;

const MAX = 60;

/** اسمٌ → مقطع رابط: حروف وأرقام بأيّ لغة، والباقي شَرطة */
export const productSlug = (name) => {
  const slug = String(name || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(MARKS, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= MAX) return slug;
  const cut = slug.slice(0, MAX);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
};

/** ما يوضع بعد `/product/` أو `/item/`: «الاسم-المعرّف»، أو المعرّف وحده */
export const productParam = (id, name) => {
  const key = String(id || '');
  if (!CUID.test(key)) return key;
  const slug = productSlug(name);
  return slug ? `${slug}-${key}` : key;
};

/** العكس: المعرّف من «الاسم-المعرّف» — ومن الرابط القديم (المعرّف وحده) كما هو */
export const idFromParam = (param) => {
  let value = String(param || '');
  try {
    value = decodeURIComponent(value);
  } catch {
    // ترميزٌ معطوب: يبقى كما وصل
  }
  const lastDash = value.lastIndexOf('-');
  if (lastDash < 0) return value;
  const tail = value.slice(lastDash + 1);
  return CUID.test(tail) ? tail : value;
};

/** المقطع مرمَّزاً لوضعه في رابطٍ أو ترويسة `Location` */
export const encodedProductParam = (id, name) => encodeURIComponent(productParam(id, name));

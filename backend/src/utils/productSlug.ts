// backend/src/utils/productSlug.ts
//
// نسخة الخادم من frontend/src/utils/productSlug.js — **يجب أن تبقى مطابقة
// حرفاً بحرف**: الخريطة تكتب الرابط من هنا، والحافّة تحوّل إلى ما تحسبه
// هي. لو اختلفا صار كل رابطٍ في الخريطة تحويلاً لا صفحة.

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const CUID = /^c[a-z0-9]{20,32}$/;
const MAX = 60;

export const productSlug = (name: string | null | undefined): string => {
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

export const productParam = (id: string, name?: string | null): string => {
  const key = String(id || '');
  if (!CUID.test(key)) return key;
  const slug = productSlug(name);
  return slug ? `${slug}-${key}` : key;
};

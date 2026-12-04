import type { LangCode } from '@/hooks/useStorefrontLanguage';

export type LocalizedText = string | null | undefined;

export const localized = (
  locale: LangCode,
  ar?: LocalizedText,
  en?: LocalizedText
): string => {
  const primary = locale === 'ar' ? ar : en;
  const fallback = locale === 'ar' ? en : ar;
  return primary?.trim() || fallback?.trim() || '';
};

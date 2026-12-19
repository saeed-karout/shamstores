// أنواع content/guides/index.js — الملفّ JS لأن الـ Worker ووظائف Pages تستورده أيضاً
import type { Guide } from '@/pages/GuidesPage';

export declare const GUIDES_META: {
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  lead: string;
  empty: string;
};
export declare const GUIDES: Guide[];
export declare const guideBySlug: (slug: string) => Guide | null;
export declare const publishedGuides: Guide[];

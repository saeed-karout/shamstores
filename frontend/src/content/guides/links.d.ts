// أنواع content/guides/links.js — الملفّ JS لأن الـ Worker يستورده أيضاً
interface PageLink {
  href: string;
  label: string;
}

export declare const hasPublishedGuides: boolean;
export declare const guideLinks: (slugs?: string[]) => PageLink[];
export declare const relatedLinks: (guide: { draft: boolean; related: PageLink[] }) => PageLink[];

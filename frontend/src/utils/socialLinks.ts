export type SocialPlatform = 'facebook' | 'instagram';

const SOCIAL_DOMAINS: Record<SocialPlatform, string> = {
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/'
};

export const normalizeSocialUrl = (
  raw: string | null | undefined,
  platform: SocialPlatform
): string | null => {
  const value = raw?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;

  const handle = value.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
  return handle ? `${SOCIAL_DOMAINS[platform]}${handle}` : null;
};

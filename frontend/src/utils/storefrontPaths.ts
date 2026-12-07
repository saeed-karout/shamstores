import { isStorefrontHost } from './subdomain';

export const getStorefrontPath = (slug?: string, section?: 'cart' | 'favorites'): string => {
  const prefix = isStorefrontHost() ? '' : slug ? `/${encodeURIComponent(slug)}` : '';
  return section ? `${prefix}/${section}` : prefix || '/';
};

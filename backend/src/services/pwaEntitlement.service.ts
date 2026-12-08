import { getPlanFeatureCodes, normalizeFeatureCode } from './entitlement.service';

export interface PwaFeatureAssignment {
  featureCode: string;
  isEnabled: boolean;
  expiresAt: Date | string | null;
}

export const hasActivePwaAssignment = (
  assignments: readonly PwaFeatureAssignment[],
  now = new Date()
): boolean => assignments.some((assignment) => {
  if (!assignment.isEnabled || normalizeFeatureCode(assignment.featureCode) !== 'pwa') return false;
  if (!assignment.expiresAt) return true;

  const expiresAt = new Date(assignment.expiresAt).getTime();
  return Number.isFinite(expiresAt) && expiresAt >= now.getTime();
});

export const hasPaidPwaPlan = (plan: unknown): boolean => {
  if (!plan || typeof plan !== 'object') return false;

  const price = Number((plan as { price?: unknown }).price);
  if (!Number.isFinite(price) || price <= 0) return false;

  return getPlanFeatureCodes(plan).some((featureCode) => normalizeFeatureCode(featureCode) === 'pwa');
};

export const getPwaPromptMessage = (enabled: boolean, message: string | null): string | null =>
  enabled ? message?.trim() || null : null;

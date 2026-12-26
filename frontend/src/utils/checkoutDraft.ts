export interface CheckoutDraft {
  customerName?: string;
  customerPhone?: string;
  orderNotes?: string;
  address?: string;
  governorate?: string;
  orderType?: string;
  paymentMethod?: string;
  deliveryLocation?: {
    lat: number;
    lng: number;
    address?: string;
  } | null;
}

const keyFor = (businessType: 'store' | 'restaurant', businessId: string) =>
  `checkout-draft:${businessType}:${businessId}`;

export const readCheckoutDraft = (
  businessType: 'store' | 'restaurant',
  businessId?: string | null
): CheckoutDraft | null => {
  if (!businessId) return null;
  try {
    const raw = localStorage.getItem(keyFor(businessType, businessId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

export const writeCheckoutDraft = (
  businessType: 'store' | 'restaurant',
  businessId: string | null | undefined,
  draft: CheckoutDraft
): void => {
  if (!businessId) return;
  try {
    localStorage.setItem(keyFor(businessType, businessId), JSON.stringify(draft));
  } catch {
    // private browsing or storage quotas should not block checkout
  }
};

export const clearCheckoutDraft = (
  businessType: 'store' | 'restaurant',
  businessId?: string | null
): void => {
  if (!businessId) return;
  try {
    localStorage.removeItem(keyFor(businessType, businessId));
  } catch {
    // storage cleanup is best effort
  }
};

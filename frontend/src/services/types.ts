export interface User {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'owner' | 'staff' | 'user' | 'delivery_driver';
  restaurantId?: string;
  storeId?: string;
  phone?: string;
  whatsapp?: string;
  isActive: boolean;
  lastLogin?: string;
  createdAt: string;
  updatedAt: string;
  restaurant?: Restaurant;
  store?: Store;
}

export interface BusinessBranchSummary {
  id: string;
  name: string;
  slug: string;
  subdomain?: string | null;
  customDomain?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  plan?: {
    id: string;
    name: string;
    price: number;
  } | null;
  linkLabel: string;
  linkType: 'custom_domain' | 'subdomain' | 'slug';
}
  
  export interface Restaurant {
    id: string;
    planId: string;
    name: string;
    slug: string;
    email: string;
    phone?: string;
    whatsapp?: string;
    address?: string;
    description?: string;
    logo?: string;
    coverImage?: string;
    openingHours?: any;
    instagram?: string;
    facebook?: string;
    tiktok?: string;
    primaryColor: string;
    secondaryColor: string;
    backgroundColor: string;
    textColor: string;
    fontFamily: string;
    templateId: number;
    isActive: boolean;
    setupCompleted?: boolean;
    subscriptionStart?: string;
    subscriptionEnd?: string;
    createdAt: string;
    updatedAt: string;
    plan?: Plan;
    userId?: string;
    subdomain?: string;
    customDomain?: string;
    branchLabel?: string;
    branchLinkType?: 'custom_domain' | 'subdomain' | 'slug';
    linkedBranches?: BusinessBranchSummary[];
  }

export interface Store {
  id: string;
  planId: string;
  name: string;
  slug: string;
  phone?: string;
  address?: string;
  setupCompleted?: boolean;
}
  
  // frontend/src/services/types.ts
export interface Plan {
  id: string;
  name: string;
  slug: string;
  description?: string;
  price: number;
  
  // حدود المطعم
  maxMenuItems: number;
  maxTables: number;
  maxStaff: number;
  
  // حدود المتجر
  maxProducts: number;
  maxOrders: number;
  maxUsers: number;
  maxRestaurants: number;
  maxStores: number;
  
  // ميزات المطعم والمتجر
  hasWhatsapp: boolean;
  hasOnlineOrders: boolean;
  hasCustomDomain: boolean;
  hasAnalytics: boolean;
  hasTableQr: boolean;
  hasMultiLanguage: boolean;
  hasPromotions: boolean;
  hasCoupons: boolean;
  hasMarketing: boolean;
  
  // ميزات المتجر الخاصة
  hasInventory: boolean;
  hasReturns: boolean;
  hasReviews: boolean;
  hasWishlist: boolean;
  hasCompare: boolean;
  hasSeo: boolean;
  hasEmailMarketing: boolean;
  hasAbandonedCart: boolean;
  hasBulkImport: boolean;
  hasApiAccess: boolean;
  hasPrioritySupport: boolean;
  hasBrandingRemoval: boolean;
  
  // حالة الخطة
  isActive: boolean;
  position: number;
  isPopular: boolean;
  
  createdAt: string;
  updatedAt: string;
}
  
  export interface Category {
    id: string;
    restaurantId: string;
    branchId?: string;
    branchLabel?: string;
    name: string;
    nameEn?: string;
    description?: string;
    descriptionEn?: string;
    image?: string;
    sortOrder: number;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    menuItems?: MenuItem[];
  }
  
  export interface MenuItem {
    id: string;
    restaurantId: string;
    branchId?: string;
    branchLabel?: string;
    categoryId: string;
    name: string;
    nameEn?: string;
    description?: string;
    descriptionEn?: string;
    price: number;
    discountedPrice?: number;
    image?: string;
    /// رمز الصنف للكاشير — يُمسح بالباركود. اختياريّ: الوجبات المحضَّرة
    /// لا باركود لها، والعبوات الجاهزة لها.
    sku?: string;
    /// تتبّع المخزون اختياريّ لكل صنف — راجع menuController.normalizeStock
    trackStock?: boolean;
    /// `null`/غائب = لا يُتتبَّع، والصفر = نفد
    stock?: number | null;
    minStockLevel?: number | null;
    isAvailable: boolean;
    isFeatured: boolean;
    sortOrder: number;
    preparationTime?: number;
    calories?: number;
    hasSizes: boolean;
    hasAddons: boolean;
    sizes?: any; // يمكن أن يكون object أو string
    addons?: any; // يمكن أن يكون object أو string
    shareToken: string;
    viewsCount: number;
    ordersCount: number;
    createdAt: string;
    updatedAt: string;
    category?: Category;
    restaurant?: Restaurant;
  }
  
  export interface Table {
    id: string;
    restaurantId: string;
    name: string;
    nameEn?: string;
    qrCode?: string;
    qrSvg?: string;
    seats: number;
    notes?: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    restaurant?: {  // أضف هذا إذا كنت تريد جلب المطعم مع الطاولة
      slug: string;
      name: string;
    };
  }

// أضف هذا في نهاية ملف types.ts
export interface CartItem {
  id: string;
  name: string;
  originalPrice: number; // السعر الأصلي لحساب الخصم
  price: number; // السعر المعروض (بعد خصم العنصر)
  discountedPrice?: number;
  quantity: number;
  image?: string;
  notes?: string;
  size?: string;
  addons?: string[];
  /** القيم المختارة؛ تُرسل للخادم ليعيد تسعيرها من تعريفات المنتج المخزنة */
  selectedOptions?: SelectedCartOption[] | Record<string, string | string[]>;
  /** هوية ثابتة للسطر، حتى لا تندمج تركيبات المنتج المختلفة */
  variantKey?: string;
}

export interface SelectedCartOption {
  name: string;
  nameEn?: string;
  value: string;
  valueEn?: string;
  priceDelta: number;
  colorId?: string;
  hex?: string;
}

export const getCartVariantKey = (item: CartItem): string => {
  const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
  const selected = item.selectedOptions;
  if (Array.isArray(selected) && selected.length > 0) {
    const sorted = selected
      .map(({ name, value }) => [name, value] as const)
      .sort(([nameA, valueA], [nameB, valueB]) => compare(nameA, nameB) || compare(valueA, valueB));
    return `${item.id}::${JSON.stringify(sorted)}`;
  }
  if (selected && !Array.isArray(selected) && Object.keys(selected).length > 0) {
    const sorted: Array<[string, string]> = Object.entries(selected)
      .flatMap(([name, value]) => (Array.isArray(value) ? value.map((label): [string, string] => [name, label]) : [[name, value] as [string, string]]))
      .sort(([nameA, valueA], [nameB, valueB]) => compare(nameA, nameB) || compare(valueA, valueB));
    return `${item.id}::${JSON.stringify(sorted)}`;
  }
  return `${item.id}::${item.size || ''}::${(item.addons || []).slice().sort().join('|')}`;
};
  
  /**
   * يطابق `enum OrderStatus` في المخطط.
   *
   * كان ينقصه `delivering` و`delivered` — وهما حالتان يكتبهما الخادم
   * فعلاً. فكانت شاشة طلبات المطعم تعرضهما بالإنجليزية الخام لأن دالة
   * الترجمة تسقط إلى `default: return status`.
   */
  export type OrderStatus =
    | 'pending'
    | 'preparing'
    | 'ready'
    | 'delivering'
    | 'delivered'
    | 'served'
    | 'cancelled';
  export type PaymentMethod = 'cash' | 'card' | 'online' | 'sham_cash';
  
  export interface Order {
    id: string;
    restaurantId: string;
    tableId?: string;
    orderNumber: string;
    customerName?: string;
    customerPhone?: string;
    status: OrderStatus;
    total: number;
    subtotal?: number;
    discountAmount?: number;
    couponCode?: string;
    notes?: string;
    paymentMethod: PaymentMethod;
    isPaid: boolean;
    createdBy?: string;
    createdAt: string;
    updatedAt: string;
    table?: Table;
    orderItems?: OrderItem[];
    deliveryLocation?: string;
  orderType?: 'dine_in' | 'delivery' | 'takeaway';
  deliveryAddress?: string; // عنوان نصي للتوصيل
  deliveryLat?: number;
  deliveryLng?: number;
  }
  
  export interface OrderItem {
    id: string;
    orderId: string;
    menuItemId: string;
    quantity: number;
    price: number;
    finalPrice?: number;
    size?: string;
    addons?: string | string[];
    selectedOptions?: SelectedCartOption[] | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
    menuItem?: MenuItem;
  }
  export interface LoginRequest {
    email: string;
    password: string;
  }
  
  export interface RegisterRequest {
    name: string;
    email: string;
    password: string;
    phone?: string;
    restaurantName?: string;
  }
  
export interface AuthResponse {
  token?: string | null;
  user: User;
  requiresEmailVerification?: boolean;
}
  
  export interface ApiResponse<T = any> {
    success: boolean;
    data?: T;
    message?: string;
    error?: string;
  }


export interface SubscriptionPlan {
  id: string;
  name: 'free' | 'basic' | 'pos' | 'pro' | 'business' | 'enterprise' | (string & {});
  price: number;
  maxItems: number;
  maxTables: number;
  maxStaff: number;
  hasWhatsapp: boolean;
  hasOnlineOrders: boolean;
  hasCustomDomain: boolean;
  hasAnalytics: boolean;
  hasTableQr: boolean;
  hasMultiLanguage: boolean;
  hasPromotions: boolean;
  hasCoupons: boolean;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  id: string;
  restaurantId: string;
  code: string;
  description?: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrder: number;
  usageLimit: number;
  usedCount: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  restaurantId: string;
  title: string;
  titleEn?: string;
  description?: string;
  descriptionEn?: string;
  image?: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Feature {
  id: string;
  name: string;
  keyName: string;
  description?: string;
  price: number;
  isOneTime: boolean;
  isActive: boolean;
}

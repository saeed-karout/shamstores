// frontend/src/pages/Restaurant/RestaurantPublicMenu.tsx
//
// واجهة المطعم العامة — مبنية على مكونات storefront المشتركة.
// المبادئ: الجوال أولاً، ألوان التاجر عبر متغيرات CSS، والطلب كضيف بلا تسجيل دخول.

import SnowLayer from '@/components/effects/snow/SnowLayer';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useOrderAttemptKey } from '@/hooks/useOrderAttemptKey';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  IoSearchOutline,
  IoClose,
  IoSwapVerticalOutline,
  IoPersonCircleOutline,
  IoReceiptOutline,
  IoCheckmark
} from 'react-icons/io5';

import PublicAdvertisements from '@/components/public/PublicAdvertisements';
import PublicMarketingSections from '@/components/public/PublicMarketingSections';
import StorefrontPopup from '@/components/storefront/StorefrontPopup';
import PublicFooter from '@/components/public/PublicFooter';
import OrderTrackingModal from '@/components/OrderTrackingModal';

import StorefrontLayout, { MINI_HEADER_HEIGHT } from '@/components/storefront/StorefrontLayout';
import StickyCategoryNav from '@/components/storefront/StickyCategoryNav';
import MenuItemListCard, { StorefrontMenuItem } from '@/components/storefront/MenuItemListCard';
import ItemOptionsSheet, { SelectedOptions } from '@/components/storefront/ItemOptionsSheet';
import CartSheet, { StorefrontOrderType, StorefrontPaymentMethod, cartLineKey } from '@/components/storefront/CartSheet';
import { useCheckoutExtras, readCheckoutOptions, GiftBanner, LoyaltyBanner, readLoyalty, loyaltyAfterOrderMessage } from '@/components/storefront/checkout/CheckoutExtras';
import ReservationSheet, { readReservations } from '@/components/storefront/ReservationSheet';
import OrderPlacedSheet, { PlacedOrder } from '@/components/storefront/checkout/OrderPlacedSheet';
import type { WaOrderLine } from '@/utils/whatsapp';
import DeliveryAddressFields from '@/components/storefront/DeliveryAddressFields';
import useDeliveryAddress from '@/hooks/useDeliveryAddress';
import BottomCartBar from '@/components/storefront/BottomCartBar';
import BottomSheet from '@/components/storefront/BottomSheet';
import StorefrontSkeleton from '@/components/storefront/StorefrontSkeleton';

import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { useFavorites } from '@/hooks/useFavorites';
import api, { getCurrentSubdomain } from '@/services/api';
import { businessUrl, peek, readThenRefresh, warmStorefrontPages } from '@/services/storefrontData';
import { useRememberedView } from '@/hooks/useRememberedView';
import { getImageUrl } from '@/utils/imageHelpers';
import { applyStorefrontTheme, sf } from '@/utils/storefrontTheme';
import { StorefrontDesignProvider } from '@/utils/storefrontDesignContext';
import { sd } from '@/utils/storefrontDesign';
import { formatPrice } from '@/utils/currency';
import useDisplayCurrency from '@/hooks/useDisplayCurrency';
import { captureRef, clearRef, isSouqRef, orderAttribution } from '@/utils/referral';
import LocaleSwitcher from '@/components/storefront/LocaleSwitcher';
import useCatalogSearch from '@/hooks/useCatalogSearch';
import useStorefrontLanguage from '@/hooks/useStorefrontLanguage';
import type { CartItem } from '@/services/types';
import PlatformBadge from '@/components/storefront/PlatformBadge';
import StorefrontSeo from '@/components/storefront/StorefrontSeo';
import { useSocket } from '@/hooks/useSocket';
import InstallAppPrompt from '../../components/storefront/InstallAppPrompt';
import useStoreManifest from '../../hooks/useStoreManifest';
import { StorefrontI18nProvider, makeT } from '@/i18n/storefront';
import { track, setTrackScope } from '@/services/track';
import { activatePixels } from '@/services/pixels';
import { clearCheckoutDraft, readCheckoutDraft, writeCheckoutDraft } from '@/utils/checkoutDraft';
import { getStorefrontPath } from '@/utils/storefrontPaths';
import { productParam } from '@/utils/productSlug';

// ==================== الأنواع ====================

interface Category {
  id: string;
  name: string;
  nameEn?: string;
  description?: string;
  image?: string;
  position?: number;
  menuItems?: StorefrontMenuItem[];
}

interface RestaurantPublicMenuProps {
  businessId?: string;
  businessName?: string;
  businessSlug?: string;
  businessSubdomain?: string;
  businessLogo?: string;
  businessCoverImage?: string;
  businessDescription?: string;
  businessPhone?: string;
  businessWhatsapp?: string;
  businessPrimaryColor?: string;
  businessSecondaryColor?: string;
}

type SortKey = 'popular' | 'price-low' | 'price-high' | 'newest';

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'popular', label: 'الأكثر طلباً' },
  { key: 'price-low', label: 'السعر: من الأقل' },
  { key: 'price-high', label: 'السعر: من الأعلى' },
  { key: 'newest', label: 'الأحدث' }
];

// من التخطيط نفسه — رقمٌ منسوخٌ هنا يتخلّف عنه عند أوّل تعديل
const MINI_HEADER_OFFSET = MINI_HEADER_HEIGHT;

// ==================== المكوّن ====================

const RestaurantPublicMenu: React.FC<RestaurantPublicMenuProps> = ({
  businessId: propBusinessId,
  businessName: propBusinessName,
  businessSlug: propBusinessSlug,
  businessLogo: propBusinessLogo,
  businessCoverImage: propBusinessCoverImage,
  businessDescription: propBusinessDescription,
  businessPhone: propBusinessPhone,
  businessWhatsapp: propBusinessWhatsapp
}) => {
  const { slug: urlSlug, tableId } = useParams();

  // بيان التطبيق باسم هذا المطعم وهويته — يستبدل بيان المنصّة داخل صفحته،
  // ويحدّد هل تُعرض دعوة التثبيت أصلاً (الميزة تُشترى).
  //
  // المعرّف من المسار لا من الكائن: الكائن يُصرَّح بعد هذا السطر، والمسار
  // هو ما وصل به الزبون أصلاً فيكفي.
  const storePwa = useStoreManifest(urlSlug || propBusinessSlug);

  const navigate = useNavigate();
  const location = useLocation();

  const { user, isAuthenticated, logout } = useAuth();
  // سلّة هذا المطعم وحده — المعرّف من الموجّه إن مرّره، وإلا حين تُحمَّل بياناته
  const [cartScope, setCartScope] = useState<string | null>(propBusinessId || null);
  const { cart, addToCart, removeFromCart, updateQuantity, clearCart, getCartCount, isInitialized: cartInitialized } = useCart(cartScope);
  // يمنع تكرار الطلب حين يضيع الردّ ويعيد الزبون الضغط — hooks/useOrderAttemptKey.ts
  const orderAttempt = useOrderAttemptKey(cart);
  const { favorites, toggleFavorite } = useFavorites();

  // ---------- الحالة ----------
  const [restaurant, setRestaurant] = useState<any | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // لغة عرض المحتوى — من إعدادات المطعم التي يحسبها الخادم بحسب استحقاق
  // `multi_language`، فلا يظهر الزرّ لمن لم يشترِ الميزة
  const language = useStorefrontLanguage(urlSlug || propBusinessSlug, (restaurant as any)?.languageSettings);

  // المعرّف اللفظي للروابط — من الكائن إن حُمّل، وإلا من المسار
  const menuSlug = (restaurant as any)?.slug || urlSlug || '';
  // الصفحة فوق المزوّد فلا تراه — تبني دالّتها من نفس اللغة
  const t = useMemo(() => makeT(language.lang), [language.lang]);

  /**
   * الأقسام وأصنافها بلغة العرض.
   *
   * **الترجمة عند المصدر لا في كل بطاقة:** البطاقات تقرأ `name` مباشرةً،
   * وتمريرُ اللغة إلى كلٍّ منها كان يعني تعديل عدّة مكوّنات وتذكّرَ ذلك في
   * كل مكوّنٍ جديد.
   */
  const localizedCategories = useMemo(() => {
    if (language.lang !== 'en') return categories;
    return categories.map((category: any) => ({
      ...category,
      name: language.pick(category, 'name'),
      menuItems: (category.menuItems || []).map((item: any) => ({
        ...item,
        name: language.pick(item, 'name'),
        description: language.pick(item, 'description')
      }))
    }));
  }, [categories, language]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('popular');
  const [sortSheetOpen, setSortSheetOpen] = useState(false);

  const [optionsItem, setOptionsItem] = useState<StorefrontMenuItem | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  useEffect(() => {
    const checkoutRequested = (location.state as { openCart?: boolean } | null)?.openCart;
    if (!checkoutRequested || !cartInitialized) return;
    if (cart.length > 0) setCartOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [cart.length, cartInitialized, location.pathname, location.state, navigate]);

  const [orderType, setOrderType] = useState<StorefrontOrderType>(tableId ? 'dine_in' : 'takeaway');
  // طريقة الدفع — كانت ترسل 'cash' حكماً، فشام كاش الذي يفعّله التاجر
  // لا يراه زبونٌ أبداً. يُعاد إلى النقد إن أطفأه التاجر بعد الاختيار.
  const [paymentMethod, setPaymentMethod] = useState<StorefrontPaymentMethod>('cash');

  // اسم الطاولة كما سمّاها المطعم — كانت السلّة تعرض «طاولة رقم» ثم
  // معرّفها الداخليّ (cmuel…). المعرّف يبقى ما يُرسل مع الطلب.
  const [tableName, setTableName] = useState<string | null>(null);
  useEffect(() => {
    if (!tableId) {
      setTableName(null);
      return;
    }
    let cancelled = false;
    api
      .get(`/public/table/${encodeURIComponent(tableId)}`)
      .then((response: any) => {
        const name = (response?.data || response)?.table?.name;
        if (!cancelled && name) setTableName(String(name));
      })
      .catch(() => {
        // الطلب يعمل بالمعرّف وحده؛ الاسم للعرض فقط
      });
    return () => {
      cancelled = true;
    };
  }, [tableId]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  // كوبون الخصم — الخادم يعيد التحقّق ويحسب الخصم عند الطلب، وهذا للعرض
  const [couponCode, setCouponCode] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // الطلب الذي سُجّل للتوّ — تعرضه شاشة «تمّ تسجيل طلبك» بزرّ واتساب والتتبّع
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null);
  const [placedLines, setPlacedLines] = useState<WaOrderLine[]>([]);

  const [showOrderTracking, setShowOrderTracking] = useState(false);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [trackingOrder, setTrackingOrder] = useState<any>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const hydratedDraftScope = useRef<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const currentSlug = propBusinessSlug || urlSlug || getCurrentSubdomain();
  const [identifier, setIdentifier] = useState<string | null | undefined>(currentSlug);

  useEffect(() => {
    const businessId = restaurant?.id as string | undefined;
    if (!businessId || hydratedDraftScope.current === businessId) return;
    const draft = readCheckoutDraft('restaurant', businessId);
    if (draft) {
      if (draft.customerName !== undefined) setCustomerName(draft.customerName);
      if (draft.customerPhone !== undefined) setCustomerPhone(draft.customerPhone);
      if (draft.orderNotes !== undefined) setOrderNotes(draft.orderNotes);
      if (draft.address !== undefined) setAddress(draft.address);
      if (draft.orderType) setOrderType(draft.orderType as StorefrontOrderType);
      if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod as StorefrontPaymentMethod);
    }
    hydratedDraftScope.current = businessId;
  }, [restaurant?.id]);

  useEffect(() => {
    const businessId = restaurant?.id as string | undefined;
    if (!businessId || hydratedDraftScope.current !== businessId) return;
    writeCheckoutDraft('restaurant', businessId, {
      customerName,
      customerPhone,
      orderNotes,
      address,
      orderType,
      paymentMethod
    });
  }, [restaurant?.id, customerName, customerPhone, orderNotes, address, orderType, paymentMethod]);

  // عملة العرض: اختيار الزائر إن بدّل، وإلا افتراضيّ التاجر. الكائن يحمل
  // سعر الصرف معه، فيحوّل `formatPrice` بدل أن يبدّل الرمز وحده.
  const {
    currency,
    code: currencyCode,
    setCode: setCurrencyCode,
    options: currencyOptions,
  } = useDisplayCurrency(
    (restaurant as any)?.currencySettings,
    (restaurant as any)?.id,
    (restaurant as any)?.currency
  );

  // رمز المسوّق: يُلتقط من الرابط ويُحفظ ثلاثين يوماً — الزائر لا يشتري في
  // نفس الزيارة عادةً، ورمزٌ يعيش في العنوان وحده يضيع عند أوّل تنقّل
  useEffect(() => {
    const id = (restaurant as any)?.id;
    if (!id) return;
    const code = captureRef(id);
    // الزيارة تُسجَّل مرّةً عند الالتقاط لا مع كل تحميل صفحة
    // وسم السوق ليس مسوّقاً — لا نقرة إحالة له
    if (code && !isSouqRef(code)) api.post('/affiliate/track', { code }).catch(() => undefined);
  }, [(restaurant as any)?.id]);

  // ---------- تحميل البيانات ----------
  // المحفوظ يُرسم فوراً، والجديد يحلّ محلّه إن اختلف — انظر storefrontData
  useLayoutEffect(() => {
    const idToUse = identifier || currentSlug;
    if (!idToUse) {
      setLoading(false);
      setLoadError('لا يوجد معرّف للمطعم');
      return;
    }

    if (!peek(businessUrl(idToUse))) setLoading(true);
    setLoadError(null);

    return readThenRefresh(businessUrl(idToUse), {
      onData: (business: any) => {
        if (!business?.id) {
          setLoadError('تعذّر تحميل بيانات المطعم');
          setLoading(false);
          return;
        }

        setCartScope(business.id);
        setRestaurant({
          ...business,
          name: business.name || propBusinessName,
          logo: business.logo || propBusinessLogo,
          coverImage: business.coverImage || propBusinessCoverImage,
          description: business.description || propBusinessDescription,
          phone: business.phone || propBusinessPhone,
          whatsapp: business.whatsapp || propBusinessWhatsapp,
          branchLabel: business.branchLabel || business.subdomain || business.slug
        });

        // ربط الأصناف بأقسامها: الخادم يُرجعها في مصفوفتين منفصلتين
        const rawCategories: Category[] = business.categories || [];
        const items: StorefrontMenuItem[] = business.menuItems || [];

        const grouped = rawCategories.map((category) => ({
          ...category,
          menuItems: items.filter((item: any) => item.categoryId === category.id)
        }));

        const uncategorized = items.filter(
          (item: any) => !item.categoryId || !rawCategories.some((c) => c.id === item.categoryId)
        );
        if (uncategorized.length > 0) {
          grouped.push({ id: '__other__', name: 'أصناف أخرى', menuItems: uncategorized });
        }

        setCategories(grouped.filter((c) => (c.menuItems?.length || 0) > 0));
        setBranches(business.linkedBranches || []);
        setIdentifier(business.slug || business.subdomain || idToUse);
        setLoading(false);
      },
      onError: (error, hadCached) => {
        console.error('Error fetching restaurant data:', error);
        const missing = error?.response?.status === 404;
        if (hadCached && !missing) return;
        setLoadError(missing ? 'هذا المطعم غير موجود أو تم إيقافه' : 'تعذّر تحميل بيانات المطعم');
        setLoading(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identifier]);

  // ---------- تطبيق ألوان التاجر ----------
  useEffect(() => {
    if (!restaurant) return;
    return applyStorefrontTheme(restaurant, 'restaurant');
  }, [restaurant]);

  // ---------- الإحصاء وبكسلات التاجر ----------
  // كانت واجهة المطعم بلا حدثٍ واحد: لا زيارات في تحليلاته ولا مسار شراء —
  // وبلا ذلك لا شيء يُرسَل إلى بكسل ميتا أو تيك توك الذي يدفع التاجر لإعلاناته
  useEffect(() => {
    if (!restaurant?.id) return;
    setTrackScope('restaurant', restaurant.id);
    const stop = activatePixels((restaurant as any).tracking);
    track('view_store');
    return stop;
  }, [restaurant?.id]);

  // ---------- تعبئة بيانات المستخدم إن كان مسجلاً (اختياري) ----------
  useEffect(() => {
    if (isAuthenticated && user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerPhone((prev) => prev || (user as any).phone || '');
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  // ---------- الأصناف المعروضة ----------
  const allItems = useMemo(
    () => categories.flatMap((category) => category.menuItems || []),
    [categories]
  );

  const isSearching = searchQuery.trim().length > 0;

  /**
   * البحث العميق على الخادم — الاسم والوصف ورمز SKU والإضافات والقسم.
   *
   * النتائج تُطابَق بالمعرّف على الأصناف المحمّلة (المترجَمة والمطبَّعة)
   * بترتيب الخادم بالصلة. والتصفية المحلّية جسرٌ حتى يصل الردّ وبديلٌ إن تعذّر.
   */
  const catalogSearch = useCatalogSearch<{ id: string }>((restaurant as any)?.slug || currentSlug, searchQuery);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    if (catalogSearch.items) {
      const byId = new Map(allItems.map((item) => [item.id, item]));
      return catalogSearch.items
        .map((hit) => byId.get(hit.id))
        .filter((item): item is StorefrontMenuItem => !!item);
    }
    const query = searchQuery.trim().toLowerCase();
    const matches = (value: unknown) => String(value ?? '').toLowerCase().includes(query);
    return allItems.filter(
      (item: any) => matches(item.name) || matches(item.description) || matches(item.sku)
    );
  }, [allItems, searchQuery, isSearching, catalogSearch.items]);

  const sortItems = useCallback(
    (items: StorefrontMenuItem[]): StorefrontMenuItem[] => {
      const priceOf = (item: StorefrontMenuItem) =>
        item.discountedPrice && item.discountedPrice > 0 ? item.discountedPrice : item.price;

      const sorted = [...items];
      switch (sortBy) {
        case 'price-low':
          return sorted.sort((a, b) => priceOf(a) - priceOf(b));
        case 'price-high':
          return sorted.sort((a, b) => priceOf(b) - priceOf(a));
        case 'newest':
          return sorted.sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew));
        case 'popular':
        default:
          return sorted.sort((a, b) => Number(!!b.isPopular) - Number(!!a.isPopular));
      }
    },
    [sortBy]
  );

  const navCategories = useMemo(
    () =>
      // الاسم من `localizedCategories` لا من `categories`: كان الشريط يبقى
      // عربياً في الوضع الإنجليزي بينما عناوين الأقسام تحته مترجمة
      localizedCategories.map((category: any) => ({
        id: category.id,
        name: category.name,
        image: category.image,
        count: category.menuItems?.length || 0
      })),
    [localizedCategories]
  );

  // ---------- السلة ----------
  const cartCount = getCartCount();

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0), 0),
    [cart]
  );

  /**
   * يتحقّق من الكوبون على مجموع السلّة. `quiet` لإعادة الحساب حين تتغيّر
   * السلّة بعد التطبيق: يحدّث الخصم بلا رسالة، ويُسقط الكوبون إن لم يعد
   * صالحاً (نزل المجموع تحت الحدّ الأدنى مثلاً) ويقول ذلك.
   */
  const applyCoupon = async (code: string, quiet = false) => {
    const trimmed = code.trim();
    if (!trimmed || cartTotal <= 0) return;
    const slug = (restaurant as any)?.slug || currentSlug || '';
    try {
      const data: any = await api.get(
        `/coupons/validate/${encodeURIComponent(trimmed)}?orderTotal=${cartTotal}${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`
      );
      const amount = Number(data?.discountAmount) || 0;
      setCouponCode(trimmed.toUpperCase());
      setDiscountAmount(amount);
      if (!quiet) toast.success(`${t('طُبِّق الكوبون — خصم')} ${formatPrice(amount, currency)}`);
    } catch (error: any) {
      setCouponCode('');
      setDiscountAmount(0);
      toast.error(error?.response?.data?.error || t('كوبون غير صالح'));
    }
  };
  useEffect(() => {
    if (!couponCode) return;
    if (cartTotal <= 0) {
      setCouponCode('');
      setDiscountAmount(0);
      return;
    }
    void applyCoupon(couponCode, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartTotal]);

  /**
   * كوبون النافذة المنبثقة. يلزمه حسابٌ وسلّةٌ فيها شيء، والزبون غالباً يضغط
   * «طبّق» وسلّته فارغة — فيُحفظ الكود ويُطبَّق وحده حين تكتمل الشروط.
   */
  const [pendingCoupon, setPendingCoupon] = useState('');
  const applyPopupCoupon = (code: string) => {
    if (isAuthenticated && cart.length > 0) {
      void applyCoupon(code);
      setCartOpen(true);
      return;
    }
    setPendingCoupon(code);
    toast.success(
      isAuthenticated
        ? `${t('حفظنا الكوبون')} ${code} — ${t('يُطبَّق في سلّتك حين تضيف صنفاً')}`
        : `${t('حفظنا الكوبون')} ${code} — ${t('سجّل دخولك عند الطلب ليُطبَّق')}`,
      { duration: 5000 }
    );
  };
  useEffect(() => {
    if (!pendingCoupon || couponCode || !isAuthenticated || cart.length === 0) return;
    const code = pendingCoupon;
    setPendingCoupon('');
    void applyCoupon(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCoupon, couponCode, isAuthenticated, cart.length]);

  // مناطق التوصيل وأحياؤها — حين يضبطها المطعم تحلّ محلّ حقل العنوان النصّي
  // وتُحسب الأجرة على الخادم؛ وإلا يبقى التوصيل كما كان
  const deliveryAddr = useDeliveryAddress({
    slug: (restaurant as any)?.slug || currentSlug,
    subtotal: cartTotal
  });

  /** الكمية الإجمالية لصنف في السلة عبر كل صيَغه */
  const quantityByItemId = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((item) => {
      map.set(item.id, (map.get(item.id) || 0) + (Number(item.quantity) || 0));
    });
    return map;
  }, [cart]);

  const hasOptions = (item: StorefrontMenuItem) =>
    (item.sizes?.length || 0) > 0 || (item.addons?.length || 0) > 0;

  const handleAdd = (item: StorefrontMenuItem) => {
    if (hasOptions(item)) {
      setOptionsItem(item);
      setOptionsOpen(true);
      return;
    }

    const price = item.discountedPrice && item.discountedPrice > 0 ? item.discountedPrice : item.price;
    track('add_to_cart', item.id, { value: Number(price) || 0, contentName: item.name });
    addToCart({
      id: item.id,
      name: item.name,
      originalPrice: Number(item.price) || 0,
      price: Number(price) || 0,
      quantity: 1,
      image: item.image,
      notes: ''
    });
  };

  /**
   * «للسلّة» من السوق: `?add=<معرّف الصنف>` يضيف الصنف فور تحميل القائمة —
   * أو يفتح لوح خياراته إن كان له مقاسات أو إضافات (`handleAdd` نفسه).
   *
   * السوق لا يضيف بنفسه لأن السلّة محفوظة لكل نطاق، والمطعم على نطاقه
   * الفرعي أو الخاص. فالرابط يأتي إلى هنا ومعه `ref=souq` لنسبة الطلب.
   */
  const souqAddDone = useRef(false);
  useEffect(() => {
    if (souqAddDone.current || !allItems.length) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get('add');
    if (!id) return;
    souqAddDone.current = true;
    params.delete('add');
    const query = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
    const item = allItems.find((it) => it.id === id);
    if (!item) return;
    const soldOut = (item as any).soldOut === true || ((item as any).trackStock === true && ((item as any).stock ?? 0) <= 0);
    if (item.isAvailable === false || soldOut) {
      toast.error(t('هذا الصنف غير متاح الآن'));
      return;
    }
    handleAdd(item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allItems]);

  const handleConfirmOptions = (item: StorefrontMenuItem, options: SelectedOptions) => {
    track('add_to_cart', item.id, { value: options.unitPrice * options.quantity, contentName: item.name });
    addToCart({
      id: item.id,
      name: item.name,
      originalPrice: Number(item.price) || 0,
      price: options.unitPrice,
      quantity: options.quantity,
      image: item.image,
      notes: options.notes,
      size: options.size?.name,
      addons: options.addons.map((a) => a.name)
    });
    setOptionsOpen(false);
    setOptionsItem(null);
  };

  /** تعديل كمية صنف بلا خيارات مباشرة من البطاقة */
  const handleCardQuantityChange = (item: StorefrontMenuItem, next: number) => {
    const line = cart.find((c) => c.id === item.id && !c.size);
    if (!line) return;
    if (next < 1) removeFromCart(item.id, line.size);
    else updateQuantity(item.id, next, line.size);
  };

  const handleCartQuantityChange = (item: CartItem, next: number) => {
    if (next < 1) removeFromCart(item.id, item.size);
    else updateQuantity(item.id, next, item.size);
  };

  // ---------- إرسال الطلب ----------
  const submitOrder = async () => {
    if (cart.length === 0) {
      toast.error(t('السلة فارغة'));
      return;
    }

    const isDineInAtTable = orderType === 'dine_in' && !!tableId;
    // صاحب الحساب لا يُسأل عمّا نعرفه — إلا في الهدية (البيانات للمستلم)
    const account = isAuthenticated && user && !checkoutExtras.giftOn ? { name: user.name, phone: (user as any).phone } : null;
    const effectiveName = customerName.trim() || account?.name?.trim() || '';
    const effectivePhone = customerPhone.trim() || account?.phone?.trim() || '';
    if (!isDineInAtTable && (!effectiveName || !effectivePhone)) {
      toast.error(t('الاسم ورقم الهاتف مطلوبان'));
      return;
    }
    if (orderType === 'delivery' && !deliveryAddr.enabled && !address.trim()) {
      toast.error(t('عنوان التوصيل مطلوب'));
      return;
    }

    // بعد التحقّق: من ضغط والحقول ناقصة لم يبدأ دفعاً
    track('begin_checkout', undefined, { value: cartTotal });

    setSubmitting(true);
    try {
      const subtotal = cartTotal;

      // الطلب كضيف — لا نطلب تسجيل دخول. الواجهة الخلفية تقبل POST /api/orders علناً.
      const orderData = {
        restaurantId: restaurant?.id,
        tableId: tableId || null,
        customerName: effectiveName || undefined,
        customerPhone: effectivePhone || undefined,
        customerAddress: orderType === 'delivery' ? address.trim() : undefined,
        notes: orderNotes.trim() || undefined,
        items: cart.map((item) => ({
          menuItemId: item.id,
          quantity: item.quantity,
          price: item.originalPrice,
          finalPrice: item.price,
          size: item.size,
          addons: item.addons,
          notes: item.notes
        })),
        subtotal,
        discountAmount: couponCode ? discountAmount : 0,
        couponCode: couponCode || undefined,
        total: Math.max(0, subtotal - (couponCode ? discountAmount : 0)),
        paymentMethod: (restaurant as any)?.paymentOptions?.methods?.includes(paymentMethod) ? paymentMethod : 'cash',
        orderType,
        // يُتجاهَل بصمت إن كان منتهياً أو لنشاطٍ آخر — الخادم يتحقّق
        // من وصل من السوق: مصدر الطلب `souq`؛ وإلا رمز المسوّق إن وُجد
        ...orderAttribution((restaurant as any)?.id),
        ...(orderType === 'delivery' && deliveryAddr.enabled ? deliveryAddr.payload : {}),
        // هدية المغترب — الخادم يتحقّق منها
        ...checkoutExtras.payload
      };

      const response: any = await api.post('/orders', { ...orderData, idempotencyKey: orderAttempt.current() });
      orderAttempt.reset();

      track('order_placed', undefined, { value: subtotal });
      toast.success(t('تم إرسال طلبك بنجاح 🎉'));
      // بطاقة الأختام: «بقي لك N طلبات» أو «طُبّقت مكافأتك»
      {
        const loyaltyMsg = loyaltyAfterOrderMessage(response?.loyalty, language.lang);
        if (loyaltyMsg) toast(loyaltyMsg, { icon: '🎟️', duration: 6000 });
      }
      // الرمز استُهلك: إبقاؤه ينسب كل طلبٍ لاحق للمسوّق نفسه
      clearRef((restaurant as any)?.id);
      clearCheckoutDraft('restaurant', restaurant?.id);
      if (orderType === 'delivery' && deliveryAddr.enabled) deliveryAddr.remember();
      clearCart();
      setCartOpen(false);
      setOrderNotes('');
      setCouponCode('');
      setDiscountAmount(0);

      if (isAuthenticated) fetchMyOrders();

      // شاشة «تمّ تسجيل طلبك»: رقم الطلب وزرّ واتساب ورابط التتبّع — وهو
      // وحده طريق الضيف غير المسجّل إلى متابعة طلبه
      const created = response?.data || response;
      if (created?.id) {
        setPlacedLines(cart.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, extras: [i.size, ...(i.addons || [])].filter(Boolean).join('، ') || null })));
        setPlacedOrder(created);
        checkoutExtras.reset();
      }

      // ⚠️ كان يفتح واتساب تلقائياً هنا.
      //
      // الطلب يصل لوحة المطعم ويُطلق إشعاراً فورياً عبر السوكِت. فتح
      // واتساب لا يُرسل شيئاً — يخطف متصفّح الزبون إلى تطبيق آخر برسالة
      // عليه أن يرسلها بنفسه، فيظنّ من لم ينتبه أن طلبه لم يُسجَّل.
    } catch (error: any) {
      console.error('Error submitting order:', error);
      // ⚠️ السلّة والمسودّة تبقيان: إفراغهما هنا كان يُضيّع على الزبون ما
      // اختاره وكتبه كلّما انقطعت الشبكة أو نفدت قطعة — والرسالة نفسها تقول
      // له «سلّتك محفوظة، أعد المحاولة». وإعادة المحاولة آمنة بمفتاح الطلب.
      toast.error(error?.response?.data?.error || 'تعذّر إرسال الطلب، حاول مجدداً');
    } finally {
      setSubmitting(false);
    }
  };

  const fetchMyOrders = useCallback(async (silent = false) => {
    if (!isAuthenticated) return;
    if (!silent) setLoadingOrders(true);
    try {
      const response: any = await api.get('/orders/my-orders');
      const orders = response?.data || response || [];
      setMyOrders(Array.isArray(orders) ? orders : []);
    } catch {
      /* غير حرج */
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  }, [isAuthenticated]);

  /**
   * تحديث الطلب لحظياً — الخادم يبثّ `order:updated` إلى غرفة صاحب الطلب،
   * وكان لا أحد يسمعه هنا. فيبقى الزبون على «قيد الانتظار» بينما خرج طلبه.
   */
  useSocket({
    token: localStorage.getItem('token'),
    enabled: isAuthenticated,
    onOrderUpdated: (event) => {
      const incoming = event?.order;
      if (!incoming?.id) return;

      setMyOrders((prev) =>
        prev.some((o) => o.id === incoming.id)
          ? prev.map((o) => (o.id === incoming.id ? { ...o, ...incoming } : o))
          : prev
      );
      setTrackingOrder((prev: any) =>
        prev && prev.id === incoming.id ? { ...prev, ...incoming } : prev
      );

      fetchMyOrders(true);
    }
  });

  // أجرة التوصيل بلا مناطق: نفس قاعدة الخادم (settingsDeliveryFee في
  // orderController) — الأساس، ومجانيةٌ فوق الحدّ. كانت تقرأ `deliveryFee`
  // وهو مفتاحٌ لا يكتبه نموذج الإعدادات (يكتب `baseFee`) فتعرض صفراً دائماً.
  const settingsDeliveryFee = useMemo(() => {
    let ds: any = (restaurant as any)?.deliverySettings;
    if (typeof ds === 'string') {
      try { ds = JSON.parse(ds); } catch { ds = null; }
    }
    if (!ds) return 0;
    const freeAbove = Number(ds.freeDeliveryAbove) || 0;
    if (freeAbove > 0 && cartTotal >= freeAbove) return 0;
    return Math.round(Math.max(0, Number(ds.baseFee ?? ds.deliveryFee) || 0));
  }, [restaurant, cartTotal]);

  // إضافات إتمام الطلب (هدية المغترب، المعاينة) — قبل شاشات الحالة لأنها
  // خطّاف. لا عربون في المطعم: الوجبة لا تُحجز بدفعةٍ مقدّمة.
  const checkoutOptions = useMemo(() => readCheckoutOptions(restaurant), [restaurant]);
  const checkoutExtras = useCheckoutExtras({
    options: checkoutOptions,
    items: cart,
    currency,
    total: Math.max(0, cartTotal - discountAmount) + (orderType === 'delivery' ? (deliveryAddr.enabled ? deliveryAddr.fee : settingsDeliveryFee) : 0),
    customerPhone,
    availableOrderTypes: tableId ? ['dine_in'] : ['takeaway', 'delivery'],
    orderType,
    onOrderTypeChange: setOrderType
  });

  useRememberedView(!loading);
  useEffect(() => {
    if (!loading && restaurant) warmStorefrontPages();
  }, [loading, restaurant]);

  // ---------- شاشات الحالة ----------
  if (loading) return <StorefrontSkeleton />;

  if (loadError || !restaurant) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: sf.bg,
          color: sf.text,
          padding: 24,
          textAlign: 'center',
          fontFamily: sf.font
        }}
        dir="rtl"
      >
        <div style={{ maxWidth: 380 }}>
          <div style={{ fontSize: 52, marginBottom: 14 }}>🍽️</div>
          <h1 style={{ fontSize: 19, fontWeight: 800, marginBottom: 8 }}>{loadError}</h1>
          <p style={{ color: sf.muted, fontSize: 13.5, lineHeight: 1.9 }}>{t('تأكد من صحة الرابط أو تواصل مع المطعم.')}</p>
        </div>
      </div>
    );
  }

  const displayCategories = isSearching ? [] : localizedCategories;

  // ---------- إجراءات الرأس المصغّر ----------
  const headerActions = (
    <>
      {/* اللغة والعملة زرٌّ واحد أوّل الأزرار: قرارٌ يسبق البحث والترتيب —
          الزبون يريد أن يقرأ القائمة بلغته وسعرها بعملته قبل أن يبحث */}
      <LocaleSwitcher
        languages={language.options}
        lang={language.lang}
        onLangChange={language.setLang}
        currencies={currencyOptions}
        currency={currencyCode}
        onCurrencyChange={setCurrencyCode}
      />
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label={t('بحث')}
        style={iconButtonStyle}
      >
        <IoSearchOutline size={19} />
      </button>
      <button
        type="button"
        onClick={() => setSortSheetOpen(true)}
        aria-label={t('ترتيب')}
        style={iconButtonStyle}
      >
        <IoSwapVerticalOutline size={19} />
      </button>
    </>
  );

  return (
    // المزوّد يلفّ الشجرة كلّها: البطاقات والسلّة والرأس تقرأ اللغة
    // منه بلا تمريرٍ عبر عشرة مكوّنات
    // ونموذج العرض معها: البطاقة والشريط وصفحة المنتج تقرأ منه
    // أيّ هيكلٍ اختاره التاجر
    <StorefrontDesignProvider value={(restaurant as any)?.storefrontDesign}>
    <StorefrontI18nProvider lang={language.lang}>
      {/* ثلج الشتاء على بطاقات الأصناف وحروف الاسم */}
      <SnowLayer surfaces=".sf-lift" texts="h1" maxDepth={19} />
      <StorefrontSeo
        business={restaurant}
        type="restaurant"
        itemCount={categories.reduce((sum, c) => sum + (c.menuItems?.length || 0), 0)}
      />

      <StorefrontLayout
        name={language.pick(restaurant, 'name')}
        openingHours={restaurant.openingHours}
        deliverySettings={restaurant.deliverySettings}
        timezone={restaurant.timezone}
        verified={!!(restaurant as any)?.verified}
        description={language.pick(restaurant, 'description')}
        logo={restaurant.logo}
        coverImage={restaurant.coverImage}
        phone={restaurant.phone}
        whatsapp={restaurant.whatsapp}
        address={restaurant.address}
        branchLabel={restaurant.branchLabel}
        branches={branches.map((b: any) => ({
          id: b.id,
          name: b.name,
          url: b.url,
          label: b.linkLabel,
          isCurrent: b.id === restaurant.id
        }))}
        headerActions={headerActions}
        cartCount={cartCount}
        onCartClick={() => navigate(getStorefrontPath(menuSlug, 'cart'))}
        favoritesCount={categories.reduce(
          (count, category) => count + (category.menuItems || []).filter((item) => favorites.has(item.id)).length,
          0
        )}
        onFavoritesClick={() => navigate(getStorefrontPath(menuSlug, 'favorites'))}
        stickyNav={
          !isSearching && navCategories.length > 0 ? (
            <StickyCategoryNav
              categories={navCategories}
              offsetTop={MINI_HEADER_OFFSET}
              sectionIdPrefix="cat-"
              scrollSpy
            />
          ) : null
        }
        footer={
          <PublicFooter
            businessName={language.pick(restaurant, 'name')}
            businessType="restaurant"
            businessLogo={restaurant.logo}
            businessSlug={restaurant.slug}
            description={language.pick(restaurant, 'description')}
            socialLinks={{
              facebook: restaurant.facebook,
              instagram: restaurant.instagram,
              whatsapp: restaurant.whatsapp,
              tiktok: restaurant.tiktok
            }}
            contactInfo={{
              phone: restaurant.phone,
              email: restaurant.email,
              address: restaurant.address,
              openingHours: restaurant.openingHours
            }}
            primaryColor={restaurant.primaryColor}
            secondaryColor={restaurant.secondaryColor}
            backgroundColor={restaurant.backgroundColor}
            textColor={restaurant.textColor}
            mutedColor={restaurant.mutedColor}
            accentColor={restaurant.accentColor}
            showPlatformLink={!!restaurant.showPlatformBadge}
          />
        }
      >
        {/* «اشترِ لأهلك في سوريا» — لا لزبون الطاولة: هو في المطعم أصلاً */}
        {/* حجز طاولة — لا لزبونٍ جالسٍ على طاولته أصلاً */}
        {readReservations(restaurant) && !tableId && !isSearching && (restaurant as any)?.id && (
          <ReservationSheet restaurantId={(restaurant as any).id} program={readReservations(restaurant)!} />
        )}

        {/* بطاقة الأختام — حين يفعّلها التاجر */}
        {readLoyalty(restaurant) && !isSearching && (
          <LoyaltyBanner program={readLoyalty(restaurant)!} currency={currency} />
        )}

        {checkoutExtras.giftAvailable && !tableId && !isSearching && (
          <GiftBanner
            onStart={() => {
              checkoutExtras.setGift((g) => ({ ...g, enabled: true }));
              if (cart.length > 0) setCartOpen(true);
              else toast(t('أضف ما تريد إهداءه إلى السلة، ثمّ أكمل الطلب كهدية'), { icon: '🎁' });
            }}
          />
        )}

        {/* شريط أدوات: بحث + ترتيب + حساب */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginTop: 18,
            marginBottom: 4
          }}
        >
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            style={{
              flex: 1,
              minHeight: 48,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '0 16px',
              borderRadius: sd.rButton,
              border: `1px solid ${sf.border}`,
              background: sf.card,
              boxShadow: sd.shadowCard,
              color: sf.muted,
              fontSize: 14,
              fontFamily: 'inherit',
              cursor: 'pointer',
              textAlign: 'start'
            }}
          >
            <IoSearchOutline size={17} />
            {isSearching ? searchQuery : t('ابحث في القائمة...')}
          </button>

          <button type="button" onClick={() => setSortSheetOpen(true)} style={iconButtonStyle} aria-label={t('ترتيب')}>
            <IoSwapVerticalOutline size={19} />
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => {
                fetchMyOrders();
                setShowOrderTracking(true);
              }}
              style={iconButtonStyle}
              aria-label={t('طلباتي')}
            >
              <IoReceiptOutline size={19} />
            </button>
          ) : (
            <Link
              to="/user/login"
              style={{ ...iconButtonStyle, textDecoration: 'none' }}
              aria-label={t('تسجيل الدخول (اختياري)')}
            >
              <IoPersonCircleOutline size={19} />
            </Link>
          )}
        </div>

        {/* نتائج البحث */}
        {isSearching ? (
          <section style={{ marginTop: 16 }}>
            <h2 style={sectionHeading}>{t('نتائج البحث')}<span style={{ color: sf.muted, fontWeight: 600, fontSize: 12.5 }}>
                {searchResults.length} صنف
              </span>
            </h2>

            {searchResults.length === 0 ? (
              <EmptyState text="لا توجد أصناف تطابق بحثك" />
            ) : (
              <div style={itemListStyle}>
                {sortItems(searchResults).map((item) => (
                  <MenuItemListCard
                    key={item.id}
                    href={`/${menuSlug}/item/${productParam(item.id, item.name)}`}
                    item={item}
                    currency={currency}
                    quantityInCart={quantityByItemId.get(item.id) || 0}
                    onAdd={handleAdd}
                    onQuantityChange={handleCardQuantityChange}
                    onOpenDetails={(it) => {
                      setOptionsItem(it);
                      setOptionsOpen(true);
                    }}
                    isFavorite={favorites.has(item.id)}
                    onToggleFavorite={(it) =>
                      toggleFavorite({
                        id: it.id,
                        type: 'menuItem',
                        name: it.name,
                        price: it.price,
                        image: it.image
                      } as any)
                    }
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {displayCategories.length === 0 ? (
              <EmptyState text="لا توجد أصناف متاحة حالياً" />
            ) : (
              displayCategories.map((category, index) => (
                <React.Fragment key={category.id}>
                  <section id={`cat-${category.id}`} style={{ marginTop: index === 0 ? 18 : 26, scrollMarginTop: 120 }}>
                    <h2 style={sectionHeading}>
                      {category.name}
                      <span style={{ color: sf.muted, fontWeight: 600, fontSize: 12.5 }}>
                        {category.menuItems?.length || 0}
                      </span>
                    </h2>

                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: '-40px' }}
                      transition={{ duration: 0.22 }}
                      style={itemListStyle}
                    >
                      {sortItems(category.menuItems || []).map((item) => (
                        <MenuItemListCard
                          key={item.id}
                          href={`/${menuSlug}/item/${productParam(item.id, item.name)}`}
                          item={item}
                          currency={currency}
                          quantityInCart={quantityByItemId.get(item.id) || 0}
                          onAdd={handleAdd}
                          onQuantityChange={handleCardQuantityChange}
                          onOpenDetails={(it) => {
                            setOptionsItem(it);
                            setOptionsOpen(true);
                          }}
                          isFavorite={favorites.has(item.id)}
                          onToggleFavorite={(it) =>
                            toggleFavorite({
                              id: it.id,
                              type: 'menuItem',
                              name: it.name,
                              price: it.price,
                              image: it.image
                            } as any)
                          }
                        />
                      ))}
                    </motion.div>
                  </section>

                  {/* المحتوى التسويقي بعد أول قسمين — لا يزاحم القائمة */}
                  {index === 1 && (
                    <div style={{ marginTop: 24 }}>
                      <PublicMarketingSections
                        businessId={restaurant.id}
                        businessType="restaurant"
                        limitPerSection={6}
                      />
                    </div>
                  )}
                </React.Fragment>
              ))
            )}

            {/* إن كان هناك قسم واحد فقط، يُعرض المحتوى التسويقي في النهاية */}
            {displayCategories.length === 1 && (
              <div style={{ marginTop: 24 }}>
                <PublicMarketingSections
                  businessId={restaurant.id}
                  businessType="restaurant"
                  limitPerSection={6}
                />
              </div>
            )}

            <div style={{ marginTop: 24 }}>
              <PublicAdvertisements
                businessId={restaurant.id}
                businessType="restaurant"
                currentPlan={restaurant.plan}
                limit={6}
                position="bottom"
              />
            </div>
          </>
        )}
      </StorefrontLayout>

      {/* ==================== شريط السلة ==================== */}
      <BottomCartBar
        itemCount={cartCount}
        total={cartTotal}
        currency={currency}
        onOpen={() => setCartOpen(true)}
        hidden={cartOpen || optionsOpen || sortSheetOpen || searchOpen}
        aboveBadge={!!restaurant?.showPlatformBadge}
      />

      {/* ==================== لوح البحث ==================== */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 200,
              background: sf.bg,
              fontFamily: sf.font,
              display: 'flex',
              flexDirection: 'column'
            }}
            dir="rtl"
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '12px 14px',
                borderBottom: `1px solid ${sf.border}`,
                background: sf.card
              }}
            >
              <IoSearchOutline size={19} style={{ color: sf.muted, flexShrink: 0 }} />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('ابحث عن صنف...')}
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: sf.text,
                  fontSize: 15,
                  fontFamily: 'inherit'
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  if (!searchQuery.trim()) setSearchQuery('');
                }}
                style={{ ...iconButtonStyle, flexShrink: 0 }}
                aria-label={t('إغلاق البحث')}
              >
                <IoClose size={19} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 14 }}>
              {!isSearching ? (
                <EmptyState text="اكتب اسم الصنف الذي تبحث عنه" />
              ) : searchResults.length === 0 ? (
                <EmptyState text="لا توجد نتائج" />
              ) : (
                <div style={itemListStyle}>
                  {sortItems(searchResults).map((item) => (
                    <MenuItemListCard
                      key={item.id}
                      href={`/${menuSlug}/item/${productParam(item.id, item.name)}`}
                      item={item}
                      currency={currency}
                      quantityInCart={quantityByItemId.get(item.id) || 0}
                      onAdd={handleAdd}
                      onQuantityChange={handleCardQuantityChange}
                      isFavorite={favorites.has(item.id)}
                      onToggleFavorite={(it) =>
                        toggleFavorite({
                          id: it.id,
                          type: 'menuItem',
                          name: it.name,
                          price: it.price,
                          image: it.image
                        } as any)
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== لوح الترتيب ==================== */}
      <BottomSheet open={sortSheetOpen} onClose={() => setSortSheetOpen(false)} title={t('ترتيب حسب')}>
        <div style={{ display: 'grid', gap: 8 }}>
          {SORT_OPTIONS.map((option) => {
            const active = sortBy === option.key;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => {
                  setSortBy(option.key);
                  setSortSheetOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 50,
                  padding: '0 14px',
                  borderRadius: 12,
                  border: `1.5px solid ${active ? sf.accent : sf.border}`,
                  background: sf.surface,
                  color: active ? sf.accent : sf.text,
                  fontSize: 13.5,
                  fontWeight: active ? 800 : 600,
                  fontFamily: 'inherit',
                  cursor: 'pointer'
                }}
              >
                {t(option.label)}
                {active && <IoCheckmark size={18} />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* ==================== لوح خيارات الصنف ==================== */}
      <ItemOptionsSheet
        item={optionsItem}
        open={optionsOpen}
        currency={currency}
        onClose={() => {
          setOptionsOpen(false);
          setOptionsItem(null);
        }}
        onConfirm={handleConfirmOptions}
      />

      <StorefrontPopup businessId={restaurant?.id} businessType="restaurant" currency={currency} onApplyCoupon={applyPopupCoupon} />

      {/* ==================== السلة ==================== */}
      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        currency={currency}
        onQuantityChange={handleCartQuantityChange}
        onRemove={(item) => removeFromCart(item.id, item.size)}
        onClear={clearCart}
        tableNumber={tableId ? tableName || '…' : null}
        availableOrderTypes={tableId ? ['dine_in'] : ['takeaway', 'delivery']}
        orderType={orderType}
        onOrderTypeChange={setOrderType}
        customerName={customerName}
        customerPhone={customerPhone}
        notes={orderNotes}
        onCustomerNameChange={setCustomerName}
        onCustomerPhoneChange={setCustomerPhone}
        onNotesChange={setOrderNotes}
        address={address}
        onAddressChange={setAddress}
        deliveryFee={deliveryAddr.enabled ? deliveryAddr.fee : settingsDeliveryFee}
        deliveryFields={
          deliveryAddr.enabled ? (
            <DeliveryAddressFields
              state={deliveryAddr}
              currency={currency}
              businessLocation={
                (restaurant as any)?.latitude && (restaurant as any)?.longitude
                  ? { lat: Number((restaurant as any).latitude), lng: Number((restaurant as any).longitude) }
                  : undefined
              }
            />
          ) : undefined
        }
        deliveryMissing={deliveryAddr.missing}
        paymentOptions={(restaurant as any)?.paymentOptions}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        submitting={submitting}
        onSubmit={submitOrder}
        extraSection={checkoutExtras.section}
        summaryExtra={checkoutExtras.summary}
        extraMissing={checkoutExtras.missing}
        customerTitle={checkoutExtras.customerTitle}
        account={isAuthenticated && user && !checkoutExtras.giftOn ? { name: user.name, phone: (user as any).phone } : null}
        discount={couponCode ? discountAmount : 0}
        couponCode={couponCode}
        onCouponApply={(code) => applyCoupon(code)}
        onCouponRemove={() => {
          setCouponCode('');
          setDiscountAmount(0);
        }}
        couponLoginRequired={!isAuthenticated}
        onLoginRequest={() => {
          try {
            localStorage.setItem('redirectAfterLogin', window.location.pathname + window.location.search);
          } catch {
            /* وضع التصفّح الخاص قد يمنع التخزين — الدخول يبقى ممكناً */
          }
          navigate('/user/login');
        }}
      />

      {/* ==================== تمّ تسجيل الطلب ==================== */}
      <OrderPlacedSheet
        order={placedOrder}
        lines={placedLines}
        options={checkoutOptions}
        merchantWhatsapp={restaurant.whatsapp || restaurant.phone}
        shamCash={(restaurant as any)?.paymentOptions?.shamCash || null}
        currency={currency}
        onClose={() => setPlacedOrder(null)}
        onTrack={
          isAuthenticated
            ? () => {
                setPlacedOrder(null);
                setShowOrderTracking(true);
              }
            : undefined
        }
      />

      {/* ==================== تتبّع الطلبات (للمسجّلين فقط) ==================== */}
      <OrderTrackingModal
        businessId={(restaurant as any)?.id}
        isAuthenticated={isAuthenticated}
        isOpen={showOrderTracking}
        onClose={() => {
          setShowOrderTracking(false);
          setTrackingOrder(null);
        }}
        trackingOrder={trackingOrder}
        orders={myOrders}
        onSelectOrder={setTrackingOrder}
        formatPrice={(price: number) => formatPrice(price, currency)}
        loading={loadingOrders}
        kind="restaurant"
        onRated={() => fetchMyOrders(true)}
      />

      {/* الشارة يحسمها الخادم: الخطة وحدها لا تكفي — قد تكون الميزة مشتراة
          مفردةً على خطة مجانية، وهو ما لا تراه الواجهة */}
      {/* التثبيت على الشاشة الرئيسية — وعلى iPhone هو شرط الإشعارات لا تحسينها */}
      <InstallAppPrompt
        businessName={storePwa.shortName || storePwa.name || (restaurant as any)?.name}
        businessSlug={urlSlug}
        enabled={storePwa.enabled}
        message={storePwa.message}
        theme={storePwa.theme}
      />

      <PlatformBadge show={restaurant?.showPlatformBadge} source={(restaurant as any)?.slug} />
    </StorefrontI18nProvider>
    </StorefrontDesignProvider>
  );
};

// ==================== عناصر مساعدة ====================

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ textAlign: 'center', padding: '52px 20px', color: sf.muted, fontSize: 13.5 }}>{text}</div>
);

const sectionHeading: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 10,
  margin: '0 0 14px',
  fontSize: 'clamp(18px, 2.2vw, 22px)',
  fontWeight: 900,
  letterSpacing: '-0.01em',
  color: sf.text
};

// عمودٌ على الجوال، وعمودان أو ثلاثة على الحاسوب — لا قائمةً بعرض الجوال
// وسط شاشةٍ عريضة
const itemListStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
  gap: 12
};

const iconButtonStyle: React.CSSProperties = {
  width: 48,
  height: 48,
  display: 'grid',
  placeItems: 'center',
  borderRadius: sd.rButton,
  border: `1px solid ${sf.border}`,
  background: sf.card,
  color: sf.text,
  cursor: 'pointer',
  flexShrink: 0,
  padding: 0,
  boxShadow: sd.shadowCard
};

export default RestaurantPublicMenu;

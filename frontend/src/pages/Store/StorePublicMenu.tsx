// frontend/src/pages/Store/StorePublicMenu.tsx
//
// واجهة المتجر العامة — مبنية على مكونات storefront المشتركة.
//
// كانت هذه الصفحة تعيش بمعزل عن واجهة المطعم: رأس خاص بها، وسلة خاصة،
// وألوان مكتوبة يدوياً، فتبدو المنصة منصتين. الآن كلتاهما على الهيكل نفسه
// (StorefrontLayout / CartSheet / BottomCartBar) وتختلفان حيث يجب أن
// تختلفا فقط: **المطعم قائمة، والمتجر شبكة**.
//
// الفرق ليس ذوقاً: زبون المطعم يقرأ الأسماء بحثاً عن صنف يعرفه، وزبون
// المتجر يتصفّح بعينه. القائمة تعطي الصورة ثُمن المساحة، والشبكة تعطيها
// الصدارة.
//
// وأُصلحت في الطريق أعطال كانت تمنع البيع أو تكذب على الزبون:
//   • كان الطلب **يُلزم بتسجيل الدخول** بينما واجهة المطعم تقبل الضيف
//     والخادم يقبله — حاجز أمام كل زبون جديد بلا سبب.
//   • كانت العملة مكتوبة «ر.س» في رسالة واتساب ورسالة الكوبون، والمنصة
//     تسعّر بالليرة.
//   • كان **التوصيل** نوع الطلب الوحيد، فلا سبيل لطلب استلام.
//   • كانت صورة السلة تُقرأ من `product.imageUrl` وهو حقل لا وجود له،
//     فتظهر السلة بلا صور دائماً.

import SnowLayer from '@/components/effects/snow/SnowLayer';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useOrderAttemptKey } from '@/hooks/useOrderAttemptKey';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  IoClose,
  IoSwapVerticalOutline,
  IoPersonCircleOutline,
  IoReceiptOutline,
  IoCheckmark,
  IoPricetagsOutline,
  IoHeartOutline,
  IoLogOutOutline
} from 'react-icons/io5';

import PublicAdvertisements from '@/components/public/PublicAdvertisements';
import PublicMarketingSections from '@/components/public/PublicMarketingSections';
import StorefrontPopup from '@/components/storefront/StorefrontPopup';
import PublicFooter from '@/components/public/PublicFooter';
import OrderTrackingModal from '@/components/OrderTrackingModal';

import ShopLayout from '@/components/storefront/ShopLayout';
import ProductGridCard, { StorefrontProduct } from '@/components/storefront/ProductGridCard';
import CartSheet, { StorefrontOrderType, StorefrontPaymentMethod } from '@/components/storefront/CartSheet';
import { useCheckoutExtras, readCheckoutOptions, GiftBanner, LoyaltyBanner, readLoyalty, loyaltyAfterOrderMessage } from '@/components/storefront/checkout/CheckoutExtras';
import OrderPlacedSheet, { PlacedOrder } from '@/components/storefront/checkout/OrderPlacedSheet';
import type { WaOrderLine } from '@/utils/whatsapp';
import BottomCartBar from '@/components/storefront/BottomCartBar';
import BottomSheet from '@/components/storefront/BottomSheet';
import ProductOptionsSheet, {
  parseProductOptions,
  hasOptions,
  OptionsResult
} from '@/components/storefront/ProductOptionsSheet';
import StorefrontSkeleton from '@/components/storefront/StorefrontSkeleton';
import SubcategoryRail from '@/components/storefront/SubcategoryRail';
import useCatalogSearch from '@/hooks/useCatalogSearch';
import StorefrontSeo from '@/components/storefront/StorefrontSeo';
import PlatformBadge from '@/components/storefront/PlatformBadge';
import { PickedLocation } from '@/components/storefront/LocationPickerMap';
import DeliveryAddressFields from '@/components/storefront/DeliveryAddressFields';
import useDeliveryAddress from '@/hooks/useDeliveryAddress';

import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { useFavorites } from '@/hooks/useFavorites';
import { track, setTrackScope } from '../../services/track';
import { useTheme } from '@/context/ThemeContext';
import api, { getCurrentSubdomain } from '@/services/api';
import { businessUrl, peek, readThenRefresh, warmStorefrontPages } from '@/services/storefrontData';
import { useRememberedUi, useRememberedView } from '@/hooks/useRememberedView';
import { applyStorefrontTheme, sf } from '@/utils/storefrontTheme';
import { getStorefrontPath } from '@/utils/storefrontPaths';
import { sd } from '@/utils/storefrontDesign';
import { StorefrontDesignProvider } from '@/utils/storefrontDesignContext';
import { formatPrice } from '@/utils/currency';
import useDisplayCurrency from '@/hooks/useDisplayCurrency';
import { captureRef, clearRef, isSouqRef, orderAttribution } from '@/utils/referral';
import LocaleSwitcher from '@/components/storefront/LocaleSwitcher';
import useStorefrontLanguage from '@/hooks/useStorefrontLanguage';
import { calculateDistance } from '@/utils/distance';
import { resolveBadges } from '@/utils/catalogBadges';
import type { CartItem } from '@/services/types';
import { useSocket } from '@/hooks/useSocket';
import InstallAppPrompt from '../../components/storefront/InstallAppPrompt';
import useStoreManifest from '../../hooks/useStoreManifest';
import useCartSnapshot from '../../hooks/useCartSnapshot';
import { StorefrontI18nProvider, makeT } from '@/i18n/storefront';
import { activatePixels } from '@/services/pixels';
import { clearCheckoutDraft, readCheckoutDraft, writeCheckoutDraft } from '@/utils/checkoutDraft';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';
import { productParam } from '@/utils/productSlug';

// ==================== الأنواع ====================

interface Category {
  id: string;
  name: string;
  image?: string | null;
  position?: number;
}

interface StorePublicMenuProps {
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

type SortKey = 'featured' | 'price-low' | 'price-high' | 'newest' | 'discount';

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'featured', label: 'المقترح' },
  { key: 'discount', label: 'الأكثر تخفيضاً' },
  { key: 'price-low', label: 'السعر: من الأقل' },
  { key: 'price-high', label: 'السعر: من الأعلى' },
  { key: 'newest', label: 'الأحدث' }
];

/** قسم افتراضي للمنتجات بلا فئة — أفضل من إخفائها */
const UNCATEGORIZED = '__other__';

// ==================== المكوّن ====================

const StorePublicMenu: React.FC<StorePublicMenuProps> = ({
  businessId: propBusinessId,
  businessName: propBusinessName,
  businessSlug: propBusinessSlug,
  businessLogo: propBusinessLogo,
  businessCoverImage: propBusinessCoverImage,
  businessDescription: propBusinessDescription,
  businessPhone: propBusinessPhone,
  businessWhatsapp: propBusinessWhatsapp
}) => {
  const { slug: urlSlug } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();
  const location = useLocation();
  // سلّة هذا المتجر وحده — المعرّف من الموجّه إن مرّره، وإلا حين تُحمَّل بياناته
  const [cartScope, setCartScope] = useState<string | null>(propBusinessId || null);
  const { cart, addToCart, removeFromCart, updateQuantity, clearCart, getCartCount, isInitialized: cartInitialized } = useCart(cartScope);
  // يمنع تكرار الطلب حين يضيع الردّ ويعيد الزبون الضغط — hooks/useOrderAttemptKey.ts
  const orderAttempt = useOrderAttemptKey(cart);
  const { favorites, toggleFavorite } = useFavorites();
  const { setThemeColors } = useTheme();

  // ---------- الحالة ----------
  const [store, setStore] = useState<any | null>(null);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ما كان مختاراً حين غادر الزبون إلى منتجٍ ثم رجع
  const remembered = useRememberedUi<{
    searchQuery: string;
    sortBy: SortKey;
    activeCategory: string;
    onlyDiscounted: boolean;
  }>();
  const [searchQuery, setSearchQuery] = useState(remembered?.searchQuery ?? '');
  const [searchOpen, setSearchOpen] = useState(!!remembered?.searchQuery);
  const [sortBy, setSortBy] = useState<SortKey>(remembered?.sortBy ?? 'featured');
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>(remembered?.activeCategory ?? 'all');
  const [onlyDiscounted, setOnlyDiscounted] = useState(remembered?.onlyDiscounted ?? false);
  const [activeTag, setActiveTag] = useState<string | null>(null);



  const [cartOpen, setCartOpen] = useState(false);
  useEffect(() => {
    const checkoutRequested = (location.state as { openCart?: boolean } | null)?.openCart;
    if (!checkoutRequested || !cartInitialized) return;
    if (cart.length > 0) setCartOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [cart.length, cartInitialized, location.pathname, location.state, navigate]);

  const [optionsProduct, setOptionsProduct] = useState<StorefrontProduct | null>(null);
  const optionsProductGroups = useMemo(
    () => parseProductOptions((optionsProduct as any)?.options),
    [optionsProduct]
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [orderType, setOrderType] = useState<StorefrontOrderType>('delivery');
  // طريقة الدفع — كانت ترسل 'cash' حكماً، فشام كاش الذي يفعّله التاجر
  // لا يراه زبونٌ أبداً. يُعاد إلى النقد إن أطفأه التاجر بعد الاختيار.
  const [paymentMethod, setPaymentMethod] = useState<StorefrontPaymentMethod>('cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [shippingZones, setShippingZones] = useState<any[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<PickedLocation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // الطلب الذي سُجّل للتوّ — تعرضه شاشة «تمّ تسجيل طلبك» بزرّ واتساب والتتبّع
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null);
  const [placedLines, setPlacedLines] = useState<WaOrderLine[]>([]);

  const [couponCode, setCouponCode] = useState('');
  const [discountAmount, setDiscountAmount] = useState(0);

  const [showOrderTracking, setShowOrderTracking] = useState(false);
  const [myOrders, setMyOrders] = useState<any[]>([]);
  const [trackingOrder, setTrackingOrder] = useState<any>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const hydratedDraftScope = useRef<string | null>(null);

  const currentSlug = propBusinessSlug || urlSlug || getCurrentSubdomain();

  useEffect(() => {
    const businessId = store?.id as string | undefined;
    if (!businessId || hydratedDraftScope.current === businessId) return;
    const draft = readCheckoutDraft('store', businessId);
    if (draft) {
      if (draft.customerName !== undefined) setCustomerName(draft.customerName);
      if (draft.customerPhone !== undefined) setCustomerPhone(draft.customerPhone);
      if (draft.governorate !== undefined) setGovernorate(draft.governorate);
      if (draft.orderNotes !== undefined) setOrderNotes(draft.orderNotes);
      if (draft.address !== undefined) setAddress(draft.address);
      if (draft.orderType) setOrderType(draft.orderType as StorefrontOrderType);
      if (draft.paymentMethod) setPaymentMethod(draft.paymentMethod as StorefrontPaymentMethod);
      if (draft.deliveryLocation) setDeliveryLocation(draft.deliveryLocation as PickedLocation);
    }
    hydratedDraftScope.current = businessId;
  }, [store?.id]);

  useEffect(() => {
    const businessId = store?.id as string | undefined;
    if (!businessId || hydratedDraftScope.current !== businessId) return;
    writeCheckoutDraft('store', businessId, {
      customerName,
      customerPhone,
      governorate,
      orderNotes,
      address,
      orderType,
      paymentMethod,
      deliveryLocation
    });
  }, [store?.id, customerName, customerPhone, governorate, orderNotes, address, orderType, paymentMethod, deliveryLocation]);

  /**
   * رابط صفحة المنتج.
   *
   * على نطاق التاجر الفرعي لا يوجد جزء slug في المسار — الواجهة تتعرّف
   * على المتجر من المضيف. وعلى النطاق الرئيسي يلزم. بناء الرابط بصيغة
   * واحدة كان سيُنتج 404 في أحد الوضعين.
   */
  const productPath = (productId: string, name?: string) => {
    const segment = productParam(productId, name);
    return urlSlug ? `/${urlSlug}/product/${segment}` : `/product/${segment}`;
  };
  const [identifier, setIdentifier] = useState<string | null | undefined>(currentSlug);

  // عملة العرض: اختيار الزائر إن بدّل، وإلا افتراضيّ التاجر. الكائن يحمل
  // سعر الصرف معه، فيحوّل `formatPrice` بدل أن يبدّل الرمز وحده.
  const {
    currency,
    code: currencyCode,
    setCode: setCurrencyCode,
    options: currencyOptions,
  } = useDisplayCurrency(
    (store as any)?.currencySettings,
    (store as any)?.id,
    (store as any)?.currency
  );


  // رمز المسوّق: يُلتقط من الرابط ويُحفظ ثلاثين يوماً — الزائر لا يشتري في
  // نفس الزيارة عادةً، ورمزٌ يعيش في العنوان وحده يضيع عند أوّل تنقّل
  useEffect(() => {
    const id = (store as any)?.id;
    if (!id) return;
    const code = captureRef(id);
    // الزيارة تُسجَّل مرّةً عند الالتقاط لا مع كل تحميل صفحة
    // وسم السوق ليس مسوّقاً — لا نقرة إحالة له
    if (code && !isSouqRef(code)) api.post('/affiliate/track', { code }).catch(() => undefined);
  }, [(store as any)?.id]);

  // ---------- تحميل البيانات ----------
  // المحفوظ يُرسم فوراً (العودة من صفحة منتج)، والجديد يحلّ محلّه إن اختلف.
  // `useLayoutEffect` كي لا يظهر هيكل الانتظار لإطارٍ قبل المحفوظ.
  useLayoutEffect(() => {
    const idToUse = identifier || currentSlug;
    if (!idToUse) {
      setLoading(false);
      setLoadError('لا يوجد معرّف للمتجر');
      return;
    }

    let visited = false;
    if (!peek(businessUrl(idToUse))) setLoading(true);
    setLoadError(null);

    return readThenRefresh(businessUrl(idToUse), {
      onData: (business: any) => {
        if (!business?.id) {
          setLoadError('تعذّر تحميل بيانات المتجر');
          setLoading(false);
          return;
        }
        setCartScope(business.id);

        const merged = {
          ...business,
          name: business.name || propBusinessName,
          logo: business.logo || propBusinessLogo,
          coverImage: business.coverImage || propBusinessCoverImage,
          description: business.description || propBusinessDescription,
          phone: business.phone || propBusinessPhone,
          whatsapp: business.whatsapp || propBusinessWhatsapp,
          branchLabel: business.branchLabel || business.subdomain || business.slug
        };

        setStore(merged);
        // التتبّع بعد معرفة المتجر لا قبله: حدثٌ بلا معرّفٍ يُهمَل صامتاً
        setTrackScope('store', merged.id);
        // البكسل قبل الحدث الأوّل كي تصل «PageView» إلى حساب التاجر الإعلاني
        activatePixels(merged.tracking);
        if (!visited) track('view_store');
        visited = true;
        applyStorefrontTheme(merged, 'store');
        // ThemeContext يخدم بقية الصفحات — يبقى متزامناً مع متغيرات المتجر
        setThemeColors({
          primaryColor: merged.primaryColor,
          secondaryColor: merged.secondaryColor,
          backgroundColor: merged.backgroundColor,
          cardBgColor: merged.cardColor,
          surfaceColor: merged.surfaceColor,
          textColor: merged.textColor,
          mutedColor: merged.mutedColor,
          accentColor: merged.accentColor,
          fontFamily: merged.fontFamily
        } as any);

        setCategories(business.categories || []);
        setProducts(business.products || []);
        setBranches(business.linkedBranches || []);
        setIdentifier(business.slug || business.subdomain || idToUse);

        // التوصيل ليس متاحاً دائماً — لا نبدأ بنوع طلب يرفضه المتجر
        if (business.deliverySettings?.enableDelivery === false) {
          setOrderType('takeaway');
        }
        setLoading(false);
      },
      onError: (error, hadCached) => {
        console.error('Error fetching store data:', error);
        const missing = error?.response?.status === 404;
        if (hadCached && !missing) return;
        setLoadError(missing ? 'هذا المتجر غير موجود أو تم إيقافه' : 'تعذّر تحميل بيانات المتجر');
        setLoading(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSlug]);

  useEffect(() => {
    if (isAuthenticated && user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerPhone((prev) => prev || (user as any).phone || '');
    }
  }, [isAuthenticated, user]);

  // ---------- اشتقاقات ----------
  const cartCount = getCartCount();
  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );

  // لقطة السلّة للتذكير التلقائي — تُلتقط حين تكون السلّة مفتوحةً وفيها
  // أصناف، لا مع كل إضافة
  useCartSnapshot({
    businessId: (store as any)?.id,
    businessType: 'store',
    active: cartOpen && cart.length > 0,
    items: cart.map((i: any) => ({ name: i.name, quantity: i.quantity })),
    total: cartTotal,
    phone: customerPhone
  });

  // بيان التطبيق باسم هذا المتجر وهويته — يستبدل بيان المنصّة داخل
  // صفحته، ويحدّد هل تُعرض دعوة التثبيت أصلاً (الميزة تُشترى)
  const storePwa = useStoreManifest((store as any)?.slug || urlSlug);

  // لغة عرض المحتوى — من إعدادات المتجر التي يحسبها الخادم بحسب استحقاق
  // `multi_language`، فلا يظهر الزرّ لمن لم يشترِ الميزة
  const language = useStorefrontLanguage(urlSlug || propBusinessSlug, (store as any)?.languageSettings);

  // المعرّف اللفظي للروابط — من الكائن إن حُمّل، وإلا من المسار
  const storeSlug = (store as any)?.slug || urlSlug || '';

  /**
   * البحث العميق على الخادم — الاسم والوصف وSKU والوسوم والمقاسات والقسم.
   *
   * التصفية المحلّية أدناه تبقى جسراً حتى يصل الردّ، وبديلاً إن تعذّر.
   */
  const catalogSearch = useCatalogSearch<StorefrontProduct>(
    (store as any)?.slug || currentSlug,
    searchQuery
  );
  // الصفحة فوق المزوّد فلا تراه — تبني دالّتها من نفس اللغة
  const t = useMemo(() => makeT(language.lang), [language.lang]);

  const quantityByProductId = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((item) => map.set(item.id, (map.get(item.id) || 0) + item.quantity));
    return map;
  }, [cart]);

  const searchTerm = searchQuery.trim().toLowerCase();
  const isSearching = searchTerm.length > 0;

  /**
   * هل رتّب التاجر منتجاته؟
   *
   * المنتجات غير المرتّبة كلّها `sortOrder = 0`، فوجود قيمتين مختلفتين
   * هو الدليل الوحيد على تدخّلٍ مقصود. ولا يكفي «> 0»: التاجر قد يجعل
   * منتجاً واحداً أوّلَ القائمة فيبقى صفراً وما بعده يكبر.
   */
  const isCurated = useMemo(() => {
    const first = (products[0] as any)?.sortOrder;
    return products.some((p) => (p as any).sortOrder !== first);
  }, [products]);

  const sortProducts = useCallback(
    (list: StorefrontProduct[]): StorefrontProduct[] => {
      const copy = [...list];
      switch (sortBy) {
        case 'price-low':
          return copy.sort((a, b) => a.price - b.price);
        case 'price-high':
          return copy.sort((a, b) => b.price - a.price);
        case 'newest':
          return copy.sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );
        case 'discount':
          return copy.sort(
            (a, b) => (resolveBadges(b).discountPercent || 0) - (resolveBadges(a).discountPercent || 0)
          );
        default:
          /**
           * «المقترح»: **ترتيب التاجر إن رتّب، وإلا فالمخفَّض ثم الرائج.**
           *
           * كان يفرز بالنتيجة دائماً — فيرفع المخفَّض فوق كل شيء ويدهس
           * الترتيب الذي سحبه التاجر بيده. رُصد فعلاً: الخادم يرسل
           * «بيجامة» أوّلاً والصفحة تعرض «بلوزة» لأن لها خصماً.
           *
           * والقاعدة تخدم الحالتين: من رتّب متجره يُعرض ترتيبه كما هو،
           * ومن لم يرتّب (كل القيم صفر) لا يُعرض له ترتيبٌ تُقرّره القاعدة
           * بل يُرفَع المخفَّض ليُرى.
           */
          if (isCurated) return copy;
          return copy.sort((a, b) => score(b) - score(a));
      }
    },
    [sortBy, isCurated]
  );

  /**
   * فرعيّات الفرع المفتوح — صفٌّ ثانٍ يظهر عند اختيار أبٍ له أبناء.
   *
   * **والصفّ يبقى بعد اختيار الفرعيّ نفسه.** كان يُبنى على أبناء المختار
   * وحده، فمن نقر «قمصان» اختفى صفُّه: لا «بناطيل» ولا طريقٌ جانبيٌّ
   * إليها إلا بالعودة إلى الأب. فمرجع الصفّ هو **الأب** — أي المختارُ إن
   * كان رئيسياً، وأبوه إن كان فرعياً — فتظهر الأخوات في الحالتين.
   *
   * وتُصفَّى بما فيه منتجات: قسمٌ فرعيّ فارغ في الشريط يُحبط الزبون.
   */
  const subCategories = useMemo(() => {
    if (activeCategory === 'all' || isSearching) return [];
    const selected = categories.find((c) => c.id === activeCategory);
    const rowParent = (selected as any)?.parentId || activeCategory;
    const counts = new Map<string, number>();
    // صورة أوّل منتجٍ في القسم — بديلٌ حين لا يرفع التاجر صورةً للقسم نفسه،
    // وهو الغالب: بطاقة قسمٍ مصوّرة أوضح من حرفٍ على لون
    const firstImage = new Map<string, string>();
    products.forEach((p) => {
      const id = (p as any).categoryId;
      if (!id) return;
      counts.set(id, (counts.get(id) || 0) + 1);
      if (!firstImage.has(id)) {
        const cover = coverOf(p);
        if (cover) firstImage.set(id, cover);
      }
    });
    return categories
      .filter((c) => (c as any).parentId === rowParent && (counts.get(c.id) || 0) > 0)
      .map((c) => ({
        id: c.id,
        name: language.pick(c, 'name'),
        image: c.image || firstImage.get(c.id) || null,
        count: counts.get(c.id) || 0
      }));
  }, [categories, products, activeCategory, isSearching, language]);

  /**
   * ما يُبرزه الشريط الرئيسيّ — الأبُ حين يكون المختار ابنه.
   *
   * الشريط الرئيسيّ لا يعرض إلا الرئيسيّات، ومقارنته بالهوية في ثلاثة
   * مواضع. فلو مرّرنا الابن لم تُبرَز شريحةٌ أصلاً: يرى الزبون منتجاتٍ
   * مصفّاة ولا قسمَ مختاراً — فيقرأها خللاً. والقيمةُ الواحدة هنا تُصلح
   * المواضع الثلاثة بلا لمس القوالب.
   */
  const navActiveCategory = useMemo(() => {
    if (activeCategory === 'all') return activeCategory;
    const selected = categories.find((c) => c.id === activeCategory);
    return ((selected as any)?.parentId as string | undefined) || activeCategory;
  }, [categories, activeCategory]);

  /** معرّفات القسم المختار وفرعيّاته — بها تُصفّى المنتجات */
  const activeCategoryIds = useMemo(() => {
    if (activeCategory === 'all') return null;
    const children = categories
      .filter((c) => (c as any).parentId === activeCategory)
      .map((c) => c.id);
    return new Set([activeCategory, ...children]);
  }, [categories, activeCategory]);



  /** المنتجات بعد البحث والتصفية والترتيب */
  /**
   * المنتجات بلغة العرض.
   *
   * **الترجمة عند المصدر لا في كل بطاقة:** البطاقات تقرأ `name` مباشرةً،
   * وتمريرُ اللغة إلى كلٍّ منها كان يعني تعديل خمسة مكوّنات وتذكّرَ ذلك في
   * كل مكوّنٍ جديد. أمّا استبدال الحقل هنا فيجعل كل ما بعده يعمل بلا علم.
   *
   * والبحث يجري على القائمة المترجَمة: من يقرأ الإنجليزية يبحث بها.
   */
  const localizedProducts = useMemo(() => {
    if (language.lang !== 'en') return products;
    return products.map((p: any) => ({
      ...p,
      name: language.pick(p, 'name'),
      description: language.pick(p, 'description')
    }));
  }, [products, language]);

  /**
   * وسوم المنتجات المعروضة — شريط تصفيةٍ ثانٍ.
   *
   * تُشتقّ من المنتجات المرئية لا من الكتالوج كلّه: وسمٌ لا منتج له في
   * القسم الحالي شريحةٌ تُفرغ الشاشة عند نقرها.
   */
  const visibleTags = useMemo(() => {
    const counts = new Map<string, { label: string; n: number }>();
    localizedProducts.forEach((p) => {
      if (activeCategoryIds && !activeCategoryIds.has((p as any).categoryId)) return;
      const raw = (p as any).tags;
      const list = Array.isArray(raw) ? raw : [];
      list.forEach((tag: unknown) => {
        if (typeof tag !== 'string' || !tag.trim()) return;
        const key = tag.trim().toLowerCase();
        const entry = counts.get(key);
        if (entry) entry.n += 1;
        else counts.set(key, { label: tag.trim(), n: 1 });
      });
    });
    return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 20);
  }, [localizedProducts, activeCategoryIds]);

  const visibleProducts = useMemo(() => {
    let list = localizedProducts;

    if (isSearching) {
      if (catalogSearch.items) {
        // نتائج الخادم بترتيبها بالصلة، مطابقةً بالمعرّف على المنتجات المحمّلة
        // (المترجَمة). ومنتجٌ لم يُحمَّل بعد يُعرض كما أرسله الخادم.
        const byId = new Map(localizedProducts.map((p) => [p.id, p]));
        list = catalogSearch.items.map((hit: any) =>
          byId.get(hit.id) ||
          (language.lang === 'en'
            ? { ...hit, name: language.pick(hit, 'name'), description: language.pick(hit, 'description') }
            : hit)
        );
      } else {
        const matches = (value: unknown) => String(value ?? '').toLowerCase().includes(searchTerm);
        list = list.filter(
          (p: any) =>
            matches(p.name) ||
            matches(p.description) ||
            matches(p.sku) ||
            (Array.isArray(p.tags) && p.tags.some(matches))
        );
      }
    } else if (activeCategoryIds) {
      // القسم **وفرعيّاته**: اختيار «ملابس» يعرض ما تحت «قمصان» و«بناطيل»
      list = list.filter((p) => activeCategoryIds.has((p as any).categoryId || UNCATEGORIZED));
    }

    if (activeTag) {
      const needle = activeTag.toLowerCase();
      list = list.filter((p) => {
        const raw = (p as any).tags;
        return Array.isArray(raw) && raw.some((t: unknown) => typeof t === 'string' && t.toLowerCase() === needle);
      });
    }

    if (onlyDiscounted) {
      list = list.filter((p) => resolveBadges(p).hasDiscount);
    }

    // ترتيب الخادم بالصلة يُحترم ما لم يختر الزبون ترتيباً آخر صراحةً
    if (isSearching && catalogSearch.items && sortBy === 'featured') return list;
    return sortProducts(list);
  }, [
    localizedProducts,
    isSearching,
    searchTerm,
    activeCategoryIds,
    activeTag,
    onlyDiscounted,
    sortProducts,
    catalogSearch.items,
    sortBy,
    language
  ]);

  /**
   * الوسم يسقط عند تبديل القسم أو البحث.
   *
   * وسمٌ اختاره الزبون في «ملابس» قد لا يوجد في «أحذية»، فيبقى مفعّلاً
   * وتُفرَغ الشاشة بلا سببٍ يظهر — ويظنّ القسم فارغاً.
   */
  useEffect(() => {
    setActiveTag(null);
  }, [activeCategory, isSearching]);

  /**
   * صفوف صفحة البداية — لهيكل «صفحة أقسام» وحده.
   *
   * **تُترك فارغة عند البحث أو التصفية:** الزبون الذي كتب كلمةً يريد
   * نتائجها لا مختاراتٍ فوقها. وحينها يعرض الهيكل الشبكة الكاملة وحدها.
   *
   * **والقسم الفارغ لا يُعرض:** متجرٌ بلا حسومات كان سيُظهر عنوان
   * «الحسومات» وتحته فراغ — وهو أسوأ من غياب العنوان.
   */
  const homeSections = useMemo(() => {
    if (isSearching || activeCategory !== 'all' || onlyDiscounted) return [];

    const take = 10;
    const newest = [...localizedProducts]
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, take);
    const discounted = localizedProducts
      .filter((p) => resolveBadges(p).hasDiscount)
      .sort((a, b) => (resolveBadges(b).discountPercent || 0) - (resolveBadges(a).discountPercent || 0))
      .slice(0, take);
    const popular = localizedProducts
      .filter((p) => (p as any).isPopular || ((p as any).ordersCount || 0) > 0)
      .sort((a, b) => (((b as any).ordersCount || 0) - ((a as any).ordersCount || 0)))
      .slice(0, take);

    return [
      { key: 'new', title: t('وصل حديثاً'), items: newest, onViewAll: () => setSortBy('newest') },
      { key: 'sale', title: t('الحسومات'), items: discounted, onViewAll: () => setOnlyDiscounted(true) },
      { key: 'popular', title: t('الأكثر مبيعاً'), items: popular, onViewAll: () => setSortBy('featured') }
    ].filter((section) => section.items.length > 1);
  }, [localizedProducts, isSearching, activeCategory, onlyDiscounted, t]);

  /** الفئات التي تحوي منتجاً فعلاً — فئة فارغة في الشريط تُحبط الزبون */
  const navCategories = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((p) => {
      const id = (p as any).categoryId || UNCATEGORIZED;
      counts.set(id, (counts.get(id) || 0) + 1);
    });

    /**
     * عدد المنتجات في التصنيف **وفرعيّاته**.
     *
     * بلا الجمع يظهر التصنيف الرئيسيّ بصفرٍ لمن وزّع منتجاته على
     * الفرعيّات — فيُخفى من الشريط، وهو أوّل ما يفعله من يستعمل الميزة.
     */
    const deepCount = (categoryId: string) =>
      (counts.get(categoryId) || 0) +
      categories
        .filter((c) => (c as any).parentId === categoryId)
        .reduce((sum, child) => sum + (counts.get(child.id) || 0), 0);

    // الشريط يعرض الرئيسيّات وحدها — والفرعيّات تظهر في صفٍّ تحته بعد
    // اختيار أبيها، فلا يمتلئ الشريط بعشرين قسماً لا يعرف الزبون علاقتها
    const named = categories
      .filter((c) => !(c as any).parentId && deepCount(c.id) > 0)
      .map((c) => ({
        id: c.id,
        name: language.pick(c, 'name'),
        image: c.image,
        count: deepCount(c.id)
      }));

    if ((counts.get(UNCATEGORIZED) || 0) > 0) {
      named.push({
        id: UNCATEGORIZED,
        name: t('منتجات أخرى'),
        image: null,
        count: counts.get(UNCATEGORIZED)!
      });
    }

    // «الكل» بلاطة مثل غيرها: في نمط البلاطات لا يوجد شريط يحمل خياراً
    // منفصلاً، فبلا هذه لا سبيل للعودة من قسم إلى كل المنتجات
    return named.length > 1
      ? [{ id: 'all', name: t('كل المنتجات'), image: store?.allProductsImage || null, count: products.length }, ...named]
      : named;
  }, [products, categories, language, store?.allProductsImage]);

  /**
   * المفضّلة **من هذا المتجر وحده**.
   *
   * useFavorites يخزّن مفضّلة كل المتاجر في مفتاح واحد بالمتصفح. عرضها
   * كلها هنا كان سيُظهر للزبون منتجات متجر آخر داخل هذا المتجر — ولا
   * سبيل لإضافتها إلى سلته أصلاً.
   */
  const favoriteProducts = useMemo(
    () => products.filter((p) => favorites.has(p.id)),
    [products, favorites]
  );

  const discountedCount = useMemo(
    () => products.filter((p) => resolveBadges(p).hasDiscount).length,
    [products]
  );

  // ---------- السلة ----------
  const toCartItem = (product: StorefrontProduct): CartItem =>
    ({
      id: product.id,
      name: product.name,
      price: product.price,
      originalPrice: Number(product.originalPrice) || product.price,
      quantity: 1,
      // الصورة من نفس المصدر الذي تعرضه البطاقة — لا من حقل مخترع
      image: coverOf(product),
      notes: ''
    } as CartItem);

  /**
   * الإضافة إلى السلة.
   *
   * منتج بخيارات لا يُضاف بنقرة: لونٌ أو مقاسٌ غير محدَّد يعني اتصالاً من
   * التاجر ليسأل — والاتصال يُلغي نصف الطلبات. فيُفتح لوح الاختيار أولاً.
   */
  // addToCart يعرض رسالته بنفسه — رسالة ثانية هنا تُظهر إشعارين لنقرة
  const handleAdd = (product: StorefrontProduct) => {
    if (hasOptions((product as any).options)) {
      setOptionsProduct(product);
      return;
    }
    track('add_to_cart', (product as any).id, { value: product.price, contentName: product.name });
    addToCart(toCartItem(product));
  };

  const confirmOptions = (result: OptionsResult) => {
    if (!optionsProduct) return;

    // العرض بسعر الوحدة بعد الخيارات؛ الخادم يعيد حسابه من المخزَّن
    const addons: string[] = [];
    let size: string | undefined;
    parseProductOptions((optionsProduct as any).options).forEach((group) => {
      const picked = result.selection[group.name];
      const labels = Array.isArray(picked) ? picked : picked ? [picked] : [];
      labels.forEach((label) => {
        if (group.type === 'single' && !size) size = label;
        else addons.push(`${group.name}: ${label}`);
      });
    });

    // ومن مرّ بلوح الخيارات أضاف إلى السلّة أيضاً — تخطّيه هنا يُنقص
    // العدّاد لكل منتجٍ له مقاسٌ أو لون، وهي أكثر منتجات المتاجر
    track('add_to_cart', (optionsProduct as any).id, {
      value: result.unitPrice * result.quantity,
      contentName: optionsProduct.name
    });
    addToCart({
      ...toCartItem(optionsProduct),
      price: result.unitPrice,
      quantity: result.quantity,
      size,
      addons,
      selectedOptions: result.selectedOptions
    });
    setOptionsProduct(null);
  };

  const handleQuantityChange = (product: StorefrontProduct, next: number) => {
    const line = cart.find((item) => item.id === product.id);
    if (!line) {
      if (next > 0) handleAdd(product);
      return;
    }
    // ⚠️ useCart يعرّف السطر بـ (id, size) لا بمفتاح مركّب. تمرير مفتاح
    // مركّب كمعرّف لا يطابق شيئاً، فتصمت الإزالة والتعديل بلا خطأ.
    if (next < 1) removeFromCart(line.id, line.size, line.addons, line.variantKey);
    else updateQuantity(line.id, next, line.size, line.addons, line.variantKey);
  };

  const applyCoupon = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    try {
      const data: any = await api.get(
        `/coupons/validate/${encodeURIComponent(trimmed)}?orderTotal=${cartTotal}${
          (store as any)?.slug ? `&slug=${encodeURIComponent((store as any).slug)}` : ''
        }`
      );
      setCouponCode(trimmed);
      setDiscountAmount(Number(data?.discountAmount) || 0);
      toast.success(`طُبِّق الكوبون — خصم ${formatPrice(Number(data?.discountAmount) || 0, currency)}`);
    } catch (error: any) {
      setCouponCode('');
      setDiscountAmount(0);
      toast.error(error?.response?.data?.error || 'كوبون غير صالح');
    }
  };

  /**
   * كوبون نافذة العرض. الكوبون يُتحقَّق منه على مجموع السلّة ويلزمه حساب،
   * والزبون غالباً يضغط «طبّق» وسلّته فارغة — فيُحفظ الكود ويُطبَّق وحده
   * حين تكتمل الشروط، بدل رسالة خطأ في أوّل ثانية من زيارته.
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
        ? `حفظنا الكوبون ${code} — يُطبَّق في سلّتك حين تضيف منتجاً`
        : `حفظنا الكوبون ${code} — سجّل دخولك عند الطلب ليُطبَّق`,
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

  /**
   * بطاقة منتج — **دالّةٌ واحدة** تستعملها الشبكة والصفوف المنسّقة.
   *
   * كانت مكتوبةً ثلاث مرّات في هذا الملفّ بنفس اثنتي عشرة خاصّية. وإضافة
   * الصفوف المنسّقة كانت ستجعلها أربعاً — أي أن نسيان `onToggleFavorite`
   * في نسخةٍ منها يعني قلباً لا يعمل في مكانٍ واحد دون غيره.
   */
  const renderProductCard = useCallback(
    (product: StorefrontProduct) => (
      <ProductGridCard
        key={product.id}
        href={productPath(product.id, product.name)}
        product={product}
        currency={currency}
        quantityInCart={quantityByProductId.get(product.id) || 0}
        onAdd={handleAdd}
        onQuantityChange={handleQuantityChange}
        onOpen={(p) => navigate(productPath(p.id, p.name), { state: { fromStore: true } })}
        isFavorite={favorites.has(product.id)}
        onToggleFavorite={(p) =>
          toggleFavorite({
            id: p.id,
            type: 'product',
            name: p.name,
            price: p.price,
            image: coverOf(p)
          } as any)
        }
      />
    ),
    [
      productPath,
      currency,
      quantityByProductId,
      handleAdd,
      handleQuantityChange,
      navigate,
      favorites,
      toggleFavorite
    ]
  );

  // ---------- التوصيل ----------
  // مناطق التوصيل التي فعّلها التاجر — فارغةٌ تعني أنه لم يضبطها بعد،
  // وحينها يبقى الحساب القديم بالمسافة كما هو
  useEffect(() => {
    const slug = (store as any)?.slug || urlSlug;
    if (!slug) return;
    let cancelled = false;
    (async () => {
      try {
        const data: any = await api.get(`/shipping/public/${encodeURIComponent(slug)}`);
        if (!cancelled) setShippingZones(Array.isArray(data) ? data : []);
      } catch {
        // غياب المناطق لا يمنع الطلب — الحساب القديم يعمل
      }
    })();
    return () => { cancelled = true; };
  }, [(store as any)?.slug, urlSlug]);

  const selectedZone = useMemo(
    () => shippingZones.find((z) => z.governorate === governorate) || null,
    [shippingZones, governorate]
  );

  // العنوان المنظَّم (محافظة ← منطقة ← نقطة دالّة) حين يضبط التاجر مناطقه
  const deliveryAddr = useDeliveryAddress({
    slug: (store as any)?.slug || urlSlug,
    zones: shippingZones,
    subtotal: cartTotal - discountAmount
  });

  const deliveryFee = useMemo(() => {
    if (orderType !== 'delivery') return 0;
    if (deliveryAddr.enabled) return deliveryAddr.fee;

    // **المنطقة تغلب حساب المسافة:** التاجر الذي ضبط أجرة محافظته قصد
    // رقماً بعينه، وحسابُ المسافة فوقه يعطي رقماً ثالثاً لا هو اختاره
    // ولا يفهمه الزبون.
    if (selectedZone) {
      const afterDiscount = cartTotal - discountAmount;
      const free = selectedZone.freeOverAmount;
      if (free && afterDiscount >= Number(free)) return 0;
      return Math.round(Number(selectedZone.fee) || 0);
    }
    if (shippingZones.length > 0) return 0;

    const settings = store?.deliverySettings;
    if (!settings) return 0;

    const base = Number(settings.baseFee) || 0;
    const afterDiscount = cartTotal - discountAmount;
    if (settings.freeDeliveryAbove && afterDiscount >= Number(settings.freeDeliveryAbove)) return 0;

    // بلا موقع محدَّد نعرض الرسم الأساس لا صفراً: صفرٌ يوهم الزبون
    // بتوصيل مجاني ثم يفاجئه الرقم
    if (!deliveryLocation || !store?.latitude || !store?.longitude) return Math.round(base);

    try {
      const distance = calculateDistance(
        parseFloat(store.latitude),
        parseFloat(store.longitude),
        deliveryLocation.lat,
        deliveryLocation.lng
      );
      const minDistance = Number(settings.minDistance) || 0;
      const perKm = Number(settings.feePerKm) || 0;
      const extra = distance > minDistance ? (distance - minDistance) * perKm : 0;
      return Math.round(base + extra);
    } catch {
      return Math.round(base);
    }
  }, [orderType, store, cartTotal, discountAmount, deliveryLocation, selectedZone, shippingZones, deliveryAddr.enabled, deliveryAddr.fee]);

  // ---------- إرسال الطلب ----------
  const submitOrder = async () => {
    if (cart.length === 0) {
      toast.error(t('السلة فارغة'));
      return;
    }

    // صاحب الحساب لا يُسأل عمّا نعرفه — إلا في الهدية (البيانات للمستلم)
    const account = isAuthenticated && user && !checkoutExtras.giftOn ? { name: user.name, phone: (user as any).phone } : null;
    const effectiveName = customerName.trim() || account?.name?.trim() || '';
    const effectivePhone = customerPhone.trim() || account?.phone?.trim() || '';
    if (!effectiveName || !effectivePhone) {
      toast.error(t('الاسم ورقم الهاتف مطلوبان'));
      return;
    }
    if (orderType === 'delivery' && !deliveryAddr.enabled && !deliveryLocation && !address.trim()) {
      toast.error(t('حدّد موقع التوصيل أو اكتب العنوان'));
      return;
    }

    // **بعد التحقّق لا قبله:** من ضغط الزرّ وحقولُه ناقصة لم يبدأ دفعاً،
    // وحسابُه يجعل «بدأوا الدفع» أعلى من «أضافوا للسلّة» بلا معنى
    track('begin_checkout', undefined, { value: cartTotal - discountAmount + deliveryFee });

    setSubmitting(true);
    try {
      const subtotal = cartTotal;
      const total = subtotal - discountAmount + deliveryFee;

      // الطلب كضيف — الخادم يقبل POST /api/orders علناً، وواجهة المطعم
      // تفعلها منذ البداية. إلزام المتجر بتسجيل الدخول كان حاجزاً بلا سبب.
      const orderData = {
        storeId: store?.id,
        customerName: effectiveName,
        customerPhone: effectivePhone,
        notes: orderNotes.trim() || undefined,
        items: cart.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
          price: item.originalPrice,
          finalPrice: item.price,
          notes: item.notes,
          // الخادم يتحقّق منها ويحسب فرق السعر — لا نرسل السعر النهائي حكماً
          selectedOptions: item.selectedOptions
        })),
        subtotal,
        discountAmount,
        couponCode: couponCode || undefined,
        total,
        paymentMethod: (store as any)?.paymentOptions?.methods?.includes(paymentMethod) ? paymentMethod : 'cash',
        orderType,
        deliveryAddress:
          orderType === 'delivery' ? deliveryLocation?.address || address.trim() : undefined,
        deliveryLat: orderType === 'delivery' ? deliveryLocation?.lat : undefined,
        deliveryLng: orderType === 'delivery' ? deliveryLocation?.lng : undefined,
        deliveryFee: orderType === 'delivery' ? deliveryFee : 0,
        // الخادم يُعيد حسابها من المحافظة ولا يثق بما نرسله — هذه للعرض
        governorate: orderType === 'delivery' ? governorate || null : null,
        // يُتجاهَل بصمت إن كان منتهياً أو لنشاطٍ آخر — الخادم يتحقّق
        // من وصل من السوق: مصدر الطلب `souq`؛ وإلا رمز المسوّق إن وُجد
        ...orderAttribution((store as any)?.id),
        // يغلب حقول العنوان أعلاه حين تكون المناطق مضبوطة
        ...(orderType === 'delivery' && deliveryAddr.enabled ? deliveryAddr.payload : {}),
        // هدية المغترب — الخادم يتحقّق ويحسب؛ العربون لا يُرسَل بل يُحسب هناك
        ...checkoutExtras.payload
      };

      const response: any = await api.post('/orders', { ...orderData, idempotencyKey: orderAttempt.current() });
      orderAttempt.reset();

      track('order_placed', undefined, { value: total });
      toast.success(t('تم إرسال طلبك — يتابعه المتجر الآن 🎉'));
      // بطاقة الأختام: «بقي لك N طلبات» أو «طُبّقت مكافأتك»
      {
        const loyaltyMsg = loyaltyAfterOrderMessage(response?.loyalty, language.lang);
        if (loyaltyMsg) toast(loyaltyMsg, { icon: '🎟️', duration: 6000 });
      }
      // الرمز استُهلك: إبقاؤه ينسب كل طلبٍ لاحق للمسوّق نفسه
      clearRef((store as any)?.id);
      clearCheckoutDraft('store', store?.id);
      if (orderType === 'delivery' && deliveryAddr.enabled) deliveryAddr.remember();
      clearCart();
      setCartOpen(false);
      setOrderNotes('');
      setCouponCode('');
      setDiscountAmount(0);

      // ⚠️ كان يفتح واتساب تلقائياً هنا.
      //
      // الطلب يصل لوحة التاجر ويُطلق إشعاراً فورياً عبر السوكِت — فتح
      // واتساب لم يكن يُرسل شيئاً، بل يخطف متصفّح **الزبون** إلى تطبيق
      // آخر برسالة عليه أن يرسلها بنفسه. فمن لم ينتبه ظنّ أن الطلب لم
      // يُسجَّل، ومن أرسلها كرّر الطلب على التاجر.
      //
      // بدلها: تتبّع الطلب فوراً — وهو ما يريده الزبون بعد الضغط.
      fetchMyOrders();
      // شاشة «تمّ تسجيل طلبك» أوّلاً: رقم الطلب وزرّ واتساب وما يُدفع مسبقاً،
      // ومنها إلى التتبّع. أسطر السلّة تُلتقط من `cart` — ما زال لقطة هذا
      // الرسم رغم إفراغها أعلاه.
      const created = response?.data || response;
      if (created?.id) {
        setPlacedLines(cart.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          price: i.price,
          extras: (Array.isArray(i.selectedOptions) && i.selectedOptions.length > 0
            ? i.selectedOptions.map((option) => `${option.name}: ${option.value}${option.priceDelta !== 0 ? ` (${option.priceDelta > 0 ? '+' : ''}${option.priceDelta})` : ''}`)
            : [i.size, ...(i.addons || [])])
            .filter(Boolean)
            .join('، ') || null
        })));
        setPlacedOrder(created);
        checkoutExtras.reset();
      } else {
        setShowOrderTracking(true);
      }
    } catch (error: any) {
      console.error('Error submitting order:', error);
      // ⚠️ السلّة والمسودّة تبقيان: إفراغهما هنا كان يُضيّع على الزبون ما
      // اختاره وكتبه كلّما انقطعت الشبكة أو نفدت قطعة — والرسالة نفسها تقول
      // له «سلّتك محفوظة، أعد المحاولة». وإعادة المحاولة آمنة بمفتاح الطلب.
      // بلا ردٍّ = الشبكة لا الخادم: نقول ذلك صراحةً، فالزبون لا يعيد الطلب
      // عشر مرّات ظنّاً أن العطل في المتجر
      toast.error(
        error?.response?.data?.error ||
          (!error?.response
            ? t('لا اتصال بالإنترنت — لم يُرسل طلبك. سلّتك محفوظة، أعد المحاولة حين يعود الاتصال.')
            : 'تعذّر إرسال الطلب، حاول مجدداً'),
        { duration: 6000 }
      );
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
   * تحديث الطلب لحظياً.
   *
   * الخادم يبثّ `order:updated` إلى غرفة صاحب الطلب — وكان لا أحد يسمعه على
   * الواجهة. فيجهّز التاجر الطلب ويخرج به السائق، والزبون ينظر إلى «قيد
   * الانتظار» لأنه لم يحدّث الصفحة، فيتّصل بالمتجر ليسأل. وهو بالضبط ما
   * تُفترض شاشة التتبّع أن تمنعه.
   *
   * والبطاقة المفتوحة تُحدَّث معها: تركُها على حالتها القديمة أسوأ من عدم
   * التحديث، لأن الزبون يراها مفتوحةً أمامه فيصدّقها.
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

      // ثم نُعيد الجلب بهدوء: حدث السوكِت يحمل رؤوس الطلب لا أصنافه
      fetchMyOrders(true);
    }
  });

  // إضافات إتمام الطلب (هدية المغترب، المعاينة، العربون) — قبل شاشات الحالة
  // لأنها خطّاف. أنواع الطلب تُحسب هنا بنفس قاعدة `availableOrderTypes` أدناه.
  const checkoutOptions = useMemo(() => readCheckoutOptions(store), [store]);
  const checkoutExtras = useCheckoutExtras({
    options: checkoutOptions,
    items: cart,
    products: products as any,
    currency,
    total: Math.max(0, cartTotal - discountAmount + deliveryFee),
    customerPhone,
    availableOrderTypes: store?.deliverySettings?.enableDelivery !== false ? ['delivery', 'takeaway'] : ['takeaway'],
    orderType,
    onOrderTypeChange: setOrderType
  });

  useRememberedView(!loading, { searchQuery, sortBy, activeCategory, onlyDiscounted });

  // صفحة المنتج تُجهَّز بعد ظهور المتجر — النقرة لا تنتظر شيفرتها
  useEffect(() => {
    if (!loading && store) warmStorefrontPages();
  }, [loading, store]);

  // ---------- شاشات الحالة ----------
  if (loading) return <StorefrontSkeleton />;

  if (loadError || !store) {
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
          <div style={{ fontSize: 52, marginBottom: 14 }}>🛍️</div>
          <h1 style={{ fontSize: 19, fontWeight: 800, marginBottom: 8 }}>{loadError}</h1>
          <p style={{ color: sf.muted, fontSize: 13.5, lineHeight: 1.9 }}>{t('تأكد من صحة الرابط أو تواصل مع المتجر.')}</p>
        </div>
      </div>
    );
  }

  const deliveryEnabled = store.deliverySettings?.enableDelivery !== false;
  const availableOrderTypes: StorefrontOrderType[] = deliveryEnabled
    ? ['delivery', 'takeaway']
    : ['takeaway'];

  return (
    // المزوّد يلفّ الشجرة كلّها: البطاقات والسلّة والرأس تقرأ اللغة
    // منه بلا تمريرٍ عبر عشرة مكوّنات
    // ونموذج العرض معها: البطاقة والشريط وصفحة المنتج تقرأ منه
    // أيّ هيكلٍ اختاره التاجر
    <StorefrontDesignProvider value={(store as any)?.storefrontDesign}>
    <StorefrontI18nProvider lang={language.lang}>
      {/* ثلج الشتاء على بطاقات الأصناف وحروف الاسم */}
      <SnowLayer surfaces=".sf-lift" texts="h1" maxDepth={19} />
      <StorefrontSeo business={store} type="store" itemCount={products.length} />

      <ShopLayout
        name={language.pick(store, 'name')}
        openingHours={(store as any).openingHours}
        deliverySettings={store.deliverySettings}
        timezone={(store as any).timezone}
        verified={!!(store as any)?.verified}
        description={language.pick(store, 'description')}
        logo={store.logo}
        coverImage={store.coverImage}
        phone={store.phone}
        whatsapp={store.whatsapp}
        address={store.address}
        branches={branches.map((b: any) => ({
          id: b.id,
          name: b.name,
          url: b.url,
          isCurrent: b.id === store.id
        }))}
        categories={isSearching ? [] : navCategories}
        activeCategory={navActiveCategory}
        onCategorySelect={setActiveCategory}
        cartCount={cartCount}
        onCartClick={() => navigate(getStorefrontPath(store?.slug || propBusinessSlug, 'cart'))}
        favoritesCount={favoriteProducts.length}
        onFavoritesClick={() => navigate(getStorefrontPath(store?.slug || propBusinessSlug, 'favorites'))}
        onAccountClick={() => setAccountOpen(true)}
        headerExtra={
          // اللغة والعملة قرارٌ واحد في ذهن الزبون — فزرٌّ واحد لهما
          <LocaleSwitcher
            languages={language.options}
            lang={language.lang}
            onLangChange={language.setLang}
            currencies={currencyOptions}
            currency={currencyCode}
            onCurrencyChange={setCurrencyCode}
          />
        }
        accountLabel={isAuthenticated ? user?.name?.split(' ')[0] || 'حسابي' : 'دخول'}
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchOpen={() => setSearchOpen(true)}
        homeSections={homeSections}
        renderProduct={renderProductCard}
        footer={
          <PublicFooter
            businessName={language.pick(store, 'name')}
            businessType="store"
            businessLogo={store.logo}
            businessSlug={store.slug}
            description={language.pick(store, 'description')}
            socialLinks={{
              facebook: store.facebook,
              instagram: store.instagram,
              whatsapp: store.whatsapp,
              tiktok: store.tiktok
            }}
            contactInfo={{
              phone: store.phone,
              email: store.email,
              address: store.address
            }}
            primaryColor={store.primaryColor}
            secondaryColor={store.secondaryColor}
            backgroundColor={store.backgroundColor}
            textColor={store.textColor}
            mutedColor={store.mutedColor}
            accentColor={store.accentColor}
            showPlatformLink={!!store.showPlatformBadge}
          />
        }
      >
        {/* الإعلان والبانرات أعلى الصفحة حيث تُرى — والعروض تبقى بعد الشبكة.
            تُخفى عند البحث أو التصفية: الزبون حينها يريد نتائجه لا إعلاناً */}
        {!isSearching && !onlyDiscounted && activeCategory === 'all' && (
          <div style={{ marginTop: 14 }}>
            <PublicMarketingSections businessId={store.id} businessType="store" only={['announcement', 'banner']} />
          </div>
        )}

        {/* شريط الأدوات — البحث انتقل إلى الشريط العلوي الدائم */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSortSheetOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 13px',
              minHeight: 36,
              borderRadius: 999,
              border: `1px solid ${sf.border}`,
              background: sf.card,
              color: sf.muted,
              fontSize: 12.5,
              fontWeight: 700,
              fontFamily: 'inherit',
              cursor: 'pointer'
            }}
          >
            <IoSwapVerticalOutline size={15} />
            {t(SORT_OPTIONS.find((o) => o.key === sortBy)?.label || 'ترتيب')}
          </button>

          {/* مرشّح العروض — يظهر فقط حين توجد عروض فعلاً */}
        {discountedCount > 0 && (
          <button
            type="button"
            onClick={() => setOnlyDiscounted((v) => !v)}
            aria-pressed={onlyDiscounted}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 13px',
              minHeight: 36,
              borderRadius: 999,
              border: `1px solid ${onlyDiscounted ? 'transparent' : sf.border}`,
              background: onlyDiscounted ? '#FF6B6B' : sf.card,
              color: onlyDiscounted ? '#fff' : sf.muted,
              fontSize: 12.5,
              fontWeight: 700,
              fontFamily: 'inherit',
              cursor: 'pointer'
            }}
          >
            <IoPricetagsOutline size={15} />
            العروض ({discountedCount})
            {onlyDiscounted && <IoClose size={14} />}
          </button>
        )}

        </div>

        {/* «اشترِ لأهلك في سوريا» — حين يفعّل التاجر هدايا المغتربين */}
        {/* بطاقة الأختام — حين يفعّلها التاجر */}
        {readLoyalty(store) && !isSearching && (
          <LoyaltyBanner program={readLoyalty(store)!} currency={currency} />
        )}

        {checkoutExtras.giftAvailable && !isSearching && (
          <GiftBanner
            onStart={() => {
              checkoutExtras.setGift((g) => ({ ...g, enabled: true }));
              if (cart.length > 0) setCartOpen(true);
              else toast(t('أضف ما تريد إهداءه إلى السلة، ثمّ أكمل الطلب كهدية'), { icon: '🎁' });
            }}
          />
        )}

        {/* ===== الأقسام الفرعية =====
            بطاقاتٌ مصوّرة لا شرائح نصّية — أوّلها «الكل» يعيد إلى الأب.
            ونقرةٌ ثانية على المختار تعود إلى الأب أيضاً: وإلا كانت البطاقة
            المفعّلة زرّاً لا يفعل شيئاً. */}
        {subCategories.length > 0 && (
          <SubcategoryRail
            parent={{
              id: navActiveCategory,
              name: navCategories.find((c) => c.id === navActiveCategory)?.name || '',
              count: navCategories.find((c) => c.id === navActiveCategory)?.count || 0
            }}
            items={subCategories}
            activeId={activeCategory}
            onSelect={(id) => setActiveCategory(id === activeCategory && id !== navActiveCategory ? navActiveCategory : id)}
          />
        )}

        {/* ===== تصفية بالوسوم =====
            صفٌّ ثانٍ لا شرائح داخل شريط الأقسام: الوسم والقسم بعدان
            مختلفان، وخلطهما في صفٍّ واحد يجعل الزبون يظنّهما بديلين. */}
        {visibleTags.length > 0 && (
          <div
            className="no-scrollbar"
            style={{ display: 'flex', gap: 7, overflowX: 'auto', marginTop: 10, paddingBottom: 2, alignItems: 'center' }}
          >
            <span style={{ color: sf.muted, fontSize: 11.5, flexShrink: 0, marginInlineEnd: 2 }}>
              {t('تصفية')}
            </span>
            {visibleTags.map((tag) => {
              const active = activeTag?.toLowerCase() === tag.label.toLowerCase();
              return (
                <button
                  key={tag.label}
                  type="button"
                  onClick={() => setActiveTag(active ? null : tag.label)}
                  aria-pressed={active}
                  style={{
                    flex: '0 0 auto',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    minHeight: 30,
                    padding: '0 11px',
                    borderRadius: sd.rChip,
                    border: `${sd.borderW} solid ${active ? 'transparent' : sf.border}`,
                    background: active ? sf.accent : sf.card,
                    color: active ? sf.onAccent : sf.muted,
                    fontSize: 12,
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {tag.label}
                  <span style={{ opacity: 0.7, fontWeight: 500 }}>{tag.n}</span>
                  {active && <IoClose size={13} />}
                </button>
              );
            })}
          </div>
        )}

        {/* الشبكة */}
        <section style={{ marginTop: 16 }}>
          <h2 style={sectionHeading}>
            {!isSearching && navCategories.find((c) => c.id === activeCategory)?.image && (
              <img
                src={getImageUrl(sizedImage(navCategories.find((c) => c.id === activeCategory)?.image || '', 'sm'))}
                alt=""
                aria-hidden="true"
                width={28}
                height={28}
                style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'cover', verticalAlign: 'middle', marginInlineEnd: 8 }}
              />
            )}
            {isSearching
              ? 'نتائج البحث'
              : onlyDiscounted
                ? 'العروض'
                : activeCategory === 'all'
                  ? t('كل المنتجات')
                  : navCategories.find((c) => c.id === activeCategory)?.name || 'المنتجات'}
            <span style={{ color: sf.muted, fontWeight: 600, fontSize: 12.5 }}>
              {isSearching && catalogSearch.items ? catalogSearch.total : visibleProducts.length} {t('منتج')}
            </span>
          </h2>

          {visibleProducts.length === 0 ? (
            <EmptyState
              text={
                isSearching
                  ? 'لا توجد منتجات تطابق بحثك'
                  : onlyDiscounted
                    ? 'لا عروض حالياً'
                    : 'لا توجد منتجات متاحة حالياً'
              }
            />
          ) : (
            <motion.div
              className="shop-grid"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
            >
              {visibleProducts.map(renderProductCard)}
            </motion.div>
          )}
        </section>

        {/* المحتوى التسويقي بعد الشبكة — لا يزاحم المنتجات */}
        {!isSearching && !onlyDiscounted && (
          <div style={{ marginTop: 28 }}>
            <PublicMarketingSections businessId={store.id} businessType="store" limitPerSection={6} only={['offer']} />
            <div style={{ marginTop: 24 }}>
              <PublicAdvertisements
                businessId={store.id}
                businessType="store"
                currentPlan={store.plan}
                limit={6}
                position="bottom"
              />
            </div>
          </div>
        )}
      </ShopLayout>

      {/* ==================== شريط السلة ==================== */}
      <BottomCartBar
        itemCount={cartCount}
        total={cartTotal}
        currency={currency}
        onOpen={() => setCartOpen(true)}
        hidden={cartOpen || sortSheetOpen || searchOpen}
        aboveBadge={!!store?.showPlatformBadge}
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
              zIndex: 90,
              background: sf.bg,
              padding: 16,
              fontFamily: sf.font
            }}
            dir="rtl"
          >
            <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('ابحث عن منتج...')}
                style={{
                  flex: 1,
                  minHeight: 46,
                  padding: '0 14px',
                  borderRadius: 13,
                  border: `1px solid ${sf.border}`,
                  background: sf.card,
                  color: sf.text,
                  fontSize: 14.5,
                  fontFamily: 'inherit'
                }}
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                style={iconButtonStyle}
                aria-label={t('إغلاق البحث')}
              >
                <IoClose size={20} />
              </button>
            </div>

            <div style={{ marginTop: 14, overflowY: 'auto', maxHeight: 'calc(100vh - 90px)', paddingBottom: 24 }}>
              {isSearching && (
                <SearchStatus
                  loading={catalogSearch.loading}
                  total={catalogSearch.items ? catalogSearch.total : visibleProducts.length}
                  t={t}
                />
              )}
              <div className="shop-grid">
                {visibleProducts.map(renderProductCard)}
              </div>
              {isSearching && !catalogSearch.loading && visibleProducts.length === 0 && (
                <EmptyState text={t('لا توجد منتجات تطابق بحثك — جرّب كلمةً أقصر أو رمز المنتج (SKU)')} />
              )}
              {isSearching && catalogSearch.hasMore && (
                <button
                  type="button"
                  onClick={catalogSearch.loadMore}
                  disabled={catalogSearch.loading}
                  style={{
                    display: 'block',
                    margin: '18px auto 0',
                    minHeight: 44,
                    padding: '0 22px',
                    borderRadius: 999,
                    border: `1px solid ${sf.border}`,
                    background: sf.card,
                    color: sf.text,
                    fontWeight: 800,
                    fontSize: 13,
                    fontFamily: 'inherit',
                    cursor: 'pointer'
                  }}
                >
                  {t('عرض المزيد')}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== لوح الترتيب ==================== */}
      <BottomSheet open={sortSheetOpen} onClose={() => setSortSheetOpen(false)} title={t('ترتيب المنتجات')}>
        <div style={{ padding: '4px 0 10px' }}>
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => {
                setSortBy(option.key);
                setSortSheetOpen(false);
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '13px 4px',
                minHeight: 48,
                background: 'none',
                border: 'none',
                borderBottom: `1px solid ${sf.border}`,
                color: sortBy === option.key ? sf.accent : sf.text,
                fontSize: 14,
                fontWeight: sortBy === option.key ? 800 : 500,
                fontFamily: 'inherit',
                cursor: 'pointer'
              }}
            >
              {t(option.label)}
              {sortBy === option.key && <IoCheckmark size={18} />}
            </button>
          ))}
        </div>
      </BottomSheet>

      <StorefrontPopup
        businessId={store?.id}
        businessType="store"
        currency={currency}
        onApplyCoupon={applyPopupCoupon}
      />

      {/* ==================== السلة ==================== */}
      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        currency={currency}
        onQuantityChange={(item, next) => {
          if (next < 1) removeFromCart(item.id, item.size, item.addons, item.variantKey);
          else updateQuantity(item.id, next, item.size, item.addons, item.variantKey);
        }}
        onRemove={(item) => removeFromCart(item.id, item.size, item.addons, item.variantKey)}
        onClear={clearCart}
        availableOrderTypes={availableOrderTypes}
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
        deliveryLocation={deliveryLocation}
        onDeliveryLocationChange={setDeliveryLocation}
        businessLocation={
          store.latitude && store.longitude
            ? { lat: parseFloat(store.latitude), lng: parseFloat(store.longitude) }
            : undefined
        }
        deliveryFee={deliveryFee}
        shippingZones={shippingZones}
        governorate={governorate}
        onGovernorateChange={setGovernorate}
        deliveryFields={
          deliveryAddr.enabled ? (
            <DeliveryAddressFields
              state={deliveryAddr}
              currency={currency}
              businessLocation={
                store.latitude && store.longitude
                  ? { lat: parseFloat(store.latitude), lng: parseFloat(store.longitude) }
                  : undefined
              }
            />
          ) : undefined
        }
        deliveryMissing={deliveryAddr.missing}
        discount={discountAmount}
        couponCode={couponCode}
        onCouponApply={applyCoupon}
        onCouponRemove={() => {
          setCouponCode('');
          setDiscountAmount(0);
        }}
        paymentOptions={(store as any)?.paymentOptions}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        submitting={submitting}
        onSubmit={submitOrder}
        extraSection={checkoutExtras.section}
        summaryExtra={checkoutExtras.summary}
        extraMissing={checkoutExtras.missing}
        customerTitle={checkoutExtras.customerTitle}
        account={isAuthenticated && user && !checkoutExtras.giftOn ? { name: user.name, phone: (user as any).phone } : null}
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
        merchantWhatsapp={store.whatsapp || store.phone}
        shamCash={(store as any)?.paymentOptions?.shamCash || null}
        currency={currency}
        onClose={() => setPlacedOrder(null)}
        onTrack={() => {
          setPlacedOrder(null);
          setShowOrderTracking(true);
        }}
      />

      {/* ==================== خيارات المنتج ==================== */}
      <ProductOptionsSheet
        open={!!optionsProduct}
        name={optionsProduct?.name || ''}
        basePrice={optionsProduct?.price || 0}
        options={optionsProductGroups}
        currency={currency}
        onClose={() => setOptionsProduct(null)}
        onConfirm={confirmOptions}
      />

      {/* ==================== الحساب ==================== */}
      <BottomSheet
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title={isAuthenticated ? user?.name || 'حسابي' : 'حسابك'}
      >
        <div style={{ display: 'grid', gap: 9, padding: '4px 0 14px' }}>
          {isAuthenticated ? (
            <>
              <div style={{ color: sf.muted, fontSize: 12.5, lineHeight: 1.9, marginBottom: 4 }}>
                {(user as any)?.email}
              </div>
              <SheetAction
                icon={<IoPersonCircleOutline size={18} />}
                label={t('بياناتي')}
                onClick={() => {
                  setAccountOpen(false);
                  navigate('/profile');
                }}
              />
              <SheetAction
                icon={<IoReceiptOutline size={18} />}
                label={t('طلباتي')}
                onClick={() => {
                  setAccountOpen(false);
                  fetchMyOrders();
                  setShowOrderTracking(true);
                }}
              />
              <SheetAction
                icon={<IoHeartOutline size={18} />}
                label={t('المفضلة')}
                onClick={() => {
                  setAccountOpen(false);
                  navigate(getStorefrontPath(store?.slug || propBusinessSlug, 'favorites'));
                }}
              />
              <SheetAction
                icon={<IoLogOutOutline size={18} />}
                label={t('تسجيل الخروج')}
                danger
                onClick={() => {
                  setAccountOpen(false);
                  logout();
                }}
              />
            </>
          ) : (
            <>
              {/* الطلب لا يحتاج حساباً — نقولها صراحةً كي لا يهرب الزبون */}
              <div style={{ color: sf.muted, fontSize: 12.5, lineHeight: 1.9 }}>
                يمكنك الطلب كضيف بلا حساب. الحساب يحفظ طلباتك ويتيح تتبّعها.
              </div>
              <Link
                to="/user/login"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  minHeight: 46,
                  borderRadius: 12,
                  background: sf.accent,
                  color: sf.onAccent,
                  fontWeight: 800,
                  fontSize: 13.5,
                  textDecoration: 'none'
                }}
              >
                <IoPersonCircleOutline size={18} />{t('تسجيل الدخول')}</Link>
              <SheetAction
                icon={<IoHeartOutline size={18} />}
                label={t('المفضلة')}
                onClick={() => {
                  setAccountOpen(false);
                  navigate(getStorefrontPath(store?.slug || propBusinessSlug, 'favorites'));
                }}
              />
            </>
          )}
        </div>
      </BottomSheet>

      {/* ==================== تتبّع الطلبات ==================== */}
      <OrderTrackingModal
        businessId={(store as any)?.id}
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
        kind="store"
        onRated={() => fetchMyOrders(true)}
      />

      {/* التثبيت على الشاشة الرئيسية — وعلى iPhone هو شرط الإشعارات لا تحسينها */}
      <InstallAppPrompt
        businessName={storePwa.shortName || storePwa.name || (store as any)?.name}
        businessSlug={(store as any)?.slug || urlSlug}
        enabled={storePwa.enabled}
        message={storePwa.message}
        theme={storePwa.theme}
      />

      {/* الشارة يحسمها الخادم: قد تكون الميزة مشتراة مفردةً على خطة مجانية */}
      <PlatformBadge show={store?.showPlatformBadge} source={(store as any)?.slug} />
    </StorefrontI18nProvider>
    </StorefrontDesignProvider>
  );
};

// ==================== عناصر مساعدة ====================

/** أول صورة صالحة — نفس منطق البطاقة كي لا تختلف صورة السلة عن الشبكة */
const coverOf = (product: StorefrontProduct): string | undefined => {
  const { images, image } = product;
  if (Array.isArray(images) && images.length > 0) return images[0];
  if (typeof images === 'string' && images.trim()) {
    try {
      const parsed = JSON.parse(images);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
    } catch {
      return images;
    }
  }
  return image || (product as { imageUrl?: string | null }).imageUrl || undefined;
};

/** ترتيب «المقترح»: المخفَّض أولاً ثم الرائج ثم الجديد */
const score = (product: StorefrontProduct): number => {
  const badges = resolveBadges(product);
  return (
    (badges.hasDiscount ? 1000 + (badges.discountPercent || 0) : 0) +
    (badges.isTrending ? 500 : 0) +
    (badges.isNew ? 100 : 0)
  );
};

/**
 * سطر حالة البحث — كم نتيجة، أو أن البحث جارٍ.
 *
 * نقاطٌ نابضة لا دائرة دوّارة: الدائرة تقول «انتظر»، والنقاط بجانب رقمٍ
 * موجود تقول «يُحدَّث» — والنتائج المحلّية ظاهرةٌ تحتها فعلاً.
 */
const SearchStatus: React.FC<{ loading: boolean; total: number; t: (s: string) => string }> = ({ loading, total, t }) => (
  <div
    aria-live="polite"
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      margin: '0 2px 12px',
      color: sf.muted,
      fontSize: 12.5,
      fontWeight: 700
    }}
  >
    {loading ? (
      <>
        <span className="sf-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {t('جارٍ البحث في الأسماء والرموز والأوصاف…')}
      </>
    ) : (
      <>
        {total} {t('نتيجة')} · <span style={{ opacity: 0.8 }}>{t('بحثٌ في الاسم والوصف وSKU والمقاسات')}</span>
      </>
    )}
    <style>{`
      .sf-dots { display: inline-flex; gap: 3px; }
      .sf-dots i { width: 5px; height: 5px; border-radius: 99px; background: currentColor; opacity: .35; animation: sf-dot 1s ease-in-out infinite; }
      .sf-dots i:nth-child(2) { animation-delay: .15s; }
      .sf-dots i:nth-child(3) { animation-delay: .3s; }
      @keyframes sf-dot { 50% { opacity: 1; transform: translateY(-2px); } }
      @media (prefers-reduced-motion: reduce) { .sf-dots i { animation: none; opacity: .7; } }
    `}</style>
  </div>
);

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div
    style={{
      padding: '46px 20px',
      textAlign: 'center',
      color: sf.muted,
      fontSize: 13.5,
      lineHeight: 1.9
    }}
  >
    {text}
  </div>
);

/** إجراء داخل لوح سفلي */
const SheetAction: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}> = ({ icon, label, onClick, danger }) => (
  <button
    type="button"
    onClick={onClick}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      width: '100%',
      minHeight: 46,
      padding: '0 14px',
      borderRadius: 12,
      border: `1px solid ${sf.border}`,
      background: sf.card,
      color: danger ? '#FF6B6B' : sf.text,
      fontSize: 13.5,
      fontWeight: 700,
      fontFamily: 'inherit',
      cursor: 'pointer',
      textAlign: 'start'
    }}
  >
    {icon}
    {label}
  </button>
);

const sectionHeading: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: 10,
  color: sf.text,
  fontSize: 15.5,
  fontWeight: 800,
  margin: '0 0 12px'
};

const iconButtonStyle: React.CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  borderRadius: 13,
  border: `1px solid ${sf.border}`,
  background: sf.card,
  color: sf.text,
  display: 'grid',
  placeItems: 'center',
  cursor: 'pointer',
  flexShrink: 0
};

export default StorePublicMenu;

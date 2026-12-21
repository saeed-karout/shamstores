// frontend/src/pages/PublicProduct.tsx

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import {
  IoCart, IoShare, IoHeart, IoHeartOutline, IoCheckmark,
  IoClose, IoArrowForward, IoStar, IoStarHalf, IoStarOutline,
  IoLocation, IoCall, IoLogoWhatsapp, IoTime, IoWallet,
  IoChevronForward, IoChevronBack
} from 'react-icons/io5';
import {
  businessUrl,
  peek,
  peekProduct,
  productUrl,
  readThenRefresh,
  relatedUrl
} from '../services/storefrontData';
import { getStorefrontPath } from '@/utils/storefrontPaths';
import { ProductSkeleton } from '@/components/storefront/StorefrontSkeleton';
import toast from 'react-hot-toast';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';
import ProductGallery from '@/components/storefront/ProductGallery';
import OptionImageSwatches, { inlineOptionGroups, activeSwatch } from '@/components/storefront/OptionImageSwatches';
import { formatPrice } from '@/utils/currency';
import useDisplayCurrency from '@/hooks/useDisplayCurrency';
import ProductReviews from '@/components/storefront/ProductReviews';
import { useCart } from '@/hooks/useCart';
import { applyStorefrontTheme, sf } from '@/utils/storefrontTheme';
import { StorefrontDesignProvider } from '@/utils/storefrontDesignContext';
import { sd, resolveDesign } from '@/utils/storefrontDesign';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import useStorefrontLanguage from '@/hooks/useStorefrontLanguage';
import { makeT } from '@/i18n/storefront';
import { StorefrontI18nProvider } from '@/i18n/storefront';
import LocaleSwitcher from '@/components/storefront/LocaleSwitcher';
import StorefrontSeo from '@/components/storefront/StorefrontSeo';
import VerifiedBadge from '@/components/storefront/VerifiedBadge';
import ItemComments from '@/components/storefront/ItemComments';
import NotifyMeForm from '@/components/storefront/NotifyMeForm';
import PlatformBadge from '@/components/storefront/PlatformBadge';
import { SoldOutTag } from '@/components/storefront/ProductGridCard';
import OldSypHint from '@/components/storefront/OldSypHint';
import { InspectionBadge, DepositBadge } from '@/components/storefront/checkout/CheckoutExtras';
import ProductOptionsSheet, {
  parseProductOptions,
  hasOptions,
  OptionsResult,
  OptionSelection
} from '@/components/storefront/ProductOptionsSheet';
import { track, setTrackScope } from '@/services/track';
import { captureRef, isSouqRef } from '@/utils/referral';
import api from '@/services/api';
import { activatePixels } from '@/services/pixels';
import { localized } from '@/utils/localized';
import BusinessStatusIndicators from '@/components/storefront/BusinessStatusIndicators';
import type { BusinessStatusInput } from '@/utils/businessStatus';
import { idFromParam, productParam, encodedProductParam } from '@/utils/productSlug';

/**
 * ألوان الصفحة = ألوان التاجر.
 *
 * كانت مكتوبة هنا بقيم ثابتة، فيغيّر التاجر هويته من إعداداته فتتبعه
 * واجهة متجره وتبقى صفحة المنتج خضراء — وهي الصفحة التي يشارك رابطها.
 *
 * القيم متغيّرات CSS يضبطها applyStorefrontTheme عند تحميل المتجر، فتتبدّل
 * الصفحة كلها بسطر واحد بدل تمرير لون إلى سبعين موضعاً.
 *
 * الألوان الدلالية (أحمر للخطأ، أزرق للمعلومة) تبقى ثابتة: معناها من
 * العُرف لا من هوية التاجر، وتلوينها بلونه يُفقدها دلالتها.
 */
const C = {
  bg: sf.bg, card: sf.card, surf: sf.surface, accent: sf.accent,
  text: sf.text, muted: sf.muted, border: sf.border,
  red: '#E5484D', blue: '#2F6FE0', purple: '#8A45B8', orange: '#D9480F',
};

interface Product {
  id: string;
  storeId: string;
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  seoTitle?: string | null;
  seoTitleEn?: string | null;
  seoDescription?: string | null;
  seoDescriptionEn?: string | null;
  price: number | string;
  originalPrice?: number | string | null;
  discountedPrice?: number | string;
  imageUrl?: string;
  stock: number;
  sku?: string;
  categoryId?: string;
  category?: string | { name?: string; nameEn?: string; image?: string | null } | null;
  tags?: unknown;
  isAvailable: boolean;
  createdAt: string;
}

interface Store {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  coverImage?: string;
  description?: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
  primaryColor: string;
  secondaryColor: string;
  settings?: {
    enableDelivery: boolean;
    deliveryFee: number;
    freeDeliveryAbove: number;
    estimatedTime: number;
  };
  openingHours?: BusinessStatusInput['openingHours'];
  timezone?: string | null;
  deliverySettings?: BusinessStatusInput['deliverySettings'];
}

interface RelatedProduct {
  id: string;
  name: string;
  nameEn?: string;
  price: number | string;
  discountedPrice?: number | string;
  imageUrl?: string;
}

interface PublicProductProps {
  storeData?: Store;
  productIdParam?: string;
}

const PublicProduct: React.FC<PublicProductProps> = ({ storeData: propStoreData, productIdParam }) => {
  const { slug, productId: paramProductId } = useParams<{ slug: string; productId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [product, setProduct] = useState<Product | null>(null);
  const [store, setStore] = useState<Store | null>(propStoreData || null);
  const [relatedProducts, setRelatedProducts] = useState<RelatedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [addedToCart, setAddedToCart] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** المنتج موجود لكن أوقفه التاجر — حالة مختلفة عن الرابط الخاطئ */
  const [unavailable, setUnavailable] = useState<{ name?: string; nameEn?: string } | null>(null);
  const [loadError, setLoadError] = useState(false);
  // سلّة المتجر نفسه الذي تعرضه واجهته — لا سلّة مشتركة للمنصّة
  const { addToCart } = useCart((store as any)?.id || product?.storeId || null);
  const [showShareMenu, setShowShareMenu] = useState(false);

  /**
   * نموذج الصفحة — **يُحسب هنا لا قبل `return` مباشرةً**.
   *
   * `useIsDesktop` خطّاف، وتحته في الملفّ `if (loading) return …`. فكان
   * التصيير الأوّل (والصفحة تحمّل) يستدعي خطّافاتٍ أقلّ من الثاني، وهو ما
   * يمنعه React: انهارت صفحة المنتج بخطأ #310 عند اكتمال التحميل. مكان
   * الخطّاف فوق كل خروجٍ مبكّر لا بجانب ما يستعمله.
   *
   * و`resolveDesign` ليست خطّافاً، لكنها تُرفع معه ليبقى الاثنان معاً.
   *
   * ولا تُقرأ عبر `useDesign`: المزوّد يُصيَّر **داخل** ما تُرجعه هذه
   * الدالّة، فلا يراه خطّافٌ في جسمها.
   */
  const isDesktop = useIsDesktop();

  /**
   * لغة العرض — تُقرأ من نفس المفتاح الذي تكتبه واجهة المتجر.
   *
   * **ما كان يقع:** الزبون يبدّل اللغة على `/<slug>` ثمّ يفتح منتجاً،
   * فتهبط عليه صفحةٌ عربية بالكامل — العنوان والحالة والوصف وزرّ الشراء.
   * الصفحة لم تكن داخل نظام الترجمة أصلاً.
   *
   * و`makeT` لا `useT`: مزوّد اللغة يُصيَّر داخل ما تُرجعه هذه الدالّة،
   * فلا يراه خطّافٌ في جسمها.
   */
  const language = useStorefrontLanguage(
    slug || (store as any)?.slug || '',
    (store as any)?.languageSettings
  );
  const t = useMemo(() => makeT(language.lang), [language.lang]);
  const storefrontFont =
    language.lang === 'ar'
      ? "'Al-Jazeera-Arabic', 'Cairo', sans-serif"
      : "'Inter', 'Segoe UI', sans-serif";
  const design = resolveDesign((store as any)?.storefrontDesign);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const previous = {
      lang: root.lang,
      dir: root.dir,
      bodyDirection: body.style.direction,
      font: root.style.getPropertyValue('--font-primary')
    };
    root.lang = language.lang;
    root.dir = language.dir;
    body.style.direction = language.dir;
    root.style.setProperty('--font-primary', storefrontFont);
    return () => {
      root.lang = previous.lang;
      root.dir = previous.dir;
      body.style.direction = previous.bodyDirection;
      if (previous.font) root.style.setProperty('--font-primary', previous.font);
      else root.style.removeProperty('--font-primary');
    };
  }, [language.lang, language.dir, storefrontFont]);

  /**
   * خيارات المنتج — محسوبةٌ مرّة لكل منتج لا في كل تصيير.
   *
   * كانت تُحلَّل داخل JSX فتصل إلى اللوح مصفوفةً جديدة كل مرّة، واللوح
   * يعيد تهيئة اختياره حين تتغيّر: اختيار «أحمر» يقلب صورة الصفحة، فتُصيَّر
   * من جديد، فيعود المقاس المختار إلى أوّل قيمة.
   */
  const productOptions = useMemo(() => parseProductOptions((product as any)?.options), [(product as any)?.options]);
  /** العيّنة التي ضغطها الزبون فوق الصورة لكل مجموعة — تُحمَل إلى اللوح */
  const [swatchPicks, setSwatchPicks] = useState<Record<string, string>>({});
  const [optionSelection, setOptionSelection] = useState<OptionSelection>({});
  const onOptionSelectionChange = useCallback((selection: OptionSelection) => {
    setOptionSelection(selection);
  }, []);

  useEffect(() => {
    setOptionSelection({});
    setSwatchPicks({});
  }, [product?.id]);

  /**
   * عملة العرض — اختيار الزائر في واجهة المتجر نفسها.
   *
   * كانت الصفحة تعرض عملة المتجر المخزّنة حكماً، فمن بدّل إلى الدولار في
   * الواجهة يفتح منتجاً فيجده بالليرة. والاختيار محفوظٌ بمعرّف المتجر، فينتقل
   * معه بين الصفحتين.
   */
  const {
    currency: displayCurrency,
    code: currencyCode,
    setCode: setCurrencyCode,
    options: currencyOptions
  } = useDisplayCurrency((store as any)?.currencySettings, (store as any)?.id, (store as any)?.currency);

  /**
   * هل زرّ الإضافة الأصليّ ظاهر؟
   *
   * الشريط العائم يظهر حين يغادر الزرّ الشاشة فقط. كان زرّاً بعرض الشاشة
   * ملتصقاً بأسفلها طوال الوقت — فوق الزرّ الأصليّ نفسه وهو ظاهر، يغطّي
   * آخر سطرٍ في كل تمرير، ويكرّر ما تراه العين مرّتين.
   */
  const actionRowRef = useRef<HTMLDivElement | null>(null);
  const [actionInView, setActionInView] = useState(true);
  useEffect(() => {
    const node = actionRowRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setActionInView(entry.isIntersecting), {
      rootMargin: '0px 0px -40px 0px'
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, product]);

  /**
   * مشاهدةُ المنتج — أثرٌ واحد لا نداءٌ في كل مسار تحميل.
   *
   * الصفحة تُحمّل المنتج من ثلاثة مسارات (بيانات مُمرَّرة، ومتجرٌ يُجلب
   * بالمُعرِّف، ومنتجٌ بلا متجر). ونداءُ التتبّع في كلٍّ منها يعني رابعاً
   * يُضاف بلا نداء فتُفقد المشاهدات صامتةً. والشرطُ هنا يغطّيها كلّها:
   * حين يتوفّر المتجر والمنتج، يُسجَّل — و`track` نفسه يمنع التكرار.
   */
  useEffect(() => {
    const storeId = (store as any)?.id;
    const productId = (product as any)?.id;
    if (!storeId || !productId) return;
    setTrackScope('store', storeId);
    // بكسلات التاجر قبل الحدث — كثيرون يهبطون على المنتج من إعلانٍ مباشرةً،
    // وحدث «ViewContent» الذي يسبق التفعيل لا يصل
    const stop = activatePixels((store as any)?.tracking);
    track('view_product', productId, {
      value: Number((product as any)?.price) || 0,
      contentName: product ? language.pick(product, 'name') : undefined
    });
    return stop;
  }, [store, product, language.pick]);

  // وسم السوق أو رمز المسوّق قد يهبط على صفحة المنتج مباشرةً (روابط السوق
  // كلّها إلى صفحات المنتجات) — يُلتقط هنا كما في واجهة المتجر، وإلا ضاع
  // عند أوّل تنقّل ولم يُنسب الطلب إلى من جلبه
  useEffect(() => {
    const id = (store as any)?.id;
    if (!id) return;
    const code = captureRef(id);
    if (code && !isSouqRef(code)) api.post('/affiliate/track', { code }).catch(() => undefined);
  }, [(store as any)?.id]);

  // المسار «الاسم-المعرّف» أو المعرّف وحده (الروابط القديمة) — انظر productSlug.js
  const actualProductId = idFromParam(productIdParam || paramProductId);
  const actualSlug = slug || propStoreData?.slug || '';
  const [reloadKey, setReloadKey] = useState(0);

  // نطاق التاجر: المتجر يصل جاهزاً من الموجّه، ويتجدّد معه
  useLayoutEffect(() => {
    if (propStoreData) setStore(propStoreData);
  }, [propStoreData]);

  /**
   * المتجر والمنتج و«قد تعجبك» — **معاً لا واحداً بعد الآخر**.
   *
   * كانت ثلاثة نداءاتٍ متتابعة، أي ثلاث ثوانٍ من هيكل الانتظار لمنتجٍ كانت
   * بياناته كلّها في قائمة المتجر التي ضغط منها الزبون. فالآن تُرسم الصفحة
   * من القائمة فوراً، ثم يحلّ ردّها الكامل محلّها إن اختلف.
   */
  useLayoutEffect(() => {
    setUnavailable(null);
    setLoadError(false);
    setCurrentImageIndex(0);
    setQuantity(1);

    if (!actualProductId || !actualSlug) {
      setProduct(null);
      setLoading(false);
      setLoadError(!!actualProductId);
      return;
    }

    const seed = peekProduct(actualSlug, actualProductId);
    setProduct(seed || null);
    setRelatedProducts(peek(relatedUrl(actualSlug, actualProductId)) || []);

    let storeReady = !!propStoreData;
    let productReady = !!seed;
    let failed = false;
    const settle = () => setLoading(!failed && !(storeReady && productReady));

    const fail = (error: any) => {
      failed = true;
      console.error('Error fetching product:', error);
      if (error?.response?.status !== 404) setLoadError(true);
      settle();
    };

    const stops: Array<() => void> = [];

    if (!propStoreData) {
      const readStore = (url: string) =>
        readThenRefresh(url, {
          onData: (data) => {
            if (data?.type && data.type !== 'store') {
              // مطعمٌ يحمل الاسم نفسه — مسار المتاجر وحده يحسم
              stops.push(readStore(`/store/public/${encodeURIComponent(actualSlug)}`));
              return;
            }
            setStore(data);
            storeReady = true;
            settle();
          },
          onError: (error, hadCached) => {
            if (!hadCached) fail(error);
          }
        });
      stops.push(readStore(businessUrl(actualSlug)));
    }

    stops.push(
      readThenRefresh(productUrl(actualSlug, actualProductId), {
        onData: (data) => {
          // الخيارات بمرجعها إن لم تتغيّر: مرجعٌ جديد يعيد تهيئة اللوح فيضيع
          // مقاسٌ اختاره الزبون بين العرض الفوريّ ووصول الردّ
          setProduct((previous) =>
            previous?.id === data?.id &&
            JSON.stringify((previous as any)?.options) === JSON.stringify(data?.options)
              ? { ...data, options: (previous as any)?.options }
              : data
          );
          productReady = true;
          settle();
        },
        onError: (error) => {
          const status = error?.response?.status;
          // 410 = موجود لكن موقوف. رسالة «غير موجود» هنا تقول لزبون فتح
          // رابطاً صحيحاً إن الرابط خطأ، فيغادر بدل أن يسأل أو ينتظر.
          if (status === 410) {
            setUnavailable({ name: error.response?.data?.productName });
            productReady = true;
            settle();
            return;
          }
          // انقطاعٌ عابر والمنتج معروض: يبقى. أمّا المحذوف فلا
          if (productReady && status !== 404) return;
          setProduct(null);
          toast.error(t('حدث خطأ في تحميل بيانات المنتج'));
          fail(error);
        }
      }),
      readThenRefresh(relatedUrl(actualSlug, actualProductId), {
        freshFor: 60_000,
        onData: (data) => setRelatedProducts(Array.isArray(data) ? data : [])
      })
    );

    settle();
    return () => stops.forEach((stop) => stop());
    // `propStoreData` يتجدّد في الخلفية — لا يُعاد فتح المنتج لأجله
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actualSlug, actualProductId, reloadKey]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [actualProductId]);

  /**
   * «العودة إلى المتجر» خطوةٌ إلى الوراء لمن جاء منه: يعود إلى منتجه في
   * القائمة لا إلى أوّلها. ومن هبط من رابطٍ خارجيّ يُفتح له المتجر.
   */
  const backToStore = (event: React.MouseEvent) => {
    if (!(location.state as { fromStore?: boolean } | null)?.fromStore) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    navigate(-1);
  };

  // دالة مساعدة لتحويل السعر إلى رقم
  const parsePrice = (price: number | string | undefined): number => {
    if (price === undefined || price === null) return 0;
    const parsed = typeof price === 'string' ? parseFloat(price) : price;
    return isNaN(parsed) ? 0 : parsed;
  };

  useEffect(() => {
    if (!import.meta.env.DEV || !product) return;
    const price = parsePrice(product.price);
    const originalPrice = parsePrice(product.originalPrice);
    if (originalPrice > 0 && originalPrice < price) {
      console.warn('Product originalPrice is below its current price; no discount will be shown.', {
        productId: product.id,
        price,
        originalPrice
      });
    }
  }, [product]);

  /**
   * الإضافة إلى السلة.
   *
   * ⚠️ كانت هذه الصفحة تكتب في مفتاح `cart_<slug>` الخاص بها، بينما واجهة
   * المتجر تقرأ من `cart` عبر useCart — سلّتان لا تتحدّثان. الزبون يضيف من
   * صفحة المنتج ثم يعود إلى المتجر فيجد سلّته فارغة.
   *
   * والمنتج بخيارات لا يُضاف بنقرة: يُفتح لوح الاختيار أولاً.
   */
  const handleAddToCart = () => {
    if (!product) return;

    const productStock = typeof product.stock === 'number' ? product.stock : parseInt(String(product.stock)) || 0;
    if ((product as any).comingSoon === true || (product as any).soldOut === true || productStock <= 0) {
      toast.error(t('المنتج غير متوفر في المخزون'));
      return;
    }

    if (hasOptions((product as any).options)) {
      setOptionsOpen(true);
      return;
    }

    track('add_to_cart', product.id);
    addToCart({
      id: product.id,
      name: language.pick(product, 'name'),
      price: parsePrice(product.price),
      originalPrice: parsePrice(product.price),
      quantity,
      image: images[0] || product.imageUrl,
      notes: ''
    } as any);

    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
  };

  /**
   * «للسلّة» من السوق: الرابط يحمل `add=1`، فيُضاف المنتج حين يكتمل تحميله
   * — مرّةً واحدة، ثم يُزال المعامل كي لا يعيد التحديثُ الإضافة. المنتج
   * بخيارات يفتح لوحها (`handleAddToCart` نفسه)، والنافد يقول ذلك.
   */
  const souqAddDone = useRef(false);
  useEffect(() => {
    if (souqAddDone.current || !product || !(store as any)?.id) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('add') !== '1') return;
    souqAddDone.current = true;
    params.delete('add');
    const query = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
    // تأكيد الإضافة يظهره `handleAddToCart` نفسه — لا رسالة ثانية هنا
    handleAddToCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, store]);

  /** يُضيف بعد اختيار الخيارات، ويحوّل الاختيار إلى size/addons */
  const confirmOptions = (result: OptionsResult) => {
    if (!product) return;

    const addons: string[] = [];
    let size: string | undefined;
    parseProductOptions((product as any).options).forEach((group) => {
      const picked = result.selection[group.name];
      const labels = Array.isArray(picked) ? picked : picked ? [picked] : [];
      labels.forEach((label) => {
        if (group.type === 'single' && !size) size = label;
        else addons.push(`${group.name}: ${label}`);
      });
    });

    track('add_to_cart', product.id);
    addToCart({
      id: product.id,
      name: language.pick(product, 'name'),
      price: result.unitPrice,
      originalPrice: parsePrice(product.price),
      quantity: result.quantity,
      image: images[0] || product.imageUrl,
      notes: '',
      size,
      addons,
      selectedOptions: result.selectedOptions
    } as any);

    setOptionsOpen(false);
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
  };

  // ألوان التاجر تصير متغيّرات CSS، والتنظيف يعيدها عند مغادرة الصفحة.
  //
  // يعمل قبل وصول بيانات المتجر أيضاً (store = null): بلا ذلك تبقى
  // المتغيّرات غير معرَّفة أثناء التحميل، فتظهر الصفحة بلا خلفية ولا نص.
  useEffect(() => applyStorefrontTheme((store as any) || null, 'store'), [store]);

  const handleShare = () => {
    const url = window.location.href;

    if (navigator.share) {
      navigator.share({
        title: product ? language.pick(product, 'name') : undefined,
        text: language.lang === 'en'
          ? `Shop ${product ? language.pick(product, 'name') : ''} from ${store ? language.pick(store, 'name') : ''}`
          : `تسوق منتج ${product ? language.pick(product, 'name') : ''} من ${store ? language.pick(store, 'name') : ''}`,
        url: url
      }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url);
      toast.success(t('تم نسخ الرابط'));
      setShowShareMenu(false);
    }
  };

  const handleWhatsAppShare = () => {
    const message = language.lang === 'en'
      ? `I would like to share ${product ? language.pick(product, 'name') : ''} from ${store ? language.pick(store, 'name') : ''}\n${window.location.href}`
      : `مرحباً، أود مشاركتك منتج ${product ? language.pick(product, 'name') : ''} من ${store ? language.pick(store, 'name') : ''}\n${window.location.href}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
    setShowShareMenu(false);
  };

  const incrementQuantity = () => {
    const productStock = product ? (typeof product.stock === 'number' ? product.stock : parseInt(String(product.stock)) || 0) : 0;
    if (product && quantity < productStock) {
      setQuantity(quantity + 1);
    } else {
      toast.error(t('الكمية المتاحة محدودة'));
    }
  };

  const decrementQuantity = () => {
    if (quantity > 1) {
      setQuantity(quantity - 1);
    }
  };

  const getFinalPrice = (priceDelta = 0): number => {
    if (!product) return 0;
    const discounted = parsePrice(product.discountedPrice);
    const original = parsePrice(product.price);
    return (discounted > 0 ? discounted : original) + priceDelta;
  };

  /**
   * السعر قبل الحسم. الخادم يرسل `originalPrice` (أعلى من `price` = عرض)،
   * والصفحة كانت تنتظر `discountedPrice` الذي لا يُرسَل أبداً — فالمنتج
   * المخفَّض في البطاقة يظهر هنا بسعره فقط، بلا شطبٍ ولا نسبة.
   */
  const getOriginalPrice = (priceDelta = 0): number => {
    if (!product) return 0;
    const price = parsePrice(product.price);
    if (parsePrice(product.discountedPrice) > 0) return price + priceDelta;
    const original = parsePrice((product as any).originalPrice);
    return (original > price ? original : price) + priceDelta;
  };

  const getDiscountPercent = (priceDelta = 0): number => {
    if (!product) return 0;
    const final = getFinalPrice(priceDelta);
    const original = getOriginalPrice(priceDelta);
    if (final > 0 && final < original) {
      return Math.round(((original - final) / original) * 100);
    }
    return 0;
  };

  if (loading) return <ProductSkeleton />;

  if (unavailable) {
    const unavailableName = localized(language.lang, unavailable.name, unavailable.nameEn);
    return (
      <div lang={language.lang} dir={language.dir} style={{ minHeight: '100vh', background: C.bg, display: 'grid', placeItems: 'center', padding: 24, fontFamily: storefrontFont }}>
        <div style={{ textAlign: 'center', maxWidth: 380 }}>
          <div style={{ fontSize: 46, marginBottom: 12 }}>🛒</div>
          <h1 style={{ fontSize: 21, fontWeight: 800, color: C.text, marginBottom: 8 }}>
            {unavailableName ? `«${unavailableName}» ${t('غير متاح حالياً')}` : t('هذا المنتج غير متاح حالياً')}
          </h1>
          <p style={{ color: C.muted, marginBottom: 18, lineHeight: 1.9, fontSize: 13.5 }}>
            {t('أوقفه المتجر مؤقتاً. رابطك صحيح — تصفّح بقية المنتجات أو تواصل مع المتجر للسؤال عن عودته.')}
          </p>
          <Link to={getStorefrontPath(store?.slug || actualSlug)} style={{ color: C.accent, textDecoration: 'none', fontWeight: 700 }}>
            {t('تصفّح المتجر')}
          </Link>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div lang={language.lang} dir={language.dir} style={{ minHeight: '100vh', background: C.bg, display: 'grid', placeItems: 'center', padding: 24, fontFamily: storefrontFont }}>
        <div style={{ textAlign: 'center', maxWidth: 380 }}>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, marginBottom: 8 }}>{t('تعذّر تحميل المنتج')}</h1>
          <p style={{ color: C.muted, marginBottom: 18 }}>{t('تحقّق من اتصالك ثم حاول مرة أخرى.')}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            style={{ border: 0, borderRadius: 10, padding: '10px 18px', background: C.accent, color: '#fff', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer' }}
          >
            {t('إعادة المحاولة')}
          </button>
        </div>
      </div>
    );
  }

  if (!product || !store) {
    return (
      <div lang={language.lang} dir={language.dir} style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: storefrontFont }}>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: C.text, marginBottom: 8 }}>{t('المنتج غير موجود')}</h1>
          <p style={{ color: C.muted, marginBottom: 16 }}>{t('عذراً، المنتج الذي تبحث عنه غير موجود')}</p>
          <Link to={getStorefrontPath(store?.slug || actualSlug)} style={{ color: C.accent, textDecoration: 'none' }}>
            {t('العودة إلى المتجر')}
          </Link>
        </div>
      </div>
    );
  }

  const productName = language.pick(product, 'name');
  const storeName = language.pick(store, 'name');
  const categoryName = typeof product.category === 'string'
    ? product.category
    : language.pick(product.category, 'name');
  const descriptionText = language.pick(product, 'description');

  // عملة العرض: اختيار الزائر إن بدّل، وإلا افتراضيّ التاجر — مع سعر الصرف
  const currency = displayCurrency;

  const productStock = typeof product.stock === 'number' ? product.stock : parseInt(String(product.stock)) || 0;
  // الخادم يحسمها في `soldOut`؛ والرقم احتياطٌ لحمولةٍ من منفذٍ قديم
  const comingSoon = (product as any).comingSoon === true;
  const soldOut: boolean = comingSoon
    ? false
    : typeof (product as any).soldOut === 'boolean'
      ? (product as any).soldOut
      : productStock <= 0;
  // لا يُطلب الآن — نافدٌ أو لم يُطرح بعد. والفرق في الشارة والعنوان وحدهما
  const notBuyable = soldOut || comingSoon;
  const limitedStock = productStock > 0 && productStock <= (Number((product as any).minStockLevel) || 5);
  const productTags = (() => {
    const raw = product.tags;
    let values: unknown[] = [];
    if (Array.isArray(raw)) values = raw;
    else if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        values = Array.isArray(parsed) ? parsed : [];
      } catch {
        values = [];
      }
    }
    return values.map((tag) => {
      if (typeof tag === 'string') return tag.trim();
      if (!tag || typeof tag !== 'object') return '';
      const record = tag as Record<string, unknown>;
      const ar = record.ar ?? record.nameAr ?? record.name ?? record.label;
      const en = record.en ?? record.nameEn ?? record.labelEn;
      return localized(language.lang, typeof ar === 'string' ? ar : '', typeof en === 'string' ? en : '');
    }).filter(Boolean);
  })();
  /**
   * كل صور المنتج لا الغلاف وحده.
   *
   * كانت الصفحة تقرأ `imageUrl` فقط، فيرى الزبون صورة واحدة لمنتج يشتريه
   * بلا أن يلمسه — وحقل `images` المملوء يبقى بلا استعمال.
   *
   * والحقل يصل مصفوفةً أو نصاً JSON حسب مسار الحفظ، فيُقرأ الشكلان.
   */
  const images = ((): string[] => {
    const raw = (product as any).images;
    let list: string[] = [];

    if (Array.isArray(raw)) {
      list = raw.filter(Boolean).map(String);
    } else if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        list = Array.isArray(parsed) ? parsed.filter(Boolean).map(String) : [raw];
      } catch {
        list = [raw];
      }
    }

    if (product.imageUrl && !list.includes(product.imageUrl)) {
      // الغلاف أولاً حتى لو لم يكن ضمن المصفوفة
      list = [product.imageUrl, ...list];
    }
    // صورة قيمةٍ (لون) ليست في المعرض تُلحق به — وإلا ضغط الزبون «أزرق»
    // ولم يتغيّر شيء أمامه
    productOptions.forEach((group) =>
      group.values.forEach((value) => {
        if (value.image && !list.includes(value.image)) list.push(value.image);
      })
    );
    return list.filter(Boolean);
  })();
  const priceSelection: OptionSelection = { ...optionSelection };
  inlineOptionGroups(productOptions).forEach((group) => {
    const selected = activeSwatch(group, images[currentImageIndex], swatchPicks);
    if (selected) priceSelection[group.name] = selected;
  });
  const selectedPriceOptions = productOptions.flatMap((group) => {
    const picked = priceSelection[group.name];
    const labels = Array.isArray(picked) ? picked : picked ? [picked] : [];
    return labels.flatMap((label) => {
      const value = group.values.find((candidate) => candidate.label === label);
      return value ? [{ group, value }] : [];
    });
  });
  const selectedPriceDelta = selectedPriceOptions.reduce((sum, option) => sum + option.value.priceDelta, 0);
  const finalPrice = getFinalPrice(selectedPriceDelta);
  const originalPrice = getOriginalPrice(selectedPriceDelta);
  const discountPercent = getDiscountPercent(selectedPriceDelta);
  const discountLabel = language.lang === 'en'
    ? `${discountPercent}% off`
    : `${t('خصم')} ${discountPercent}%`;
  const savings = discountPercent > 0 ? originalPrice - finalPrice : 0;

  const split = design.product === 'split';
  const immersive = design.product === 'immersive';

  return (
    // نموذج العرض الذي اختاره التاجر — يحدّد هيكل هذه الصفحة نفسها
    <StorefrontDesignProvider value={(store as any)?.storefrontDesign}>
    <StorefrontI18nProvider lang={language.lang}>
    <div lang={language.lang} dir={language.dir} style={{ minHeight: '100vh', background: C.bg, fontFamily: storefrontFont }}>
      {/* عنوان التبويب ووصف المشاركة لهذا المنتج — وأيقونة التبويب شعار
          المتجر. كانت الصفحة بلا وسمٍ واحد: رابط منتجٍ يُشارك في واتساب
          يظهر بعنوان المنصّة العامّ وصورتها */}
      <StorefrontSeo
        business={store as any}
        type="store"
        // مرمَّزاً كما تكتبه الحافّة في `canonical`
        path={`/product/${encodedProductParam(product.id, product.name)}`}
        lang={language.lang}
        dir={language.dir}
        product={{
          id: product.id,
          name: product.name,
          nameEn: product.nameEn,
          seoTitle: product.seoTitle,
          seoTitleEn: product.seoTitleEn,
          description: product.description,
          descriptionEn: product.descriptionEn,
          seoDescription: product.seoDescription,
          seoDescriptionEn: product.seoDescriptionEn,
          image: images[0] || null,
          price: finalPrice,
          sku: product.sku,
          inStock: !notBuyable,
          ratingAvg: (product as any).ratingAvg ?? null,
          ratingCount: (product as any).ratingCount ?? null
        }}
      />

      {/* خيارات المنتج — الصورة تتبع اللون المختار */}
      <ProductOptionsSheet
        open={optionsOpen}
        name={productName}
        locale={language.lang}
        basePrice={parsePrice(product.price)}
        originalPrice={getOriginalPrice()}
        options={productOptions}
        initialSelection={{
          ...optionSelection,
          ...Object.fromEntries(
            inlineOptionGroups(productOptions)
              .map((group) => [group.name, activeSwatch(group, images[currentImageIndex], swatchPicks)])
              .filter(([, label]) => !!label)
          )
        }}
        currency={currency}
        onClose={() => setOptionsOpen(false)}
        onConfirm={confirmOptions}
        onSelectionChange={onOptionSelectionChange}
        onPreviewImage={(image) => {
          const index = images.findIndex((candidate) => candidate === image);
          if (index >= 0) setCurrentImageIndex(index);
        }}
      />

      {/* Header */}
      {/* آخر لون ثابت بقي — كان يُبقي الرأس أخضر فوق صفحة بلون التاجر */}
      <div style={{ background: C.bg, borderBottom: `1px solid ${C.border}`, position: 'sticky', top: 0, zIndex: 20 }}>
        <div style={{ maxWidth: 1152, margin: '0 auto', padding: '12px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Link to={getStorefrontPath(store.slug)}
                onClick={backToStore} style={{ color: C.muted, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4, fontSize: 15, flexShrink: 0 }}>
            {language.dir === 'rtl' ? <IoChevronForward size={18} /> : <IoChevronBack size={18} />}
              <span className="shop-only-wide">{t('العودة إلى المتجر')}</span>
            </Link>

            {/* الشارة خارج الرابط لا داخله: زرٌّ داخل <a> يفتح المتجر بدل الشرح */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Link
                to={getStorefrontPath(store.slug)}
                onClick={backToStore}
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: C.text,
                  textDecoration: 'none',
                  minWidth: 0,
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {storeName}
              </Link>
              {(store as any)?.verified && <VerifiedBadge size={18} businessName={storeName} translate={t} />}
            </div>

            {/* زرّ اللغة هنا لا في واجهة المتجر وحدها.
                الزبون قد يهبط على صفحة منتجٍ مباشرةً — من جوجل أو من رابطٍ
                في منشور — فلا يمرّ بالمتجر أصلاً. وبلا الزرّ هنا كان
                عالقاً بلغةٍ لم يخترها، والاختيار يُحفظ لكل متجر فينتقل
                معه إلى بقيّة الصفحات. */}
            <div style={{ flexShrink: 0 }}>
              <LocaleSwitcher
                languages={language.options}
                lang={language.lang}
                onLangChange={language.setLang}
                currencies={currencyOptions}
                currency={currencyCode}
                onCurrencyChange={setCurrencyCode}
              />
            </div>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1152, margin: '0 auto', padding: '32px 16px' }}>
        {/* تخطيط الصفحة حسب النموذج:
            • «كلاسيكية» — عمودان يتوزّعان تلقائياً وينهاران إلى واحد.
            • «منقسمة»  — عمودان بنسبةٍ ثابتة على الشاشة الكبيرة، والمعرض
                          ملتصقٌ بالأعلى فيبقى ظاهراً وأنت تقرأ التفاصيل.
            • «غامرة»   — عمودٌ واحد وصورةٌ بلا إطار تبدأ الصفحة.
            وكلّها عمودٌ واحد على الجوال: عمودان على ٣٧٥ بكسل يعنيان
            صورةً بعرض ١٦٠ بكسل ونصّاً لا يُقرأ. */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: immersive
              ? '1fr'
              : split && isDesktop
                ? 'minmax(0, 1.05fr) minmax(0, 0.95fr)'
                : 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: immersive ? 22 : 32,
            alignItems: 'start'
          }}
        >
          {/* قسم الصور */}
          <div
            style={{
              background: immersive ? 'transparent' : C.card,
              borderRadius: immersive ? 0 : sd.rCard,
              border: immersive ? 'none' : `${sd.borderW} solid ${C.border}`,
              padding: immersive ? 0 : 16,
              // الالتصاق للنموذج المنقسم وحده، وعلى الشاشة الكبيرة وحدها:
              // معرضٌ ملتصق على الجوال يأكل الشاشة ويمنع الوصول إلى الزرّ
              position: split && isDesktop ? 'sticky' : 'static',
              top: split && isDesktop ? 16 : undefined,
              // «غامرة» تكسر حشوة الصفحة لتصل الصورة إلى حافّتها
              marginInline: immersive ? -16 : 0
            }}
          >
            {/* المعرض: سحبٌ وأسهمٌ ولوحة مفاتيح ومصغّرات وتكبير — والفهرس هنا
                لا فيه، لأن اختيار اللون يقلب الصورة من خارجه */}
            {images.length > 0 && images[0] ? (
              <ProductGallery
                images={images}
                index={currentImageIndex}
                onIndexChange={setCurrentImageIndex}
                alt={productName}
                dir={language.dir}
                height={immersive ? 'min(72vh, 520px)' : 384}
                radius={immersive ? 0 : sd.rImage}
                imageFilter={soldOut ? 'saturate(50%)' : undefined}
                accent={C.accent}
              >
                {discountPercent > 0 && (
                  <div style={{ position: 'absolute', top: 16, insetInlineStart: 16, background: C.red, color: '#fff', padding: '4px 12px', borderRadius: 20, fontSize: 13, fontWeight: 700, zIndex: 1 }}>
                    {discountLabel}
                  </div>
                )}
                {soldOut && <SoldOutTag placement="center" size="lg" label={t('نفد من المخزون')} />}
                {comingSoon && <SoldOutTag placement="center" size="lg" variant="soon" label={t('قريباً')} />}
              </ProductGallery>
            ) : (
              <div style={{ width: '100%', height: immersive ? 'min(72vh, 520px)' : 384, background: C.surf, borderRadius: immersive ? 0 : sd.rImage, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ color: C.muted }}>{t('لا توجد صورة')}</span>
              </div>
            )}
          </div>

          {/* معلومات المنتج */}
          <div style={{ background: C.card, borderRadius: 16, border: `1px solid ${C.border}`, padding: 24 }}>
            {/* SKU */}
            {product.sku && (
              <p style={{ fontSize: 11, color: C.muted, marginBottom: 8, marginTop: 0 }}>SKU: {product.sku}</p>
            )}

            {/* الاسم — واحدٌ حسب اللغة؛ إن غاب المختار يظهر البديل وحده. */}
            <h1 style={{ fontSize: 28, fontWeight: 700, color: C.text, marginBottom: 16, marginTop: 0 }}>
              {productName}
            </h1>
            <div style={{ marginBottom: 14 }}>
              <BusinessStatusIndicators
                openingHours={store?.openingHours}
                deliverySettings={store?.deliverySettings || store?.settings}
                timezone={store?.timezone}
              />
            </div>
            {categoryName && (
              <p style={{ color: C.muted, fontSize: 13, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 7 }}>
                {typeof product.category !== 'string' && product.category?.image && (
                  <img
                    src={getImageUrl(sizedImage(product.category.image, 'sm'))}
                    alt=""
                    aria-hidden="true"
                    width={28}
                    height={28}
                    style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'cover' }}
                  />
                )}
                {t('الفئة:')} {typeof product.category === 'string' ? categoryName : language.pick(product.category, 'name')}
              </p>
            )}

            {/* السعر */}
            <div style={{ marginBottom: 16 }}>
              {discountPercent > 0 ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 28, fontWeight: 700, color: C.accent }}>
                      {formatPrice(finalPrice, currency)}
                    </span>
                    <span style={{ fontSize: 17, color: C.muted, textDecoration: 'line-through' }}>
                      {formatPrice(originalPrice, currency)}
                    </span>
                    <span style={{ background: 'rgba(200,226,53,0.15)', color: C.accent, padding: '4px 8px', borderRadius: 20, fontSize: 13, border: `1px solid ${C.border}` }}>
                      {t('وفّر')} {discountPercent}%
                    </span>
                  </div>
                  {savings > 0 && (
                    <p style={{ color: C.accent, fontSize: 13, fontWeight: 700, margin: '6px 0 0' }}>
                      {t('وفّرت')} {formatPrice(savings, currency)}
                    </p>
                  )}
                </>
              ) : (
                <span style={{ fontSize: 28, fontWeight: 700, color: C.accent }}>
                  {formatPrice(finalPrice, currency)}
                </span>
              )}
              {selectedPriceOptions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8, color: C.muted, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>{t('السعر الأساسي')}</span>
                    <span>{formatPrice(getFinalPrice(), currency)}</span>
                  </div>
                  {selectedPriceOptions.map(({ group, value }) => (
                    <div key={`${group.name}:${value.label}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>{localized(language.lang, group.name, group.nameEn)}: {localized(language.lang, value.label, value.labelEn)}</span>
                      <span>{value.priceDelta > 0 ? '+' : ''}{formatPrice(value.priceDelta, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
              <OldSypHint amount={finalPrice} currency={currency} style={{ fontSize: 13, marginTop: 4 }} />
              {/* سعر الجملة: نسبةٌ على السعر المعروض، فيبقى بالعملة نفسها
                  أيّاً كانت — والخادم يطبّقها بالحساب نفسه عند الطلب */}
              {(() => {
                const raw = product as any;
                const base = Number(raw?.priceUsd) > 0 ? Number(raw.priceUsd) : Number(raw?.price);
                const wholesale = Number(raw?.wholesalePrice);
                const minQty = Number(raw?.wholesaleMinQty);
                if (!(base > 0) || !(wholesale > 0) || wholesale >= base || !(minQty >= 2)) return null;
                const unit = (getFinalPrice() * wholesale) / base;
                return (
                  <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, border: `1px dashed ${C.accent}`, color: C.text, fontSize: 13.5, lineHeight: 1.7 }}>
                    {language.lang === 'en'
                      ? `Wholesale: ${formatPrice(unit, currency)} each when you order ${minQty} or more`
                      : `سعر الجملة: ${formatPrice(unit, currency)} للقطعة عند طلب ${minQty} قطع أو أكثر`}
                  </div>
                );
              })()}
              {/* «معاينة قبل الدفع» والعربون — من إعداد التاجر وحقلَي المنتج */}
              {((store as any)?.checkoutOptions?.inspection ||
                ((store as any)?.checkoutOptions?.deposits && (product as any)?.depositType)) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  {(store as any)?.checkoutOptions?.inspection && <InspectionBadge translate={t} />}
                  {(store as any)?.checkoutOptions?.deposits && (
                    <DepositBadge product={product as any} currency={currency} translate={t} />
                  )}
                </div>
              )}
            </div>

            {/* الألوان المصوّرة فوق القرار لا بعده — العيّنة تقلب المعرض */}
            <OptionImageSwatches
              groups={productOptions}
              shownImage={images[currentImageIndex]}
              picks={swatchPicks}
              onPick={(group, label, image) => {
                setSwatchPicks((prev) => ({ ...prev, [group]: label }));
                const index = image ? images.indexOf(image) : -1;
                if (index >= 0) setCurrentImageIndex(index);
              }}
              colors={{ text: C.text, muted: C.muted, accent: C.accent, border: C.border, surf: C.surf }}
              t={t}
              locale={language.lang}
            />

            {/* الوصف */}
            {descriptionText && (
              <div style={{ marginBottom: 24 }}>
                <h3 style={{ fontWeight: 600, color: C.text, marginBottom: 8, marginTop: 0 }}>{t('الوصف')}</h3>
                <p style={{ color: C.muted, lineHeight: 1.8, margin: 0, whiteSpace: 'pre-line' }}>
                  {descriptionText}
                </p>
              </div>
            )}

            {productTags.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 20 }}>
                {productTags.map((tag, index) => (
                  <span key={`${tag}-${index}`} style={{ background: C.surf, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 999, padding: '4px 10px', fontSize: 12 }}>
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* المخزون */}
            <div style={{ marginBottom: 24, padding: 16, background: C.surf, borderRadius: 12, border: `1px solid ${C.border}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color: C.muted }}>{t('الحالة:')}</span>
                {comingSoon ? (
                  <span style={{ color: '#6D28D9', fontWeight: 700 }}>{t('قريباً')}</span>
                ) : limitedStock ? (
                  <span style={{ color: C.orange, fontWeight: 700 }}>{t('كمية محدودة')}</span>
                ) : !soldOut ? (
                  <span style={{ color: C.accent, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <IoCheckmark /> {t('متوفر')}
                  </span>
                ) : (
                  <span style={{ color: C.red, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <IoClose /> {t('غير متوفر')}
                  </span>
                )}
              </div>
              {!notBuyable && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <span style={{ color: C.muted }}>{t('الكمية المتاحة:')}</span>
                  <span style={{ fontWeight: 500, color: C.text }}>{productStock} {t('قطعة')}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, fontSize: 13 }}>
                <span style={{ color: C.muted }}>{t('حالة البيع:')}</span>
                <span style={{ color: product.isAvailable ? C.accent : C.red, fontWeight: 600 }}>
                  {product.isAvailable ? t('متاح للبيع') : t('غير متاح للبيع')}
                </span>
              </div>
            </div>

            {/* «أعلمني حين يتوفّر» — مكان الكمية حين لا يُشترى المنتج */}
            {notBuyable && (
              <NotifyMeForm
                productId={product.id}
                comingSoon={comingSoon}
                availableAt={(product as any).availableAt}
                t={t}
              />
            )}

            {/* اختيار الكمية */}
            {!notBuyable && (
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 500, color: C.muted, marginBottom: 8 }}>
                  {t('الكمية:')}
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button
                    onClick={decrementQuantity}
                    aria-label={t('إنقاص الكمية')}
                    style={{ width: 40, height: 40, borderRadius: '50%', border: `1px solid ${C.border}`, background: C.surf, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: C.text, fontSize: 18 }}
                  >
                    -
                  </button>
                  <span style={{ fontSize: 20, fontWeight: 600, width: 48, textAlign: 'center', color: C.text }}>{quantity}</span>
                  <button
                    onClick={incrementQuantity}
                    aria-label={t('زيادة الكمية')}
                    style={{ width: 40, height: 40, borderRadius: '50%', border: `1px solid ${C.border}`, background: C.surf, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: C.text, fontSize: 18 }}
                  >
                    +
                  </button>
                  <span style={{ fontSize: 13, color: C.muted, marginRight: 8 }}>{t('الحد الأقصى:')} {productStock}</span>
                </div>
              </div>
            )}

            {/* أزرار الإجراء */}
            <div ref={actionRowRef} style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
              <button
                onClick={handleAddToCart}
                disabled={notBuyable}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  border: 'none',
                  cursor: notBuyable ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                  fontSize: 15,
                  fontFamily: storefrontFont,
                  background: notBuyable
                    ? C.surf
                    : addedToCart
                    ? 'rgba(200,226,53,0.2)'
                    : C.accent,
                  color: notBuyable
                    ? C.muted
                    : addedToCart
                    ? C.accent
                    : C.bg,
                  transition: 'all 0.2s'
                }}
              >
                {addedToCart ? <IoCheckmark size={20} /> : <IoCart size={20} />}
                {comingSoon ? t('قريباً') : soldOut ? t('نفدت الكمية') : addedToCart ? t('تمت الإضافة') : t('أضف إلى السلة')}
              </button>

              <button
                type="button"
                onClick={() => setIsFavorited(!isFavorited)}
                aria-label={t(isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة')}
                aria-pressed={isFavorited}
                style={{ padding: '12px 16px', borderRadius: 12, border: `1px solid ${C.border}`, background: C.surf, cursor: 'pointer' }}
              >
                {isFavorited ? (
                  <IoHeart style={{ color: C.red, fontSize: 20 }} />
                ) : (
                  <IoHeartOutline style={{ color: C.muted, fontSize: 20 }} />
                )}
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => setShowShareMenu(!showShareMenu)}
                  aria-label={t('مشاركة')}
                  style={{ padding: '12px 16px', borderRadius: 12, border: `1px solid ${C.border}`, background: C.surf, cursor: 'pointer' }}
                >
                  <IoShare style={{ color: C.muted, fontSize: 20 }} />
                </button>

                {showShareMenu && (
                  <div style={{ position: 'absolute', bottom: '100%', left: 0, marginBottom: 8, background: C.card, borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,0.3)', border: `1px solid ${C.border}`, overflow: 'hidden', minWidth: 150, zIndex: 10 }}>
                    <button
                      onClick={handleShare}
                      style={{ width: '100%', padding: '8px 16px', textAlign: language.dir === 'rtl' ? 'right' : 'left', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontFamily: storefrontFont }}
                    >
                      <IoShare size={16} style={{ color: C.muted }} /> {t('نسخ الرابط')}
                    </button>
                    <button
                      onClick={handleWhatsAppShare}
                      style={{ width: '100%', padding: '8px 16px', textAlign: language.dir === 'rtl' ? 'right' : 'left', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontFamily: storefrontFont }}
                    >
                      <IoLogoWhatsapp size={16} style={{ color: '#25D366' }} /> {t('مشاركة واتساب')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* معلومات المتجر */}
            <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 24 }}>
              <h3 style={{ fontWeight: 600, color: C.text, marginBottom: 12, marginTop: 0 }}>{t('معلومات المتجر')}</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                {store.phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoCall size={16} style={{ color: C.accent }} />
                    <span>{t('هاتف:')} {store.phone}</span>
                  </div>
                )}
                {store.whatsapp && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoLogoWhatsapp size={16} style={{ color: '#25D366' }} />
                    <span>{t('واتساب:')} {store.whatsapp}</span>
                  </div>
                )}
                {store.address && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoLocation size={16} style={{ color: C.accent }} />
                    <span>{store.address}</span>
                  </div>
                )}
                {store.settings?.enableDelivery && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoTime size={16} style={{ color: C.accent }} />
                    <span>{t('وقت التوصيل المتوقع:')} {store.settings.estimatedTime} {t('دقيقة')}</span>
                  </div>
                )}
                {store.settings?.enableDelivery && store.settings.freeDeliveryAbove > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoWallet size={16} style={{ color: C.accent }} />
                    <span>{t('توصيل مجاني للطلبات فوق')} {formatPrice(store.settings.freeDeliveryAbove, currency)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* آراء المشترين — قبل «منتجات ذات صلة» عمداً: من يقرأ عن هذا
            المنتج لم يقرّر بعد، وصرفُه إلى منتج آخر قبل أن يرى رأي من
            اشتراه يخسر البيعتين */}
        <ProductReviews productId={product.id} />

        {/* التعليقات — أسئلة ونقاش مفتوح لكل زائر، لا تقييم مشترٍ فقط */}
        <ItemComments kind="product" itemId={product.id} />

        {/* منتجات ذات صلة */}
        {relatedProducts.length > 0 && (
          <div style={{ marginTop: 48 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text, marginBottom: 24 }}>{t('منتجات قد تعجبك')}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
              {relatedProducts.map((item) => {
                const itemPrice = parsePrice(item.discountedPrice || item.price);
                const itemOriginalPrice = parsePrice(item.price);
                const hasDiscount = parsePrice(item.discountedPrice) > 0 && parsePrice(item.discountedPrice) < itemOriginalPrice;

                return (
                  <Link
                    key={item.id}
                    to={`${getStorefrontPath(store.slug).replace(/\/$/, '')}/product/${productParam(item.id, item.name)}`}
                    style={{ background: C.card, borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden', textDecoration: 'none', display: 'block', transition: 'border-color 0.2s' }}
                  >
                    <div style={{ height: 160, overflow: 'hidden' }}>
                      {item.imageUrl ? (
                        <img
                          src={getImageUrl(item.imageUrl)}
                          alt={language.pick(item, 'name')}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s' }}
                        />
                      ) : (
                        <div style={{ width: '100%', height: '100%', background: C.surf, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <span style={{ color: C.muted }}>{t('لا توجد صورة')}</span>
                        </div>
                      )}
                    </div>
                    <div style={{ padding: 12 }}>
                      <h3 style={{ fontWeight: 600, color: C.text, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' as any, margin: '0 0 8px' }}>
                        {language.pick(item, 'name')}
                      </h3>
                      <div>
                        {hasDiscount ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 700, color: C.accent }}>
                              {formatPrice(itemPrice, currency)}
                            </span>
                            <span style={{ fontSize: 11, color: C.muted, textDecoration: 'line-through' }}>
                              {formatPrice(itemOriginalPrice, currency)}
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontWeight: 700, color: C.accent }}>
                            {formatPrice(itemPrice, currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* يظهر بعد مغادرة زر الإضافة الأصلي للشاشة، ويبقى صغيراً في الركن. */}
      <AnimatePresence>
        {!notBuyable && !actionInView && (
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            style={{
              position: 'fixed',
              insetInlineEnd: 14,
              bottom: `calc(${(store as any)?.showPlatformBadge ? 66 : 16}px + env(safe-area-inset-bottom, 0px))`,
              zIndex: 55,
              width: 'max-content',
              maxWidth: 'min(290px, calc(100vw - 28px))',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 5,
              paddingInlineStart: 7,
              borderRadius: 18,
              background: C.card,
              border: `1px solid ${C.border}`,
              boxShadow: '0 14px 40px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)'
            }}
          >
            {images[0] && (
              <img
                src={getImageUrl(sizedImage(images[0], 'sm'))}
                alt=""
                width={32}
                height={32}
                style={{ width: 32, height: 32, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
              />
            )}
            <div style={{ display: 'grid', minWidth: 0, lineHeight: 1.3 }}>
              <span
                style={{
                  fontSize: 12,
                  color: C.muted,
                  maxWidth: 150,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                {language.pick(product, 'name')}
              </span>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 900,
                  color: C.text,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {formatPrice(finalPrice, currency)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleAddToCart}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                minHeight: 38,
                padding: '0 12px',
                borderRadius: 13,
                border: 'none',
                background: addedToCart ? sf.accentSoft : C.accent,
                color: addedToCart ? C.accent : sf.onAccent,
                fontWeight: 800,
                fontSize: 12.5,
                fontFamily: 'inherit',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              {addedToCart ? <IoCheckmark size={18} /> : <IoCart size={18} />}
              {addedToCart ? t('تمت الإضافة') : t('أضف إلى السلة')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* الشارة يحسمها الخادم: خطةٌ مجانية بلا إضافة «إخفاء الشعار» */}
      <PlatformBadge show={(store as any)?.showPlatformBadge} source={store.slug} />
    </div>
    </StorefrontI18nProvider>
    </StorefrontDesignProvider>
  );
};

export default PublicProduct;

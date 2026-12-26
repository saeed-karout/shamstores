// src/pages/TrackOrder.tsx

import { formatPrice } from '@/utils/currency';
import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { makeT } from '@/i18n/storefront';
import { readLastLang } from '@/hooks/useStorefrontLanguage';
import { motion } from 'framer-motion';
import {
  IoCheckmarkCircle, IoTime, IoCar, IoRestaurant,
  IoLocation, IoCall, IoWallet, IoArrowBack,
  IoMap, IoRefresh, IoCopy, IoShare
} from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { SkeletonScope, SkeletonLine, SkeletonCircle } from '@/components/common/Skeleton';
import { getImageUrl } from '@/utils/imageHelpers';
import TrackPaymentInfo from '@/components/storefront/checkout/TrackPaymentInfo';

const C = {
  bg: '#082E24', card: '#112E23', surf: '#0F3D31', accent: '#C8E235',
  text: '#E8F5E9', muted: '#9DC4AC', border: 'rgba(200,226,53,0.15)',
  red: '#FF6B6B', blue: '#60A5FA', purple: '#A78BFA', orange: '#FB923C',
};

interface OrderStatus {
  id: string;
  orderNumber: string;
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  total: number;
  isPaid: boolean;
  paymentMethod: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  estimatedDeliveryTime?: string;
  actualDeliveryTime?: string;
  createdAt: string;
  assignedDriver?: {
    id: string;
    name: string;
    phone: string;
    lastLocationLat?: number;
    lastLocationLng?: number;
  };
  orderItems: Array<{
    id: string;
    quantity: number;
    price: number;
    product?: {
      id: string;
      name: string;
      image?: string;
    };
    menuItem?: {
      id: string;
      name: string;
      image?: string;
    };
  }>;
}

const TrackOrder: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();

  /**
   * لغة العرض — من آخر اختيارٍ للزبون، لا من المسار.
   *
   * `/track/:orderId` لا يحمل اسم المتجر، فلا سبيل لقراءة تفضيلٍ مخزَّن
   * باسمه. وكانت الصفحة عربيةً دائماً لمن بدّل إلى الإنجليزية قبل ثانية.
   */
  const t = useMemo(() => makeT(readLastLang() || 'ar'), []);
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [driverLocation, setDriverLocation] = useState<{ lat: number; lng: number } | null>(null);
  // تقييم ما اشتراه — يعمل للضيف أيضاً: الرابط نفسه إثبات أنه المشتري
  const [reviewables, setReviewables] = useState<Array<{ productId: string; name: string; imageUrl: string | null; myRating: number | null }>>([]);
  const [savingProduct, setSavingProduct] = useState<string | null>(null);

  useEffect(() => {
    if (orderId) {
      fetchOrder();
      const interval = setInterval(fetchOrder, 10000); // تحديث كل 10 ثواني
      return () => clearInterval(interval);
    }
  }, [orderId]);

  // تُجلب مرّةً حين يصير الطلب مُسلَّماً، لا مع كل تحديثٍ دوريّ
  useEffect(() => {
    if (!orderId || order?.status !== 'delivered') return;
    api
      .get(`/orders/${orderId}/track/reviewable`)
      // العميل يفكّ `{ success, data }` أحياناً ويتركه أحياناً — يُقبل الشكلان
      .then((response: any) => {
        const list = Array.isArray(response) ? response : response?.data;
        setReviewables(Array.isArray(list) ? list : []);
      })
      .catch(() => setReviewables([]));
  }, [orderId, order?.status]);

  const rateProduct = async (productId: string, rating: number) => {
    setSavingProduct(productId);
    try {
      await api.post(`/orders/${orderId}/track/reviewable/${productId}`, { rating });
      setReviewables((list) => list.map((item) => (item.productId === productId ? { ...item, myRating: rating } : item)));
      toast.success(t('شكراً لتقييمك'));
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('تعذّر حفظ التقييم'));
    } finally {
      setSavingProduct(null);
    }
  };

  useEffect(() => {
    if (order?.assignedDriver?.id && (order.status === 'processing' || order.status === 'shipped')) {
      const driverInterval = setInterval(fetchDriverLocation, 5000);
      return () => clearInterval(driverInterval);
    }
  }, [order?.assignedDriver?.id, order?.status]);

  const fetchOrder = async () => {
    try {
      const response: any = await api.get(`/orders/${orderId}/track`);
      // الخادم يعيد `{ success, data }`، وحالات المخطّط (preparing/ready/
      // delivering/served) تُطوى في خطوات الصفحة الأربع
      const raw = response?.data || response;
      const STEP: Record<string, OrderStatus['status']> = {
        preparing: 'processing', ready: 'processing', delivering: 'shipped', served: 'delivered'
      };
      setOrder(raw ? { ...raw, status: STEP[raw.status] || raw.status } : raw);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching order:', err);
      setError(err.response?.data?.error || 'حدث خطأ في جلب بيانات الطلب');
    } finally {
      setLoading(false);
    }
  };

  const fetchDriverLocation = async () => {
    if (!order?.assignedDriver?.id) return;
    try {
      const response = await api.get(`/delivery/driver/${order.assignedDriver.id}/location`);
      if (response.lat && response.lng) {
        setDriverLocation({ lat: response.lat, lng: response.lng });
      }
    } catch (error) {
      console.error('Error fetching driver location:', error);
    }
  };

  const copyOrderNumber = () => {
    if (order?.orderNumber) {
      navigator.clipboard.writeText(order.orderNumber);
      toast.success('تم نسخ رقم الطلب');
    }
  };

  const shareOrder = () => {
    if (order?.orderNumber) {
      navigator.clipboard.writeText(window.location.href);
      toast.success('تم نسخ رابط التتبع');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return '#FBBF24';
      case 'processing': return C.blue;
      case 'shipped': return C.purple;
      case 'delivered': return C.accent;
      case 'cancelled': return C.red;
      default: return C.muted;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'pending': return t('قيد الانتظار');
      case 'processing': return t('قيد التجهيز');
      case 'shipped': return t('تم الشحن');
      case 'delivered': return t('تم التوصيل');
      case 'cancelled': return t('ملغي');
      default: return status;
    }
  };

  const getStatusStep = (status: string) => {
    const steps = ['pending', 'processing', 'shipped', 'delivered'];
    const currentIndex = steps.indexOf(status);
    return Math.max(0, currentIndex);
  };

  if (loading) {
    return (
      // ظلّ صفحة التتبّع بألوانها الداكنة: رأس الطلب، خطوات الحالة، بطاقتا التفاصيل
      <SkeletonScope
        label={t('جاري تحميل معلومات الطلب...')}
        style={{
          minHeight: '100vh',
          background: C.bg,
          padding: '32px 16px',
          ['--sk-base' as any]: C.surf,
          ['--sk-hi' as any]: C.card,
          ['--sk-card' as any]: C.card,
          ['--sk-line' as any]: C.border
        }}
      >
        <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <SkeletonLine w="45%" h={22} />
          <SkeletonLine w="30%" h={12} />
          <div className="ss-sk-card" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flex: 1 }}>
                <SkeletonCircle size={40} />
                <SkeletonLine w="70%" h={10} />
              </div>
            ))}
          </div>
          {[0, 1].map((i) => (
            <div key={i} className="ss-sk-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <SkeletonLine w="35%" h={15} />
              <SkeletonLine w="90%" h={11} />
              <SkeletonLine w="75%" h={11} />
              <SkeletonLine w="55%" h={11} />
            </div>
          ))}
        </div>
      </SkeletonScope>
    );
  }

  if (error || !order) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div style={{ textAlign: 'center', maxWidth: 420, fontFamily: 'Cairo, sans-serif' }}>
          <div style={{ fontSize: 64, marginBottom: 16 }}>⚠️</div>
          <h2 style={{ color: C.text, fontSize: 24, fontWeight: 700, marginBottom: 8 }}>{t('الطلب غير موجود')}</h2>
          <p style={{ color: C.muted, marginBottom: 24 }}>{error || 'لم نتمكن من العثور على الطلب'}</p>
          <Link
            to="/"
            style={{
              padding: '12px 24px', background: C.accent, color: C.bg,
              borderRadius: 12, textDecoration: 'none', fontWeight: 600
            }}
          >{t('العودة إلى الرئيسية')}</Link>
        </div>
      </div>
    );
  }

  const statusSteps = [
    { key: 'pending', label: t('تم الاستلام'), icon: IoCheckmarkCircle },
    { key: 'processing', label: t('قيد التجهيز'), icon: IoTime },
    { key: 'shipped', label: t('تم الشحن'), icon: IoCar },
    { key: 'delivered', label: t('تم التوصيل'), icon: IoLocation },
  ];

  const currentStep = getStatusStep(order.status);

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Cairo, sans-serif' }} dir="rtl">
      {/* Header */}
      <div style={{ background: '#0D3B2E', position: 'sticky', top: 0, zIndex: 20 }}>
        <div style={{ maxWidth: 768, margin: '0 auto', padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              onClick={() => navigate(-1)}
              aria-label="رجوع"
              style={{ padding: 8, background: C.surf, border: 'none', borderRadius: '50%', cursor: 'pointer', color: C.text }}
            >
              <IoArrowBack size={24} />
            </button>
            <h1 style={{ color: C.text, fontSize: 20, fontWeight: 700 }}>{t('تتبع الطلب')}</h1>
            <button
              onClick={shareOrder}
              aria-label="مشاركة الطلب"
              style={{ padding: 8, background: C.surf, border: 'none', borderRadius: '50%', cursor: 'pointer', color: C.text }}
            >
              <IoShare size={22} />
            </button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 768, margin: '0 auto', padding: '24px 16px' }}>
        {/* Order Number */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <p style={{ color: C.muted, fontSize: 14 }}>{t('رقم الطلب')}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <p style={{ color: C.text, fontSize: 28, fontWeight: 700, fontFamily: 'monospace' }}>{order.orderNumber}</p>
                <button
                  onClick={copyOrderNumber}
                  aria-label="نسخ رقم الطلب"
                  style={{ padding: 4, background: 'none', border: 'none', cursor: 'pointer', color: C.muted }}
                >
                  <IoCopy size={18} />
                </button>
              </div>
            </div>
            <div style={{
              padding: '8px 16px', borderRadius: 20, fontWeight: 500,
              background: `${getStatusColor(order.status)}20`,
              color: getStatusColor(order.status),
            }}>
              {getStatusText(order.status)}
            </div>
          </div>
        </div>

        {/* Status Timeline */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 24 }}>
          <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 24 }}>{t('حالة الطلب')}</h2>
          <div style={{ position: 'relative' }}>
            {/* Track line */}
            <div style={{ position: 'absolute', top: 20, right: 0, left: 0, height: 2, background: C.surf }}>
              <div
                style={{
                  height: '100%', background: C.accent, transition: 'width 0.5s',
                  width: `${(currentStep / (statusSteps.length - 1)) * 100}%`
                }}
              />
            </div>
            <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between' }}>
              {statusSteps.map((step, index) => {
                const Icon = step.icon;
                const isCompleted = index <= currentStep;
                const isCurrent = index === currentStep;

                return (
                  <div key={step.key} style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        width: 40, height: 40, borderRadius: '50%',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        margin: '0 auto 8px',
                        background: isCompleted ? C.accent : C.surf,
                        color: isCompleted ? C.bg : C.muted,
                        boxShadow: isCurrent ? `0 0 0 4px rgba(200,226,53,0.25)` : 'none',
                        transform: isCurrent ? 'scale(1.1)' : 'scale(1)',
                        transition: 'all 0.3s',
                      }}
                    >
                      <Icon size={20} />
                    </div>
                    <p style={{ fontSize: 12, color: isCompleted ? C.accent : C.muted, fontWeight: isCompleted ? 500 : 400 }}>
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Delivery Info */}
        {order.deliveryAddress && (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 24 }}>
            <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoLocation style={{ color: C.accent }} />{t('عنوان التوصيل')}</h2>
            <p style={{ color: C.text }}>{order.deliveryAddress}</p>
            {order.deliveryLat && order.deliveryLng && (
              <a
                href={`https://www.google.com/maps?q=${order.deliveryLat},${order.deliveryLng}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 12, color: C.accent, fontSize: 14, textDecoration: 'none' }}
              >
                <IoMap size={16} />{t('فتح في خرائط جوجل')}</a>
            )}
          </div>
        )}

        {/* Driver Info */}
        {order.assignedDriver && (order.status === 'processing' || order.status === 'shipped') && (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 24 }}>
            <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoCar style={{ color: C.accent }} />{t('معلومات المندوب')}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ color: C.text }}><span style={{ color: C.muted }}>{t('الاسم:')}</span> {order.assignedDriver.name}</p>
              <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text }}>
                <span style={{ color: C.muted }}>{t('الهاتف:')}</span>
                <a href={`tel:${order.assignedDriver.phone}`} style={{ color: C.accent, textDecoration: 'none' }}>
                  {order.assignedDriver.phone}
                </a>
                <IoCall size={14} style={{ color: C.muted }} />
              </p>
              {driverLocation && (
                <div style={{ marginTop: 12, padding: 12, background: 'rgba(96,165,250,0.1)', borderRadius: 12 }}>
                  <p style={{ fontSize: 14, color: C.blue, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <IoRefresh className="ss-busy-pulse" size={14} />{t('موقع المندوب يتم تحديثه تلقائياً')}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Order Items */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 24 }}>
          <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 16 }}>{t('المنتجات المطلوبة')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {order.orderItems.map((item) => {
              const product = item.product || item.menuItem;
              return (
                <div key={item.id} style={{ display: 'flex', gap: 12, paddingBottom: 12, borderBottom: `1px solid ${C.border}` }}>
                  {product?.image && (
                    <img
                      src={getImageUrl(product.image)}
                      alt={product.name}
                      style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <p style={{ color: C.text, fontWeight: 500 }}>{product?.name || t('منتج')}</p>
                    <p style={{ color: C.muted, fontSize: 14 }}>الكمية: {item.quantity}</p>
                  </div>
                  {!(order as any).pricesHidden && (
                    <p style={{ color: C.accent, fontWeight: 700 }}>{formatPrice(item.price * item.quantity, (order as any).business?.currency)}</p>
                  )}
                </div>
              );
            })}
          </div>
          {/* هديةٌ طلب دافعها إخفاء الأسعار: لا إجمالي — الخادم لا يرسله أصلاً */}
          {!(order as any).pricesHidden && (
            <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: C.text, fontWeight: 700 }}>{t('الإجمالي')}</span>
              <span style={{ color: C.accent, fontWeight: 700, fontSize: 18 }}>{formatPrice(order.total, (order as any).business?.currency)}</span>
            </div>
          )}
        </div>

        {/* الهدية والعربون والأقساط والمعاينة */}
        <TrackPaymentInfo order={order} t={t} colors={C} />

        {/* تقييم المنتجات بعد التسليم — منتجات المتجر فقط، وأطباق المطعم لا تُقيَّم هنا */}
        {order.status === 'delivered' && reviewables.length > 0 && (
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, marginBottom: 24 }}>
            <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 4 }}>{t('قيّم ما اشتريت')}</h2>
            <p style={{ color: C.muted, fontSize: 13, marginBottom: 16, lineHeight: 1.7 }}>
              {t('رأيك يظهر لمن يفكّر بشراء نفس المنتج. يُحفظ فور اختيارك.')}
            </p>
            <div style={{ display: 'grid', gap: 12 }}>
              {reviewables.map((item) => (
                <div
                  key={item.productId}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: savingProduct === item.productId ? 0.6 : 1 }}
                >
                  {item.imageUrl ? (
                    <img src={getImageUrl(item.imageUrl)} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <span style={{ width: 40, height: 40, borderRadius: 8, background: C.surf, flexShrink: 0 }} />
                  )}
                  <span style={{ flex: 1, minWidth: 0, color: C.text, fontSize: 14 }}>{item.name}</span>
                  <span style={{ display: 'inline-flex', gap: 2, flexShrink: 0 }} role="radiogroup" aria-label={item.name}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={item.myRating === n}
                        aria-label={`${n} / 5`}
                        disabled={savingProduct === item.productId}
                        onClick={() => rateProduct(item.productId, n)}
                        style={{
                          background: 'none', border: 'none', padding: 2, cursor: 'pointer',
                          fontSize: 22, lineHeight: 1,
                          color: item.myRating && n <= item.myRating ? '#FBBF24' : C.muted,
                          opacity: item.myRating && n <= item.myRating ? 1 : 0.45
                        }}
                      >
                        ★
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Dates */}
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24 }}>
          <h2 style={{ color: C.text, fontWeight: 700, fontSize: 18, marginBottom: 16 }}>{t('معلومات إضافية')}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
            <p style={{ color: C.text }}><span style={{ color: C.muted }}>{t('تاريخ الطلب:')}</span> {new Date(order.createdAt).toLocaleString('ar-SY-u-nu-latn')}</p>
            {order.estimatedDeliveryTime && (
              <p style={{ color: C.text }}><span style={{ color: C.muted }}>{t('الوقت المتوقع:')}</span> {new Date(order.estimatedDeliveryTime).toLocaleString('ar-SY-u-nu-latn')}</p>
            )}
            {order.actualDeliveryTime && (
              <p style={{ color: C.text }}><span style={{ color: C.muted }}>{t('وقت التوصيل:')}</span> {new Date(order.actualDeliveryTime).toLocaleString('ar-SY-u-nu-latn')}</p>
            )}
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text }}>
              <span style={{ color: C.muted }}>{t('طريقة الدفع:')}</span>
              {order.paymentMethod === 'cash' ? t('كاش') : order.paymentMethod === 'card' ? t('بطاقة') : t('أونلاين')}
            </p>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text }}>
              <span style={{ color: C.muted }}>{t('حالة الدفع:')}</span>
              {order.isPaid ? (
                <span style={{ color: C.accent }}>{t('مدفوع')}</span>
              ) : (
                <span style={{ color: '#FBBF24' }}>{t('غير مدفوع')}</span>
              )}
              {!order.isPaid && order.paymentMethod === 'cash' && (
                <span style={{ fontSize: 12, color: C.muted }}>{t('(سيتم الدفع عند الاستلام)')}</span>
              )}
            </p>
          </div>
        </div>

        {/* Refresh Button */}
        <button
          onClick={fetchOrder}
          style={{
            width: '100%', marginTop: 24, padding: '12px 0',
            background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12,
            color: C.muted, fontFamily: 'Cairo, sans-serif', fontSize: 16,
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
          }}
        >
          <IoRefresh size={18} />{t('تحديث البيانات')}</button>
      </div>
    </div>
  );
};

export default TrackOrder;

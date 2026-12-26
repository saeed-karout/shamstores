// pages/Store/StoreDeliveryDashboard.tsx

import React, { useState, useCallback } from 'react';
import {
  IoLocation, IoCheckmarkCircle, IoTime, IoCar,
  IoPerson, IoCall, IoRefresh, IoClose, IoWallet,
  IoAlertCircle, IoReceipt, IoSearch,
  IoCash, IoCard, IoCalendar
} from 'react-icons/io5';
import api from '../../services/api';
import { useSocket } from '../../hooks/useSocket';
import { useOrdersRefresh } from '@/hooks/useOrdersRefresh';
import toast from 'react-hot-toast';
import { format, isToday } from 'date-fns';
import { ar } from '@/utils/arLocale';
import { motion } from 'framer-motion';
import { formatPrice } from '@/utils/currency';

const C = {
  bg: 'rgb(var(--c-bg))', card: 'rgb(var(--c-card))', surf: 'rgb(var(--c-surf))', accent: 'rgb(var(--c-accent))',
  text: 'rgb(var(--c-text))', muted: 'rgb(var(--c-muted))', border: 'rgba(var(--c-accent), 0.15)',
  red: 'rgb(var(--c-red))', blue: 'rgb(var(--c-blue))', purple: 'rgb(var(--c-purple))', orange: 'rgb(var(--c-orange))',
};

interface Driver {
  id: string;
  isActive: boolean;
  isOnline: boolean;
  connection?: { state: 'online' | 'lost' | 'offline' };
  /** بيانات الحساب متداخلة هكذا في ردّ `/store/drivers` */
  user: { name: string; email?: string; phone?: string };
}

interface OrderItem {
  id: string;
  quantity: number;
  price: number;
  product?: { name: string; image?: string; price: number };
}

interface DeliveryOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  status: 'pending' | 'preparing' | 'ready' | 'delivering' | 'delivered' | 'served' | 'cancelled';
  orderType: string;
  total: number;
  deliveryFee?: number;
  notes?: string;
  createdAt: string;
  paymentMethod: 'cash' | 'card' | 'online';
  isPaid: boolean;
  assignedDriverId?: string | null;
  orderItems: OrderItem[];
}

interface Stats {
  totalOrders: number;
  todayOrders: number;
  pendingOrders: number;
  totalSales: number;
  todaySales: number;
}

// الحالات كما في الخادم (`OrderStatus`). كانت هنا `processing` و`shipped` ولا
// وجود لهما فيه: فلا يظهر طلبٌ بعد «قيد الانتظار»، ويُرفض كل تحديث.
const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
  pending: { label: 'قيد الانتظار', color: 'rgb(var(--c-yellow))', bg: 'rgba(var(--c-yellow), 0.12)' },
  preparing: { label: 'قيد التجهيز', color: 'rgb(var(--c-blue))', bg: 'rgba(var(--c-blue), 0.12)' },
  ready: { label: 'جاهز للتوصيل', color: 'rgb(var(--c-accent))', bg: 'rgba(var(--c-accent), 0.12)' },
  delivering: { label: 'في الطريق', color: 'rgb(var(--c-purple))', bg: 'rgba(var(--c-purple), 0.12)' },
  delivered: { label: 'تم التوصيل', color: 'rgb(var(--c-accent))', bg: 'rgba(var(--c-accent), 0.12)' },
};

const ACTIVE_STATUSES = ['pending', 'preparing', 'ready', 'delivering'];

const nextStatus: Record<string, string> = {
  pending: 'preparing',
  preparing: 'ready',
  ready: 'delivering',
  delivering: 'delivered',
};

const errorText = (error: any, fallback: string): string => error?.response?.data?.error || fallback;

/** طلب اليوم بساعته، والأقدم بتاريخه — طلبٌ عمره أسبوع لا يُقرأ كأنه وصل الآن */
const orderTime = (createdAt: string): string => {
  const date = new Date(createdAt);
  return format(date, isToday(date) ? 'HH:mm' : 'dd/MM HH:mm', { locale: ar });
};

const StoreDeliveryDashboard: React.FC = () => {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [assigningDriver, setAssigningDriver] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // من القائمة لا نسخةً عنها: كل تحديثٍ يصل النافذة المفتوحة، وتُغلق بنفسها متى سُلّم الطلب
  const selectedOrder = orders.find((o) => o.id === selectedId) || null;
  const driverOf = (order: DeliveryOrder) => drivers.find((d) => d.id === order.assignedDriverId);

  const fetchData = useCallback(async () => {
    try {
      // `api.get` يفكّ الغلاف: ما يعود هو القائمة نفسها لا `{ data }`
      const [ordersRes, driversRes, statsRes] = await Promise.allSettled([
        api.get<DeliveryOrder[]>('/store/orders?limit=100'),
        api.get<Driver[]>('/store/drivers'),
        api.get<Stats>('/store/orders/stats'),
      ]);

      if (ordersRes.status === 'fulfilled') {
        const list = Array.isArray(ordersRes.value) ? ordersRes.value : [];
        setOrders(list.filter((o) => o.orderType === 'delivery' && ACTIVE_STATUSES.includes(o.status)));
      }
      // لا تُعرض «لا توجد طلبات» حين فشل الجلب — التاجر يظنّ أن لا عمل لديه
      setLoadFailed(ordersRes.status === 'rejected');

      if (driversRes.status === 'fulfilled') {
        setDrivers(Array.isArray(driversRes.value) ? driversRes.value : []);
      }

      if (statsRes.status === 'fulfilled') setStats(statsRes.value || null);
    } catch (error) {
      console.error('Error fetching delivery data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const { socket } = useSocket({
    token: localStorage.getItem('token'),
    onOrderUpdated: () => { void fetchData(); }
  });
  useOrdersRefresh(fetchData, socket);

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    setUpdatingStatus(orderId);
    try {
      await api.patch(`/store/orders/${orderId}/status`, { status: newStatus });
      toast.success('تم تحديث حالة الطلب');
      await fetchData();
    } catch (error) {
      const message = errorText(error, 'فشل تحديث حالة الطلب');
      toast.error(message, { id: message });
    } finally {
      setUpdatingStatus(null);
    }
  };

  const assignDriver = async (orderId: string, driverId: string) => {
    setAssigningDriver(true);
    try {
      await api.post(`/delivery/orders/${orderId}/assign-driver`, { driverId });
      toast.success('تم تعيين السائق');
      await fetchData();
    } catch (error) {
      const message = errorText(error, 'فشل تعيين السائق');
      toast.error(message, { id: message });
    } finally {
      setAssigningDriver(false);
    }
  };

  const filtered = orders.filter(o => {
    const matchStatus = filterStatus === 'all' || o.status === filterStatus;
    const matchSearch =
      !searchTerm ||
      o.customerName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.customerPhone?.includes(searchTerm);
    return matchStatus && matchSearch;
  });

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, border: `4px solid ${C.accent}`,
            borderTopColor: 'transparent', borderRadius: '50%',
            animation: 'spin 1s linear infinite', margin: '0 auto 16px'
          }} />
          <p style={{ color: C.muted }}>جاري تحميل طلبات التوصيل...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: '100vh', fontFamily: 'Cairo, sans-serif', padding: '24px' }} dir="rtl">
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ color: C.text, fontSize: 24, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IoCar style={{ color: C.accent }} />
            لوحة التوصيل
          </h1>
          <p style={{ color: C.muted, fontSize: 14, marginTop: 4 }}>إدارة طلبات التوصيل للمتجر</p>
        </div>
        <button
          onClick={fetchData}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 16px', background: C.accent, color: C.bg,
            border: 'none', borderRadius: 12, fontWeight: 600,
            fontFamily: 'Cairo, sans-serif', cursor: 'pointer'
          }}
        >
          <IoRefresh />
          تحديث
        </button>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="ss-kpis" style={{ marginBottom: 24 }}>
          {[
            { label: 'إجمالي الطلبات', value: stats.totalOrders, icon: IoReceipt, color: C.blue },
            { label: 'طلبات اليوم', value: stats.todayOrders, icon: IoCalendar, color: C.purple },
            { label: 'قيد الانتظار', value: stats.pendingOrders, icon: IoTime, color: 'rgb(var(--c-yellow))' },
            { label: 'مبيعات اليوم', value: formatPrice(stats.todaySales || 0), icon: IoCash, color: C.accent },
            { label: 'إجمالي المبيعات', value: formatPrice(stats.totalSales || 0), icon: IoWallet, color: C.accent },
          ].map((card, i) => {
            const Icon = card.icon;
            return (
              <div key={i} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16 }}>
                <p style={{ color: C.muted, fontSize: 12, marginBottom: 4 }}>{card.label}</p>
                <p style={{ color: card.color, fontSize: 20, fontWeight: 700 }}>{card.value}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Filters */}
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 16, marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <IoSearch style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: C.muted }} />
          <input
            type="text"
            placeholder="بحث بالاسم أو رقم الطلب..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{
              width: '100%', paddingRight: 36, paddingLeft: 16, paddingTop: 8, paddingBottom: 8,
              background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12,
              color: C.text, fontFamily: 'Cairo, sans-serif', fontSize: 14, outline: 'none',
              boxSizing: 'border-box'
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['all', ...ACTIVE_STATUSES].map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              style={{
                padding: '8px 12px', borderRadius: 12, fontSize: 14, fontWeight: 500,
                fontFamily: 'Cairo, sans-serif', cursor: 'pointer', border: 'none',
                background: filterStatus === s ? C.accent : C.surf,
                color: filterStatus === s ? C.bg : C.muted,
              }}
            >
              {s === 'all' ? 'الكل' : statusConfig[s]?.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Grid */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '64px 0', color: C.muted }}>
          <IoCar style={{ fontSize: 64, display: 'block', margin: '0 auto 16px', opacity: 0.3 }} />
          <p style={{ fontSize: 18 }}>
            {loadFailed && orders.length === 0
              ? 'تعذّر تحميل الطلبات — اضغط «تحديث» للمحاولة من جديد'
              : orders.length > 0
                ? 'لا طلبات تطابق البحث أو التصفية'
                : 'لا توجد طلبات توصيل نشطة'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {filtered.map(order => (
            <motion.div
              key={order.id}
              layout
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, cursor: 'pointer' }}
              onClick={() => setSelectedId(order.id)}
            >
              <div style={{ padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span style={{ color: C.text, fontWeight: 700 }}><bdi>#{order.orderNumber}</bdi></span>
                  <span style={{
                    padding: '2px 8px', borderRadius: 20, fontSize: 12, fontWeight: 500,
                    background: statusConfig[order.status]?.bg,
                    color: statusConfig[order.status]?.color,
                  }}>
                    {statusConfig[order.status]?.label}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoPerson style={{ color: C.accent, flexShrink: 0 }} />
                    <span>{order.customerName}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted }}>
                    <IoCall style={{ color: C.blue, flexShrink: 0 }} />
                    <span dir="ltr"><bdi>{order.customerPhone}</bdi></span>
                  </div>
                  {order.deliveryAddress && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: C.muted }}>
                      <IoLocation style={{ color: C.red, flexShrink: 0, marginTop: 2 }} />
                      <span style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>
                        {order.deliveryAddress}
                      </span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {order.paymentMethod === 'cash' ? (
                      <IoCash style={{ color: C.accent }} />
                    ) : (
                      <IoCard style={{ color: C.blue }} />
                    )}
                    <span style={{ color: C.accent, fontWeight: 700 }}>{formatPrice(order.total || 0)}</span>
                  </div>
                  <span style={{ color: C.muted, fontSize: 12 }}>
                    {orderTime(order.createdAt)}
                  </span>
                </div>

                {order.assignedDriverId && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: C.muted }}>
                    <IoCar style={{ color: C.purple }} />
                    <span>{driverOf(order)?.user.name || 'سائق معيَّن'}</span>
                  </div>
                )}

                {nextStatus[order.status] && (
                  <button
                    disabled={updatingStatus === order.id}
                    onClick={e => {
                      e.stopPropagation();
                      updateOrderStatus(order.id, nextStatus[order.status]);
                    }}
                    style={{
                      marginTop: 12, width: '100%', padding: '8px 0',
                      background: C.accent, color: C.bg, border: 'none',
                      borderRadius: 12, fontSize: 14, fontWeight: 600,
                      fontFamily: 'Cairo, sans-serif', cursor: 'pointer',
                      opacity: updatingStatus === order.id ? 0.6 : 1,
                    }}
                  >
                    {updatingStatus === order.id ? '...' : `${statusConfig[nextStatus[order.status]]?.label} ←`}
                  </button>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Order Details Modal */}
      {selectedOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16 }}>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{
              background: C.card, border: `1px solid ${C.border}`, borderRadius: 20,
              maxWidth: 520, width: '100%', maxHeight: '90vh', overflowY: 'auto'
            }}
          >
            <div style={{ padding: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700 }}>تفاصيل الطلب <bdi>#{selectedOrder.orderNumber}</bdi></h2>
                <button
                  onClick={() => setSelectedId(null)}
                  style={{ padding: 8, background: C.surf, border: 'none', borderRadius: 12, cursor: 'pointer', color: C.muted }}
                >
                  <IoClose />
                </button>
              </div>

              <div style={{
                display: 'inline-flex', padding: '4px 12px', borderRadius: 20, fontSize: 14, fontWeight: 500, marginBottom: 16,
                background: statusConfig[selectedOrder.status]?.bg,
                color: statusConfig[selectedOrder.status]?.color,
              }}>
                {statusConfig[selectedOrder.status]?.label}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text }}>
                  <IoPerson style={{ color: C.accent }} />
                  <span style={{ fontWeight: 500 }}>{selectedOrder.customerName}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text }}>
                  <IoCall style={{ color: C.blue }} />
                  <span dir="ltr"><bdi>{selectedOrder.customerPhone}</bdi></span>
                </div>
                {selectedOrder.deliveryAddress && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: C.text }}>
                    <IoLocation style={{ color: C.red, marginTop: 2 }} />
                    <span>{selectedOrder.deliveryAddress}</span>
                  </div>
                )}
              </div>

              <div style={{ background: C.surf, borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <h3 style={{ color: C.text, fontWeight: 500, marginBottom: 8 }}>المنتجات</h3>
                {selectedOrder.orderItems?.map(item => (
                  <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: `1px solid ${C.border}` }}>
                    <span style={{ color: C.text, fontSize: 14 }}>{item.product?.name || 'منتج'}</span>
                    <div style={{ display: 'flex', gap: 12, fontSize: 14, color: C.muted }}>
                      <span>×{item.quantity}</span>
                      <span style={{ color: C.text, fontWeight: 500 }}>{formatPrice(item.price * item.quantity)}</span>
                    </div>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, fontWeight: 700 }}>
                  <span style={{ color: C.text }}>الإجمالي</span>
                  <span style={{ color: C.accent }}>{formatPrice(selectedOrder.total || 0)}</span>
                </div>
              </div>

              {/* Assign Driver */}
              {selectedOrder.assignedDriverId && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, padding: 12, background: 'rgba(var(--c-purple), 0.1)', borderRadius: 12 }}>
                  <IoCar style={{ color: C.purple }} />
                  <div>
                    <p style={{ color: C.text, fontWeight: 500, fontSize: 14 }}>{driverOf(selectedOrder)?.user.name || 'سائق معيَّن'}</p>
                    <p style={{ color: C.muted, fontSize: 12 }} dir="ltr">{driverOf(selectedOrder)?.user.phone}</p>
                  </div>
                </div>
              )}

              {/* بعد خروج الطلب لا يُبدَّل سائقه: التعيين يعيد الحالة إلى «جاهز» */}
              {drivers.length > 0 && selectedOrder.status !== 'delivering' && (
                <div style={{ marginBottom: 16 }}>
                  <label htmlFor="delivery-driver" style={{ display: 'block', fontSize: 14, fontWeight: 500, color: C.muted, marginBottom: 8 }}>
                    {selectedOrder.assignedDriverId ? 'تغيير السائق' : 'تعيين سائق'}
                  </label>
                  <select
                    id="delivery-driver"
                    value=""
                    onChange={e => {
                      if (e.target.value) assignDriver(selectedOrder.id, e.target.value);
                    }}
                    disabled={assigningDriver}
                    style={{
                      width: '100%', background: C.surf, border: `1px solid ${C.border}`,
                      borderRadius: 12, padding: '8px 12px', color: C.text,
                      fontFamily: 'Cairo, sans-serif', fontSize: 14, outline: 'none'
                    }}
                  >
                    <option value="">اختر سائقاً...</option>
                    {drivers.filter(d => d.isActive && d.id !== selectedOrder.assignedDriverId).map(d => (
                      // الخادم يرفض غير المتّصل — يُعرض معطَّلاً كي يعرف التاجر السبب
                      <option key={d.id} value={d.id} disabled={!d.isOnline}>
                        {d.user.name}{d.user.phone ? ` - ${d.user.phone}` : ''}{!d.isOnline ? ' (غير متصل)' : d.connection?.state === 'lost' ? ' (انقطع اتصاله)' : ''}
                      </option>
                    ))}
                  </select>
                  <p style={{ color: C.muted, fontSize: 12, margin: '6px 0 0' }}>التعيين يجعل الطلب «جاهز للتوصيل» ويُنبّه السائق.</p>
                </div>
              )}

              {nextStatus[selectedOrder.status] && (
                <button
                  disabled={updatingStatus === selectedOrder.id}
                  onClick={() => updateOrderStatus(selectedOrder.id, nextStatus[selectedOrder.status])}
                  style={{
                    width: '100%', padding: '12px 0', background: C.accent, color: C.bg,
                    border: 'none', borderRadius: 12, fontWeight: 600,
                    fontFamily: 'Cairo, sans-serif', fontSize: 16, cursor: 'pointer',
                    opacity: updatingStatus === selectedOrder.id ? 0.6 : 1,
                  }}
                >
                  {updatingStatus === selectedOrder.id
                    ? 'جاري التحديث...'
                    : `تحديث إلى: ${statusConfig[nextStatus[selectedOrder.status]]?.label}`}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default StoreDeliveryDashboard;

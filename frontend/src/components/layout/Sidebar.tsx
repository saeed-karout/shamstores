// frontend/src/components/layout/Sidebar.tsx

import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { usePermissions } from '../../hooks/usePermissions';
import { staffAreas } from '../../utils/staffAccess';
import {
  IoHome,
  IoRestaurant,
  IoFastFood,
  IoReceipt,
  IoQrCode,
  IoPeople,
  IoPerson,
  IoStatsChart,
  IoWallet,
  IoCash,
  IoSettings,
  IoPricetag,
  IoRocket,
  IoCar,
  IoNavigate,
  IoStorefront,
  IoLogOut,
  IoTime,
  IoKey,
  IoBagOutline,
  IoMegaphone,
  IoGitBranch,
  IoChatbubbleEllipses,
  IoSparkles,
  IoDiamond,
  IoTrendingUp,
  IoCheckmarkCircle,
  IoWarning,
  IoCube,
  IoLayers,
  IoNotifications,
  IoCard,
  IoFlash,
  IoClose,
  IoRefresh,
  IoGrid,
  IoChatbubblesOutline,
  IoShieldCheckmark,
  IoHelpBuoy,
  IoLockClosed,
  IoCalendarOutline
} from 'react-icons/io5';
import { BrandLogo } from '../marketing/Brand';
import { useBusinessSummary } from '../../hooks/useBusinessSummary';
import { planLabel } from '@/utils/planLabels';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
}


const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, onOpen }) => {
  const navigate = useNavigate();
  const { user, isSuperAdmin, isRestaurantOwner, isStoreOwner, isStaff, role, logout } = useAuth();
  const permissions = usePermissions();
  const { currentPlan, loading: planLoading, isPro } = permissions;

  // حساب الميزات المتاحة (للمالكين)
  const hasOnlineOrders = permissions.canViewOrders;
  const hasTableQr = permissions.canViewTables;
  const hasCoupons = permissions.canViewCoupons;
  const hasAnalytics = permissions.canViewAnalytics;
  const hasDelivery = permissions.canViewDelivery;
  const hasMarketing = permissions.canViewMarketing;
  const isPaidPlan = (currentPlan?.price || 0) > 0 && currentPlan?.name !== 'free' && currentPlan?.slug !== 'free';
  const hasInventory = permissions.checkPermission('inventory') || isPaidPlan;
  const hasStaff = permissions.canViewStaff;
  const gatedItem = <T extends object>(item: T, available: boolean) => ({
    ...item,
    locked: !available
  });

  const handleLogout = () => {
    // ⚠️ كان هنا `localStorage.clear()` — يمحو **كل** تخزين النطاق لا الجلسة
    // وحدها: سلة الزبون (`useCart`)، ولغته المختارة، ومفضّلته، وتفضيل توفير
    // البيانات، ومعرّف الزائر، وعنوان التوصيل المحفوظ، وإعدادات تصميم رمز QR.
    // وعلى جهازٍ مشترك — وهو الشائع في محلٍّ سوري فيه أكثر من حساب — يعني أن
    // خروج موظّف يمحو ما بناه غيره. الحذف الآن مقصور على مفاتيح الجلسة.
    ['token', 'user', 'userRole', 'redirectAfterLogin'].forEach((key) =>
      localStorage.removeItem(key)
    );
    logout();
    navigate('/login');
  };

  const getDaysRemaining = () => {
    const planWithExpiry = currentPlan as any;
    if (!planWithExpiry?.expiresAt) return null;
    const end = new Date(planWithExpiry.expiresAt);
    const now = new Date();
    const diff = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  };

  const daysRemaining = getDaysRemaining();
  const isExpiringSoon = daysRemaining !== null && daysRemaining <= 7 && daysRemaining > 0;
  const isPlatformStaff = isStaff && !(user as any)?.restaurantId && !(user as any)?.storeId;


  // ==================== قائمة السوبر أدمن ====================
  const getAdminMenuItems = () => {
    return [
      { path: '/admin', icon: IoHome, label: 'الرئيسية' },
      { path: '/admin/restaurants', icon: IoRestaurant, label: 'المطاعم' },
      { path: '/admin/branches', icon: IoGitBranch, label: 'الفروع' },
      { path: '/admin/stores', icon: IoStorefront, label: 'المتاجر' },
      { path: '/admin/contact-messages', icon: IoChatbubbleEllipses, label: 'رسائل التواصل' },
      { path: '/admin/verifications', icon: IoShieldCheckmark, label: 'طلبات التوثيق', badge: 'جديد' },
      { path: '/admin/features', icon: IoRocket, label: 'الميزات', badge: 'جديد' },
      { path: '/admin/platform-settings', icon: IoSettings, label: 'إعدادات المنصة', badge: 'جديد' },
      { path: '/admin/subscriptions', icon: IoDiamond, label: 'الاشتراكات', badge: 'جديد' },
      { path: '/admin/users', icon: IoPeople, label: 'المستخدمين' },
      { path: '/admin/staff', icon: IoKey, label: 'موظفي المنصة' },
      { path: '/admin/orders', icon: IoReceipt, label: 'الطلبات' },
      { path: '/admin/souq', icon: IoStatsChart, label: 'السوق' },
      { path: '/admin/drivers', icon: IoCar, label: 'السائقين' },
      { path: '/admin/push-notifications', icon: IoNotifications, label: 'بثّ الإشعارات', badge: 'جديد' },
      { path: '/admin/plans', icon: IoRocket, label: 'الخطط والترقيات' },
      { path: '/admin/qr-codes', icon: IoQrCode, label: 'رموز QR' },
      { path: '/admin/advertisements', icon: IoMegaphone, label: 'الإعلانات' },
    ];
  };

  // ==================== قائمة موظف المنصة ====================
  // ما يفتحه الخادم لموظّف المنصّة فعلاً (قراءةٌ فقط). كانت هنا روابط
  // `/admin` (إحصاءات للسوبر أدمن وحده) و`/admin/reports` (بلا مسار أصلاً)
  // والخطط والإعدادات والإعلانات — كلّها ٤٠٣ أو ٤٠٤ لمن يضغطها.
  const PLATFORM_ICONS: Record<string, any> = {
    '/admin/restaurants': IoRestaurant,
    '/admin/stores': IoStorefront,
    '/admin/users': IoPeople,
    '/admin/drivers': IoCar,
    '/admin/orders': IoReceipt,
  };
  const getPlatformStaffMenuItems = () =>
    staffAreas(user).map((area) => ({ path: area.path, icon: PLATFORM_ICONS[area.path] || IoHome, label: area.label }));

  // ==================== قائمة مالك المطعم ====================
  const getRestaurantOwnerMenuItems = () => {
    const items: any[] = [
      { path: '/dashboard', icon: IoHome, label: 'الرئيسية' },
      { path: '/menu', icon: IoFastFood, label: 'القائمة' },
    ];
    items.push(gatedItem({ path: '/orders', icon: IoReceipt, label: 'الطلبات' }, hasOnlineOrders));
    items.push(gatedItem({ path: '/tables', icon: IoRestaurant, label: 'الطاولات' }, hasTableQr));
    items.push({ path: '/reservations', icon: IoCalendarOutline, label: 'الحجوزات', badge: 'جديد' });
    items.push(gatedItem({ path: '/qr-codes', icon: IoQrCode, label: 'رموز QR' }, hasTableQr));
    items.push(gatedItem({ path: '/coupons', icon: IoPricetag, label: 'الكوبونات' }, hasCoupons));
    items.push(gatedItem({ path: '/staff', icon: IoPeople, label: 'موظفي المطعم' }, hasStaff));
    items.push(gatedItem({ path: '/analytics', icon: IoStatsChart, label: 'الإحصائيات' }, hasAnalytics));
    items.push({ path: '/restaurant/customers', icon: IoPeople, label: 'الزبائن', badge: 'جديد' });
    items.push({ path: '/restaurant/comments', icon: IoChatbubblesOutline, label: 'التعليقات', badge: 'جديد' });
    items.push({ path: '/restaurant/campaigns', icon: IoMegaphone, label: 'حملات الزبائن', badge: 'جديد' });
    items.push({ path: '/restaurant/automations', icon: IoFlash, label: 'رسائل تلقائية', badge: 'جديد' });
    items.push({ path: '/restaurant/shipping', icon: IoNavigate, label: 'مناطق التوصيل', badge: 'جديد' });
    items.push({ path: '/restaurant/pos', icon: IoCard, label: 'الكاشير', badge: 'جديد' });
    items.push({ path: '/restaurant/affiliates', icon: IoTrendingUp, label: 'المسوّقون', badge: 'جديد' });
    items.push({ path: '/finance', icon: IoWallet, label: 'القسم المالي', badge: 'جديد' });
    items.push({ path: '/restaurant/cod-settlement', icon: IoCash, label: 'تسوية التحصيل', badge: 'جديد' });
    items.push(gatedItem({ path: '/delivery', icon: IoNavigate, label: 'طلبات التوصيل' }, hasDelivery));
    items.push(gatedItem({ path: '/drivers', icon: IoCar, label: 'السائقين' }, hasDelivery));
    items.push(gatedItem({ path: '/marketing', icon: IoMegaphone, label: 'التسويق', badge: 'جديد' }, hasMarketing));
    // الميزات تظهر لكل الخطط بما فيها المجانية.
    //
    // تبقى المداخل المدفوعة ظاهرةً ومقفلةً عند غياب الاستحقاق كي يعرف
    // صاحب الخطة ما يمكن فتحه بالترقية.
    items.push({ path: '/features', icon: IoSparkles, label: 'الميزات', badge: 'جديد' });
    items.push({ path: '/plans', icon: IoRocket, label: 'الخطط' });
    items.push({ path: '/verification', icon: IoShieldCheckmark, label: 'توثيق النشاط', badge: 'جديد' });
    items.push({ path: '/help', icon: IoHelpBuoy, label: 'مركز المساعدة' });
    items.push({ path: '/profile', icon: IoPerson, label: 'حسابي' });
    items.push({ path: '/settings', icon: IoSettings, label: 'الإعدادات' });
    return items;
  };

  // ==================== قائمة مالك المتجر ====================
  const getStoreOwnerMenuItems = () => {
    const items: any[] = [
      { path: '/dashboard', icon: IoHome, label: 'الرئيسية' },
      { path: '/store/products', icon: IoBagOutline, label: 'المنتجات' },
    ];
    items.push(gatedItem({ path: '/store/inventory', icon: IoStatsChart, label: 'المخزون' }, hasInventory));
    items.push(gatedItem({ path: '/store/orders', icon: IoReceipt, label: 'الطلبات' }, hasOnlineOrders));
    items.push(gatedItem({ path: '/store/coupons', icon: IoPricetag, label: 'الكوبونات' }, hasCoupons));
    items.push(gatedItem({ path: '/store/staff', icon: IoPeople, label: 'موظفي المتجر' }, hasStaff));
    items.push(gatedItem({ path: '/store/analytics', icon: IoStatsChart, label: 'الإحصائيات' }, hasAnalytics));
    items.push({ path: '/store/customers', icon: IoPeople, label: 'الزبائن', badge: 'جديد' });
    items.push({ path: '/store/comments', icon: IoChatbubblesOutline, label: 'التعليقات', badge: 'جديد' });
    items.push({ path: '/store/campaigns', icon: IoMegaphone, label: 'حملات الزبائن', badge: 'جديد' });
    items.push({ path: '/store/automations', icon: IoFlash, label: 'رسائل تلقائية', badge: 'جديد' });
    items.push({ path: '/store/shipping', icon: IoNavigate, label: 'مناطق التوصيل', badge: 'جديد' });
    items.push({ path: '/store/pos', icon: IoCard, label: 'الكاشير', badge: 'جديد' });
    items.push({ path: '/store/affiliates', icon: IoTrendingUp, label: 'المسوّقون', badge: 'جديد' });
    items.push({ path: '/finance', icon: IoWallet, label: 'القسم المالي', badge: 'جديد' });
    items.push({ path: '/store/cod-settlement', icon: IoCash, label: 'تسوية التحصيل', badge: 'جديد' });
    items.push(gatedItem({ path: '/store/delivery', icon: IoNavigate, label: 'طلبات التوصيل' }, hasOnlineOrders));
    items.push(gatedItem({ path: '/store/drivers', icon: IoCar, label: 'السائقين' }, hasOnlineOrders));
    items.push(gatedItem({ path: '/store/qr-codes', icon: IoQrCode, label: 'رموز QR' }, hasTableQr));
    items.push(gatedItem({ path: '/store/marketing', icon: IoMegaphone, label: 'التسويق', badge: 'جديد' }, hasMarketing));
    items.push({ path: '/features', icon: IoSparkles, label: 'الميزات', badge: 'جديد' });
    items.push({ path: '/store/plans', icon: IoRocket, label: 'الخطط' });
    items.push({ path: '/verification', icon: IoShieldCheckmark, label: 'توثيق النشاط', badge: 'جديد' });
    items.push({ path: '/help', icon: IoHelpBuoy, label: 'مركز المساعدة' });
    items.push({ path: '/profile', icon: IoPerson, label: 'حسابي' });
    items.push({ path: '/store/settings', icon: IoSettings, label: 'الإعدادات' });
    return items;
  };

  // ==================== قائمة موظف مطعم/متجر ====================
  // صلاحيات الموظّف كما منحها المالك — لا صلاحيات الخطة كما كان.
  const STAFF_ICONS: Record<string, any> = {
    '/menu': IoFastFood,
    '/orders': IoReceipt,
    '/tables': IoRestaurant,
    '/reservations': IoCalendarOutline,
    '/delivery': IoNavigate,
    '/store/products': IoCube,
    '/store/orders': IoReceipt,
    '/store/inventory': IoLayers,
  };
  const getStaffMenuItems = () => [
    { path: '/dashboard', icon: IoHome, label: 'الرئيسية' },
    ...staffAreas(user).map((area) => ({ path: area.path, icon: STAFF_ICONS[area.path] || IoReceipt, label: area.label })),
    { path: '/profile', icon: IoPerson, label: 'حسابي' },
  ];

  // تحديد القائمة حسب الدور
  const getMenuItems = () => {
    if (isSuperAdmin) return getAdminMenuItems();
    if (isRestaurantOwner) return getRestaurantOwnerMenuItems();
    if (isStoreOwner) return getStoreOwnerMenuItems();
    if (isPlatformStaff) return getPlatformStaffMenuItems();
    if (isStaff) return getStaffMenuItems();
    return [];
  };

  const menuItems = getMenuItems();

  const getRoleLabel = () => {
    if (isSuperAdmin) return 'مدير المنصة';
    if (isRestaurantOwner) return 'مالك مطعم';
    if (isStoreOwner) return 'مالك متجر';
    if (isPlatformStaff) return 'موظف منصة';
    if (role === 'staff') return 'موظف';
    if (role === 'delivery_driver') return 'مندوب توصيل';
    return 'عميل';
  };

  const getPlanDisplay = () => {
    if (planLoading) return { name: 'جاري التحميل...', icon: null };
    if (!currentPlan) return { name: 'لا توجد خطة', icon: null };
    // الأسماء من مصدرٍ واحد مع صفحة الأسعار — والأيقونة وحدها من هنا
    const icons: Record<string, React.ReactNode> = {
      free: <IoTime size={12} />,
      basic: <IoSparkles size={12} />,
      pos: <IoSparkles size={12} />,
      pro: <IoDiamond size={12} />,
      business: <IoDiamond size={12} />,
      enterprise: <IoTrendingUp size={12} />,
    };
    return { name: planLabel(currentPlan.name), icon: icons[currentPlan.name] || null };
  };

  const planDisplay = getPlanDisplay();
  const isOwner = (isRestaurantOwner || isStoreOwner) && !isSuperAdmin;
  const plansPath = isStoreOwner ? '/store/plans' : '/plans';
  const groups = groupMenu(menuItems, isSuperAdmin);
  const { data: business } = useBusinessSummary();
  const tabItems = TAB_PRIORITY.map((p) => menuItems.find((i: any) => i.path === p))
    .filter(Boolean)
    .slice(0, 4)
    .map((i: any) => ({ ...i, short: TAB_SHORT[i.path] }));
  const displayName = business?.name || user?.name || 'زائر';

  return (
    <>
      {isOpen && <div className="ss-side-scrim" onClick={onClose} aria-hidden="true" />}
      <aside className={`ss-side ${isOpen ? 'is-open' : ''}`} aria-label="القائمة الرئيسية">
        <div className="ss-side-head">
          <NavLink to={isSuperAdmin ? '/admin' : '/dashboard'} onClick={onClose} aria-label="شام ستورز — الرئيسية">
            <BrandLogo tone="light" size="sm" />
          </NavLink>
          <button type="button" className="ss-side-close" onClick={onClose} aria-label="إغلاق القائمة">
            <IoClose size={20} />
          </button>
        </div>

        {/* النشاط لا الشخص: التاجر يعرّف نفسه باسم متجره */}
        <div className="ss-side-biz">
          <div className="ss-side-avatar" aria-hidden="true">
            {business?.logo ? <img src={business.logo} alt="" /> : displayName.charAt(0).toUpperCase()}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="ss-side-biz-name">{displayName}</div>
            <div className="ss-side-biz-meta">
              <span>{getRoleLabel()}</span>
              {isOwner && !planLoading && currentPlan && <span className="ss-chip">{planDisplay.icon}{planDisplay.name}</span>}
            </div>
          </div>
        </div>

        <nav className="ss-side-nav">
          {groups.map((group) => (
            <div key={group.title || 'main'} className="ss-side-group">
              {group.title && <div className="ss-side-group-title">{group.title}</div>}
              {group.items.map((item) => (
                item.locked ? (
                  <div
                    key={item.path}
                    className="ss-side-link is-locked"
                    aria-disabled="true"
                    title="هذه الميزة غير متاحة في خطتك الحالية. راجع صفحة الخطط للترقية."
                  >
                    <item.icon size={19} aria-hidden="true" />
                    <span>{item.label}</span>
                    <IoLockClosed className="ss-locked-icon" size={14} aria-hidden="true" />
                  </div>
                ) : (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/dashboard' || item.path === '/admin'}
                    onClick={onClose}
                    className="ss-side-link"
                  >
                    <item.icon size={19} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                )
              ))}
            </div>
          ))}
          {/* الخطة: تذكيرٌ بالتجديد قبل الانتهاء، أو دعوةٌ للترقية — لا الاثنان */}
          {isOwner && !planLoading && daysRemaining !== null && daysRemaining <= 14 ? (
            <NavLink to={plansPath} onClick={onClose} className={`ss-side-plan ${isExpiringSoon ? 'is-warn' : ''}`}>
              <b>ينتهي اشتراكك بعد {daysRemaining} {daysRemaining > 10 ? 'يوماً' : 'أيام'}</b>
              <small>جدّده الآن لتبقى واجهتك وطلباتك تعمل دون انقطاع.</small>
              <span className="ss-side-plan-cta">
                <IoRefresh size={14} /> تجديد الاشتراك
              </span>
            </NavLink>
          ) : isOwner && !planLoading && !isPro ? (
            <NavLink to={plansPath} onClick={onClose} className="ss-side-plan">
              <b>ارفع خطّتك</b>
              <small>{isRestaurantOwner ? 'طلبات أونلاين، QR للطاولات وتحليلات أعمق.' : 'مخزون، كوبونات وطلبات أونلاين وأكثر.'}</small>
              <span className="ss-side-plan-cta">
                <IoDiamond size={14} /> عرض الخطط
              </span>
            </NavLink>
          ) : null}
        </nav>

        <div className="ss-side-foot">
          <button type="button" className="ss-side-logout" onClick={handleLogout}>
            <IoLogOut size={19} aria-hidden="true" />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* شريط الجوال: أهمّ أربع شاشات، والمقفلة منها ظاهرة بعلامة القفل */}
      <nav className="ss-tabbar" aria-label="التنقّل السريع">
        {tabItems.map((item) => (
          item.locked ? (
            <div
              key={item.path}
              className="ss-tab is-locked"
              aria-disabled="true"
              title="هذه الميزة غير متاحة في خطتك الحالية. راجع صفحة الخطط للترقية."
            >
              <span className="ss-tab-ico"><item.icon size={21} aria-hidden="true" /></span>
              <span>{item.short || item.label} <IoLockClosed className="ss-locked-icon" size={11} aria-hidden="true" /></span>
            </div>
          ) : (
            <NavLink key={item.path} to={item.path} end={item.path === '/dashboard' || item.path === '/admin'} className="ss-tab" onClick={onClose}>
              <span className="ss-tab-ico"><item.icon size={21} aria-hidden="true" /></span>
              <span>{item.short || item.label}</span>
            </NavLink>
          )
        ))}
        <button type="button" className={`ss-tab ${isOpen ? 'active' : ''}`} onClick={isOpen ? onClose : onOpen} aria-expanded={isOpen}>
          <span className="ss-tab-ico"><IoGrid size={20} aria-hidden="true" /></span>
          <span>المزيد</span>
        </button>
      </nav>
    </>
  );
};

// الأولويّة في شريط الجوال: ما يفتحه التاجر عشرات المرّات يومياً
const TAB_PRIORITY = ['/dashboard', '/admin', '/orders', '/store/orders', '/menu', '/store/products', '/restaurant/pos', '/store/pos', '/tables', '/store/inventory', '/admin/restaurants', '/admin/stores', '/admin/orders', '/admin/users'];
const TAB_SHORT: Record<string, string> = { '/dashboard': 'الرئيسية', '/admin': 'الرئيسية', '/restaurant/pos': 'الكاشير', '/store/pos': 'الكاشير' };

// ==================== تجميع الروابط ====================
// عشرون رابطاً في عمودٍ واحد لا يُقرأ — التجميع يجعل مكان كلّ شاشةٍ متوقَّعاً.
// الترتيب داخل المجموعة يتبع ترتيب القوائم أعلاه.
const OWNER_GROUPS: Array<{ title: string; paths: string[] }> = [
  { title: '', paths: ['/dashboard'] },
  { title: 'البيع', paths: ['/orders', '/store/orders', '/restaurant/pos', '/store/pos', '/tables', '/reservations', '/qr-codes', '/store/qr-codes', '/delivery', '/store/delivery', '/drivers', '/store/drivers'] },
  { title: 'الكتالوج', paths: ['/menu', '/store/products', '/store/inventory'] },
  { title: 'الزبائن والتسويق', paths: ['/restaurant/customers', '/store/customers', '/restaurant/comments', '/store/comments', '/coupons', '/store/coupons', '/restaurant/campaigns', '/store/campaigns', '/restaurant/automations', '/store/automations', '/restaurant/affiliates', '/store/affiliates', '/marketing', '/store/marketing'] },
  { title: 'التقارير', paths: ['/analytics', '/store/analytics', '/finance', '/store/cod-settlement', '/restaurant/cod-settlement'] },
  { title: 'الإعداد', paths: ['/restaurant/shipping', '/store/shipping', '/staff', '/store/staff', '/features', '/plans', '/store/plans', '/verification', '/settings', '/store/settings', '/profile', '/help'] }
];

const ADMIN_GROUPS: Array<{ title: string; paths: string[] }> = [
  { title: '', paths: ['/admin'] },
  { title: 'الأنشطة', paths: ['/admin/restaurants', '/admin/branches', '/admin/stores', '/admin/orders', '/admin/souq', '/admin/drivers', '/admin/qr-codes'] },
  { title: 'الحسابات', paths: ['/admin/users', '/admin/staff', '/admin/verifications', '/admin/contact-messages'] },
  { title: 'الإيرادات', paths: ['/admin/plans', '/admin/subscriptions', '/admin/features'] },
  { title: 'المنصّة', paths: ['/admin/push-notifications', '/admin/advertisements', '/admin/platform-settings'] }
];

function groupMenu<T extends { path: string }>(items: T[], admin: boolean) {
  const spec = admin ? ADMIN_GROUPS : OWNER_GROUPS;
  const used = new Set<string>();
  const groups = spec
    .map((g) => {
      const list = g.paths.map((p) => items.find((i) => i.path === p)).filter((i): i is T => !!i);
      list.forEach((i) => used.add(i.path));
      return { title: g.title, items: list };
    })
    .filter((g) => g.items.length > 0);
  // ما لا مجموعة له (قائمة الموظّف مثلاً) يبقى ظاهراً لا يضيع
  const rest = items.filter((i) => !used.has(i.path));
  if (rest.length) {
    if (groups[0]?.title === '') groups[0].items.push(...rest);
    else groups.unshift({ title: '', items: rest });
  }
  return groups;
}

export default Sidebar;

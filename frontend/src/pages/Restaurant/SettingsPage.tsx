// src/pages/SettingsPage.tsx - النسخة المعدلة

import React, { useState, useEffect } from 'react';
import { useRestaurant } from '../../hooks/useRestaurant';
import { usePermissions } from '../../hooks/usePermissions';
import { useAuth } from '../../hooks/useAuth';
import Loader from '../../components/common/Loader';
import { BusyDots } from '../../components/common/Skeleton';
import toast from 'react-hot-toast';
import StorefrontDesignPicker from '@/components/settings/StorefrontDesignPicker';
import PalettePicker from '@/components/settings/PalettePicker';
import { DEFAULT_DESIGN, resolveDesign, type StorefrontDesign } from '@/utils/storefrontDesign';
import ShamCashSettingsTab, { PaymentSettingsValue } from '@/components/settings/ShamCashSettingsTab';
import CheckoutOptionsSettings from '@/components/settings/CheckoutOptionsSettings';
import LoyaltySettings from '@/components/settings/LoyaltySettings';
import CurrencyDisplaySettings from '@/components/settings/CurrencyDisplaySettings';
import UsdPricingSettings from '@/components/settings/UsdPricingSettings';
import LanguageDisplaySettings from '@/components/settings/LanguageDisplaySettings';
import useFeatures from '@/hooks/useFeatures';
import OrderAlertsSettings from '@/components/settings/OrderAlertsSettings';
import {
  IoRestaurant,
  IoColorPalette,
  IoImage,
  IoGlobe,
  IoCall,
  IoLogoInstagram,
  IoLogoFacebook,
  IoTimer,
  IoMap,
  IoLink,
  IoLockClosed,
  IoCar,
  IoWalletOutline,
  IoLocation,
  IoCash,
  IoTime,
  IoWarning,
  IoCalculator,
  IoLogoWhatsapp,
  IoSave,
  IoBrush,
  IoText,
  IoAlbums,
  IoPricetag,
  IoGitBranch,
  IoAdd,
} from 'react-icons/io5';
import { getImageUrl } from '@/utils/imageHelpers';
import api from '@/services/api';
import DomainManager from '@/components/settings/DomainManager';
import SeoSettingsPanel, { SeoSettingsValue } from '@/components/settings/SeoSettingsPanel';
import TrackingSettingsPanel, { TrackingSettingsValue } from '@/components/settings/TrackingSettingsPanel';
import SouqListingPanel from '@/components/settings/SouqListingPanel';
import { publicStorefrontUrl } from '@/utils/storefrontUrl';
import VerificationSettingsCard from '@/components/settings/VerificationSettingsCard';
import LocationPickerMap from '@/components/storefront/LocationPickerMap';
import { tint } from '@/utils/dashColors';

const C = {
  bg:     'rgb(var(--c-bg))',
  card:   'rgb(var(--c-card))',
  prim:   'rgb(var(--c-prim))',
  surf:   'rgb(var(--c-surf))',
  surfL:  'rgb(var(--c-surf-l))',
  accent: 'rgb(var(--c-accent))',
  acDk:   'rgb(var(--c-accent-dk))',
  text:   'rgb(var(--c-text))',
  muted:  'rgb(var(--c-muted))',
  border: 'rgba(var(--c-accent), 0.15)',
  red:    'rgb(var(--c-red))',
  blue:   'rgb(var(--c-blue))',
};

interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

interface OpeningHours {
  sunday: DayHours;
  monday: DayHours;
  tuesday: DayHours;
  wednesday: DayHours;
  thursday: DayHours;
  friday: DayHours;
  saturday: DayHours;
}

interface DeliverySettings {
  enableDelivery: boolean;
  deliveryProvider: 'business' | 'platform';
  baseFee: number;
  feePerKm: number;
  minDistance: number;
  maxDistance: number;
  freeDeliveryAbove: number;
  estimatedTime: number;
}

const defaultHours: DayHours = {
  open: '09:00',
  close: '23:00',
  closed: false
};

const defaultOpeningHours: OpeningHours = {
  sunday: { ...defaultHours },
  monday: { ...defaultHours },
  tuesday: { ...defaultHours },
  wednesday: { ...defaultHours },
  thursday: { ...defaultHours },
  friday: { open: '13:00', close: '00:00', closed: false },
  saturday: { open: '13:00', close: '00:00', closed: false },
};

const defaultDeliverySettings: DeliverySettings = {
  enableDelivery: true,
  deliveryProvider: 'business',
  baseFee: 5,
  feePerKm: 2,
  minDistance: 1,
  maxDistance: 20,
  freeDeliveryAbove: 100,
  estimatedTime: 45
};

const inputStyle: React.CSSProperties = {
  background: C.surf,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  color: C.text,
  padding: '10px 14px',
  width: '100%',
  fontFamily: 'Cairo, sans-serif',
  outline: 'none',
  boxSizing: 'border-box',
  fontSize: 14,
};

const labelStyle: React.CSSProperties = {
  color: C.muted,
  fontSize: 13,
  marginBottom: 6,
  display: 'block',
};

const sectionCard: React.CSSProperties = {
  background: C.card,
  border: `1px solid ${C.border}`,
  borderRadius: 16,
  padding: 24,
  marginBottom: 16,
};

const saveBtn: React.CSSProperties = {
  background: C.accent,
  color: C.bg,
  fontWeight: 700,
  borderRadius: 10,
  border: 'none',
  padding: '11px 24px',
  cursor: 'pointer',
  fontFamily: 'Cairo, sans-serif',
  fontSize: 14,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
};

export const SettingsPage: React.FC = () => {
  const { restaurant, loading, updateRestaurant, uploadLogo, uploadCover, refresh } = useRestaurant();
  const { hasFeature } = useFeatures();
  const permissions = usePermissions();
  const { user, isSuperAdmin, isOwner } = useAuth();
  const [activeTab, setActiveTab] = useState('general');
  const [uploading, setUploading] = useState(false);
  const [focusedInput, setFocusedInput] = useState<string | null>(null);

  const [generalForm, setGeneralForm] = useState({
    name: '',
    email: '',
    phone: '',
    whatsapp: '',
    address: '',
    description: '',
    instagram: '',
    facebook: '',
    tiktok: '',
    latitude: '',
    longitude: '',
    // عملات العرض — عرضٌ لا تسعير: الأسعار محفوظة بالليرة دائماً
    enabledCurrencies: ['SYP'] as string[],
    currency: 'SYP',
    // لغات العرض — الخادم يعيدها إلى العربية وحدها بلا ميزة تعدّد اللغات
    enabledLanguages: ['ar'] as string[],
    language: 'ar',
    /** الاسم تحت أيقونة التطبيق المثبَّت — الشاشة تعرض نحو ١٢ محرفاً */
    pwaShortName: '',
    pwaPromptMessage: '',
    nameEn: '',
    descriptionEn: '',
  });

  // ✅ جميع ألوان المطعم
  // شكل الواجهة منفصل عن ألوانها — انظر التعليق نفسه في إعدادات المتجر
  const [designShape, setDesignShape] = useState<StorefrontDesign>(DEFAULT_DESIGN);

  const [designForm, setDesignForm] = useState({
    primaryColor: '#084835',
    secondaryColor: '#C07CDF',
    backgroundColor: '#F6F8F5',
    cardColor: '#FFFFFF',
    surfaceColor: '#EEF3EF',
    textColor: '#10231B',
    mutedColor: '#647870',
    accentColor: '#084835',
    fontFamily: 'Cairo',
  });


  const [openingHours, setOpeningHours] = useState<OpeningHours>(defaultOpeningHours);
  const [deliverySettings, setDeliverySettings] = useState<DeliverySettings>(defaultDeliverySettings);
  const [branchForm, setBranchForm] = useState({ name: '', email: '', phone: '' });
  const [creatingBranch, setCreatingBranch] = useState(false);

  useEffect(() => {
    if (restaurant) {
      console.log('Restaurant data:', restaurant);

      setGeneralForm({
        name: restaurant.name || '',
        email: restaurant.email || '',
        phone: restaurant.phone || '',
        whatsapp: restaurant.whatsapp || '',
        address: restaurant.address || '',
        description: restaurant.description || '',
        instagram: restaurant.instagram || '',
        facebook: restaurant.facebook || '',
        tiktok: restaurant.tiktok || '',
        latitude: restaurant.latitude?.toString() || '',
        longitude: restaurant.longitude?.toString() || '',
        // النشاط الذي لم يختر بعد: عملته المفردة القديمة هي إعداده الفعلي
        enabledCurrencies:
          (restaurant as any).currencySettings?.enabledCurrencies?.length
            ? (restaurant as any).currencySettings.enabledCurrencies
            : [(restaurant as any).currency || 'SYP'],
        currency:
          (restaurant as any).currencySettings?.defaultCurrency ||
          (restaurant as any).currency ||
          'SYP',
        // نفس القاعدة: من لم يختر بعد، لغته المفردة القديمة هي إعداده الفعلي
        enabledLanguages: (() => {
          const raw = (restaurant as any).enabledLanguages;
          const list = Array.isArray(raw) ? raw : [];
          return list.length ? list : [(restaurant as any).language || 'ar'];
        })(),
        language: (restaurant as any).language || 'ar',
        pwaShortName: (restaurant as any).pwaShortName || '',
        pwaPromptMessage: (restaurant as any).pwaPromptMessage || '',
        nameEn: (restaurant as any).nameEn || '',
        descriptionEn: (restaurant as any).descriptionEn || '',
      });

      // ✅ تحميل جميع ألوان المطعم
      setDesignForm({
        primaryColor: restaurant.primaryColor || '#084835',
        secondaryColor: restaurant.secondaryColor || '#C07CDF',
        backgroundColor: restaurant.backgroundColor || '#F6F8F5',
        cardColor: restaurant.cardColor || '#FFFFFF',
        surfaceColor: restaurant.surfaceColor || '#EEF3EF',
        textColor: restaurant.textColor || '#10231B',
        mutedColor: restaurant.mutedColor || '#647870',
        accentColor: restaurant.accentColor || '#084835',
        fontFamily: restaurant.fontFamily || 'Cairo',
      });

      setDesignShape(resolveDesign((restaurant as any).storefrontDesign));

      if (restaurant.openingHours) {
        try {
          const parsedHours = typeof restaurant.openingHours === 'string'
            ? JSON.parse(restaurant.openingHours)
            : restaurant.openingHours;
          setOpeningHours(prev => ({ ...prev, ...parsedHours }));
        } catch (error) {
          console.error('Error parsing opening hours:', error);
        }
      }

      if (restaurant.deliverySettings) {
        try {
          let parsedSettings = restaurant.deliverySettings;
          if (typeof parsedSettings === 'string') {
            parsedSettings = JSON.parse(parsedSettings);
          }
          console.log('Loaded delivery settings from restaurant:', parsedSettings);
          setDeliverySettings(prev => ({ ...prev, ...parsedSettings }));
        } catch (error) {
          console.error('Error parsing delivery settings:', error);
        }
      }
    }
  }, [restaurant]);

  const handleSaveGeneral = async () => {
    try {
      await updateRestaurant(generalForm);
      toast.success('تم تحديث البيانات العامة');
      if ((restaurant as any)?.setupCompleted === false) {
        window.location.reload();
      }
    } catch (error) {}
  };

  const handleSaveDesign = async () => {
    try {
      await updateRestaurant({ ...designForm, storefrontDesign: designShape } as any);
      toast.success('تم تحديث التصميم والألوان');
    } catch (error) {}
  };

  // معرّفات البكسل — الخادم يفحص صيغتها ويرفض الخاطئ برسالةٍ تسمّي الحقل
  const [savingTracking, setSavingTracking] = useState(false);
  const handleSaveTracking = async (value: TrackingSettingsValue) => {
    setSavingTracking(true);
    try {
      await updateRestaurant({ trackingSettings: value } as any);
      toast.success('حُفظت أدوات التتبّع');
    } catch (error: any) {
      toast.error(error?.response?.data?.error || 'تعذّر حفظ أدوات التتبّع');
    } finally {
      setSavingTracking(false);
    }
  };

  const [savingSeo, setSavingSeo] = useState(false);
  const handleSaveSeo = async (value: SeoSettingsValue) => {
    setSavingSeo(true);
    try {
      await updateRestaurant({ seoSettings: value } as any);
      toast.success('حُفظت إعدادات محرّكات البحث');
    } catch (error: any) {
      toast.error(error?.response?.data?.error || 'تعذّر حفظ إعدادات البحث');
    } finally {
      setSavingSeo(false);
    }
  };

  const handleSaveHours = async () => {
    try {
      const completeHours = days.reduce((acc, { key }) => {
        acc[key] = openingHours[key] || { ...defaultHours };
        return acc;
      }, {} as OpeningHours);
      await updateRestaurant({ openingHours: completeHours });
      toast.success('تم تحديث أوقات العمل');
    } catch (error) {
      toast.error('تعذّر حفظ أوقات العمل');
    }
  };

  const handleSaveDeliverySettings = async () => {
    try {
      const settingsToSave = {
        enableDelivery: deliverySettings.enableDelivery,
        deliveryProvider: deliverySettings.deliveryProvider,
        baseFee: Number(deliverySettings.baseFee),
        feePerKm: Number(deliverySettings.feePerKm),
        minDistance: Number(deliverySettings.minDistance),
        maxDistance: Number(deliverySettings.maxDistance),
        freeDeliveryAbove: Number(deliverySettings.freeDeliveryAbove),
        estimatedTime: Number(deliverySettings.estimatedTime)
      };
      await updateRestaurant({ deliverySettings: settingsToSave });
      toast.success('تم حفظ إعدادات التوصيل');
      const response = await api.get('/restaurants/delivery-settings');
      if (response.success && response.data) {
        setDeliverySettings(prev => ({ ...prev, ...response.data }));
      }
    } catch (error) {
      console.error('Error saving delivery settings:', error);
      toast.error('فشل حفظ الإعدادات');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadLogo(file); // الخطّاف يُظهر رسالة النجاح بنفسه
    } catch (error) {}
    finally { setUploading(false); }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await uploadCover(file);
    } catch (error) {}
    finally { setUploading(false); }
  };

  const handleDayChange = (key: string, field: keyof DayHours, value: string | boolean) => {
    setOpeningHours(prev => ({
      ...prev,
      [key]: { ...(prev[key] || defaultHours), [field]: value }
    }));
  };

  // ⚠️ هذه الخطّافات **فوق** العودة المبكرة عمداً.
  //
  // كانت تحتها فسقطت الصفحة بـ React #310: أول رسم يعود عند `loading`
  // قبل بلوغها، والرسم التالي يصلها — فيختلف عدد الخطّافات بين رسمتين.
  // قاعدة الخطّافات لا تقبل استدعاءً مشروطاً، وأي خطّاف جديد هنا يجب أن
  // يبقى قبل أي return.
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettingsValue | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);

  // الإعدادات المخزَّنة تصل مع بيانات المطعم؛ بلا هذا يفتح التاجر التبويب
  // فيراه فارغاً ويظن أن ما حفظه ضاع.
  useEffect(() => {
    const stored = (restaurant as any)?.paymentSettings;
    if (stored) {
      setPaymentSettings(typeof stored === 'string' ? JSON.parse(stored) : stored);
    }
  }, [restaurant]);

  const handleSavePayment = async (value: PaymentSettingsValue) => {
    setSavingPayment(true);
    try {
      await updateRestaurant({ paymentSettings: value } as any);
      setPaymentSettings(value);
      toast.success('تم حفظ إعدادات الدفع');
    } catch (error: any) {
      // الخادم يُرجع رسالة عربية جاهزة للعرض
      toast.error(error?.response?.data?.error || 'فشل حفظ إعدادات الدفع');
    } finally {
      setSavingPayment(false);
    }
  };

  if (loading) return <Loader fullScreen variant="form" />;

  const days = [
    { key: 'sunday', name: 'الأحد' },
    { key: 'monday', name: 'الإثنين' },
    { key: 'tuesday', name: 'الثلاثاء' },
    { key: 'wednesday', name: 'الأربعاء' },
    { key: 'thursday', name: 'الخميس' },
    { key: 'friday', name: 'الجمعة' },
    { key: 'saturday', name: 'السبت' },
  ];

  const calculateExampleFee = () => {
    const distance = 5;
    const extraKm = Math.max(0, distance - deliverySettings.minDistance);
    return deliverySettings.baseFee + (extraKm * deliverySettings.feePerKm);
  };

  const linkedBranches = restaurant?.linkedBranches || [];

  const handleCreateBranch = async () => {
    if (!branchForm.name.trim()) {
      toast.error('اسم الفرع مطلوب');
      return;
    }

    try {
      setCreatingBranch(true);
      await api.post('/restaurants', {
        name: branchForm.name,
        email: branchForm.email || undefined,
        phone: branchForm.phone || undefined,
      });
      toast.success('تم إنشاء الفرع بنجاح');
      setBranchForm({ name: '', email: '', phone: '' });
      await refresh();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'فشل إنشاء الفرع');
    } finally {
      setCreatingBranch(false);
    }
  };


  const tabs = [
    { id: 'general', label: 'عام', icon: IoRestaurant },
    { id: 'design', label: 'التصميم والألوان', icon: IoColorPalette },
    { id: 'images', label: 'الصور', icon: IoImage },
    { id: 'hours', label: 'أوقات العمل', icon: IoTimer },
    { id: 'delivery', label: 'التوصيل', icon: IoCar },
    { id: 'payment', label: 'الدفع', icon: IoWalletOutline },
    { id: 'seo', label: 'البحث والتتبّع والدومين', icon: IoGlobe },
     { id: 'branches', label: 'الفروع', icon: IoGitBranch },
  ];

  const getInput = (id: string) => ({
    ...inputStyle,
    border: focusedInput === id ? `1px solid ${C.accent}` : inputStyle.border,
  });

  // معاينة الألوان
  const previewColors = {
    bg: designForm.backgroundColor,
    card: designForm.cardColor,
    surf: designForm.surfaceColor,
    primary: designForm.primaryColor,
    secondary: designForm.secondaryColor,
    text: designForm.textColor,
    muted: designForm.mutedColor,
    accent: designForm.accentColor,
  };

  return (
    <div dir="rtl" style={{ background: C.bg, minHeight: '100vh', padding: 24, fontFamily: 'Cairo, sans-serif' }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ color: C.text, fontSize: 24, fontWeight: 800, margin: 0 }}>🎨 إعدادات المطعم</h1>
        <p style={{ color: C.muted, fontSize: 13, marginTop: 4 }}>إدارة بيانات ومظهر المطعم وتخصيص الألوان</p>
      </div>

      {/* Tabs */}
      <div className="ss-set-tabs" style={{ display: 'flex', gap: 8, marginBottom: 24, paddingBottom: 16, borderBottom: `1px solid ${C.border}` }}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            style={{
              padding: '8px 16px',
              borderRadius: 10,
              border: activeTab === id ? `1px solid ${C.accent}` : `1px solid ${C.border}`,
              background: activeTab === id ? C.accent : C.surf,
              color: activeTab === id ? C.bg : C.muted,
              fontWeight: activeTab === id ? 700 : 500,
              cursor: 'pointer',
              fontFamily: 'Cairo, sans-serif',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap',
            }}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* ==================== عام ==================== */}
      {activeTab === 'general' && (
        <div>
          {/* «تاجر موثّق» — مدخلٌ إلى صفحته، لا نموذجٌ بين الحقول */}
          <VerificationSettingsCard />
          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoRestaurant style={{ color: C.accent }} />
              معلومات المطعم
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
              <div>
                <label style={labelStyle}>اسم المطعم</label>
                <input
                  type="text"
                  value={generalForm.name}
                  onChange={(e) => setGeneralForm({ ...generalForm, name: e.target.value })}
                  style={getInput('name')}
                  onFocus={() => setFocusedInput('name')}
                  onBlur={() => setFocusedInput(null)}
                />
              </div>
              <div>
                <label style={labelStyle}>الاسم بالإنجليزية</label>
                <input
                  type="text"
                  value={generalForm.nameEn}
                  onChange={(e) => setGeneralForm({ ...generalForm, nameEn: e.target.value })}
                  style={getInput('nameEn')}
                  onFocus={() => setFocusedInput('nameEn')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="English name"
                  dir="ltr"
                />
                <p style={{ color: C.muted, fontSize: 11.5, marginTop: 5, lineHeight: 1.8 }}>
                  يظهر حين يبدّل الزبون اللغة. اتركه فارغاً ليبقى الاسم العربي.
                </p>
              </div>

              <div>
                <label style={labelStyle}>البريد الإلكتروني</label>
                <input
                  type="email"
                  value={generalForm.email}
                  onChange={(e) => setGeneralForm({ ...generalForm, email: e.target.value })}
                  style={getInput('email')}
                  onFocus={() => setFocusedInput('email')}
                  onBlur={() => setFocusedInput(null)}
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoCall size={13} /> رقم الهاتف
                </label>
                <input
                  type="tel"
                  value={generalForm.phone}
                  onChange={(e) => setGeneralForm({ ...generalForm, phone: e.target.value })}
                  style={getInput('phone')}
                  onFocus={() => setFocusedInput('phone')}
                  onBlur={() => setFocusedInput(null)}
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoLogoWhatsapp size={13} /> رقم الواتساب
                </label>
                <input
                  type="tel"
                  value={generalForm.whatsapp}
                  onChange={(e) => setGeneralForm({ ...generalForm, whatsapp: e.target.value })}
                  style={getInput('whatsapp')}
                  onFocus={() => setFocusedInput('whatsapp')}
                  onBlur={() => setFocusedInput(null)}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoLocation size={13} /> العنوان
                </label>
                <input
                  type="text"
                  value={generalForm.address}
                  onChange={(e) => setGeneralForm({ ...generalForm, address: e.target.value })}
                  style={getInput('address')}
                  onFocus={() => setFocusedInput('address')}
                  onBlur={() => setFocusedInput(null)}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>الوصف</label>
                <textarea
                  value={generalForm.description}
                  onChange={(e) => setGeneralForm({ ...generalForm, description: e.target.value })}
                  style={{ ...getInput('description'), minHeight: 100, resize: 'vertical' }}
                  onFocus={() => setFocusedInput('description')}
                  onBlur={() => setFocusedInput(null)}
                  rows={4}
                />
              </div>
            </div>
          </div>

          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 16 }}>هوية ورسالة التطبيق</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
              <div>
                <label style={labelStyle}>اسم التطبيق المختصر</label>
                <input
                  type="text"
                  maxLength={24}
                  value={generalForm.pwaShortName}
                  onChange={(e) => setGeneralForm({ ...generalForm, pwaShortName: e.target.value })}
                  style={getInput('pwaShortName')}
                  placeholder={generalForm.name || 'اسم قصير'}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>رسالة دعوة تثبيت التطبيق</label>
                <textarea
                  maxLength={280}
                  rows={3}
                  value={generalForm.pwaPromptMessage}
                  onChange={(e) => setGeneralForm({ ...generalForm, pwaPromptMessage: e.target.value })}
                  style={{ ...getInput('pwaPromptMessage'), minHeight: 76, resize: 'vertical' }}
                  placeholder="ثبّت التطبيق لتصلك إشعارات طلباتك بسهولة."
                />
                <p style={{ color: C.muted, fontSize: 11.5, marginTop: 5 }}>
                  تظهر للزائر المؤهل لتثبيت تطبيق المطعم. الحد الأقصى 280 حرفاً.
                </p>
              </div>
            </div>
          </div>

          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20 }}>وسائل التواصل الاجتماعي</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoLogoInstagram size={13} /> انستغرام
                </label>
                <input
                  type="text"
                  value={generalForm.instagram}
                  onChange={(e) => setGeneralForm({ ...generalForm, instagram: e.target.value })}
                  style={getInput('instagram')}
                  onFocus={() => setFocusedInput('instagram')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="username"
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoLogoFacebook size={13} /> فيسبوك
                </label>
                <input
                  type="text"
                  value={generalForm.facebook}
                  onChange={(e) => setGeneralForm({ ...generalForm, facebook: e.target.value })}
                  style={getInput('facebook')}
                  onFocus={() => setFocusedInput('facebook')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="pagename"
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoLogoWhatsapp size={13} /> تيك توك
                </label>
                <input
                  type="text"
                  value={generalForm.tiktok}
                  onChange={(e) => setGeneralForm({ ...generalForm, tiktok: e.target.value })}
                  style={getInput('tiktok')}
                  onFocus={() => setFocusedInput('tiktok')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="@username"
                />
              </div>
            </div>
          </div>

          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoMap style={{ color: C.accent }} size={16} />
              موقع المطعم على الخريطة
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div>
                <label style={labelStyle}>خط العرض (Latitude)</label>
                <input
                  type="text"
                  value={generalForm.latitude}
                  onChange={(e) => setGeneralForm({ ...generalForm, latitude: e.target.value })}
                  style={getInput('lat')}
                  onFocus={() => setFocusedInput('lat')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="33.5138"
                />
              </div>
              <div>
                <label style={labelStyle}>خط الطول (Longitude)</label>
                <input
                  type="text"
                  value={generalForm.longitude}
                  onChange={(e) => setGeneralForm({ ...generalForm, longitude: e.target.value })}
                  style={getInput('lng')}
                  onFocus={() => setFocusedInput('lng')}
                  onBlur={() => setFocusedInput(null)}
                  placeholder="36.2765"
                />
              </div>
            </div>
            <LocationPickerMap
              value={generalForm.latitude && generalForm.longitude ? {
                lat: Number(generalForm.latitude),
                lng: Number(generalForm.longitude),
                address: generalForm.address
              } : null}
              onChange={(location) => setGeneralForm((prev) => ({
                ...prev,
                latitude: String(location.lat),
                longitude: String(location.lng)
              }))}
              fallbackCenter={{ lat: 33.5138, lng: 36.2765 }}
            />
            <p style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>استخدم GPS لتحديد موقعك الحالي أو اضغط على الخريطة واسحب الدبوس، ثم احفظ الإعدادات.</p>
          </div>

          <div style={{ marginTop: 20 }}>
            <LanguageDisplaySettings
              enabledLanguages={generalForm.enabledLanguages}
              defaultLanguage={generalForm.language}
              onChange={(next) => setGeneralForm({
                ...generalForm,
                enabledLanguages: next.enabledLanguages,
                language: next.defaultLanguage,
              })}
              canUseMulti={hasFeature('multi_language')}
              colors={C}
            />
          </div>

          <div style={{ marginTop: 20 }}>
            <CurrencyDisplaySettings
              settings={(restaurant as any)?.currencySettings}
              enabledCurrencies={generalForm.enabledCurrencies}
              defaultCurrency={generalForm.currency}
              onChange={(next) => setGeneralForm({
                ...generalForm,
                enabledCurrencies: next.enabledCurrencies,
                currency: next.defaultCurrency,
              })}
              colors={C}
            />
          </div>

          <div style={{ marginTop: 20 }}>
            <UsdPricingSettings colors={C} />
          </div>

          <div style={{ marginTop: 20 }}>
            <OrderAlertsSettings colors={{ ...C, red: C.red }} />
          </div>

          <button style={saveBtn} onClick={handleSaveGeneral}>
            <IoSave size={16} /> حفظ التغييرات
          </button>
        </div>
      )}

      {/* ==================== التصميم والألوان ==================== */}
      {activeTab === 'design' && (
        <div>
          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoColorPalette style={{ color: C.accent }} />
              تخصيص ألوان المطعم
            </h2>
            
            <PalettePicker
              value={designForm}
              onPick={(colors) => setDesignForm({ ...designForm, ...colors })}
              colors={C}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
              
              {/* اللون الأساسي */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoPricetag size={14} /> اللون الأساسي
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.primaryColor}
                    onChange={(e) => setDesignForm({ ...designForm, primaryColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.primaryColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.primaryColor}
                    onChange={(e) => setDesignForm({ ...designForm, primaryColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#3B82F6"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>يستخدم للأزرار الرئيسية والعناوين البارزة</p>
              </div>

              {/* اللون الثانوي */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoBrush size={14} /> اللون الثانوي
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.secondaryColor}
                    onChange={(e) => setDesignForm({ ...designForm, secondaryColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.secondaryColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.secondaryColor}
                    onChange={(e) => setDesignForm({ ...designForm, secondaryColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#10B981"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>يستخدم للعناصر الثانوية والتفاصيل</p>
              </div>

              {/* لون الخلفية */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoAlbums size={14} /> لون خلفية الصفحة
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.backgroundColor}
                    onChange={(e) => setDesignForm({ ...designForm, backgroundColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.backgroundColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.backgroundColor}
                    onChange={(e) => setDesignForm({ ...designForm, backgroundColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#F4F7F4"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون خلفية الصفحة الرئيسية للمطعم</p>
              </div>

              {/* لون البطاقات */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoAlbums size={14} /> لون البطاقات والقوائم
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.cardColor}
                    onChange={(e) => setDesignForm({ ...designForm, cardColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.cardColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.cardColor}
                    onChange={(e) => setDesignForm({ ...designForm, cardColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#FFFFFF"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون خلفية البطاقات والقوائم الجانبية</p>
              </div>

              {/* لون الأسطح */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoAlbums size={14} /> لون الأسطح والحقول
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.surfaceColor}
                    onChange={(e) => setDesignForm({ ...designForm, surfaceColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.surfaceColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.surfaceColor}
                    onChange={(e) => setDesignForm({ ...designForm, surfaceColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#F1F5F2"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون خلفية الحقول والنماذج</p>
              </div>

              {/* لون النص الرئيسي */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoText size={14} /> لون النص الرئيسي
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.textColor}
                    onChange={(e) => setDesignForm({ ...designForm, textColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.textColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.textColor}
                    onChange={(e) => setDesignForm({ ...designForm, textColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#10231B"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون النصوص الرئيسية والعناوين</p>
              </div>

              {/* لون النص الثانوي */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoText size={14} /> لون النص الثانوي
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.mutedColor}
                    onChange={(e) => setDesignForm({ ...designForm, mutedColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.mutedColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.mutedColor}
                    onChange={(e) => setDesignForm({ ...designForm, mutedColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#5F736A"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون النصوص الثانوية والوصف</p>
              </div>

              {/* لون الأكسن */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoBrush size={14} /> لون الأكسن
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    type="color"
                    value={designForm.accentColor}
                    onChange={(e) => setDesignForm({ ...designForm, accentColor: e.target.value })}
                    style={{ width: 60, height: 50, borderRadius: 10, cursor: 'pointer', background: designForm.accentColor, border: `1px solid ${C.border}` }}
                  />
                  <input
                    type="text"
                    value={designForm.accentColor}
                    onChange={(e) => setDesignForm({ ...designForm, accentColor: e.target.value })}
                    style={{ flex: 1, ...inputStyle }}
                    placeholder="#084835"
                  />
                </div>
                <p style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>لون الإشعارات والتنبيهات والعناصر البارزة</p>
              </div>

              {/* نوع الخط */}
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IoText size={14} /> نوع الخط
                </label>
                <select
                  value={designForm.fontFamily}
                  onChange={(e) => setDesignForm({ ...designForm, fontFamily: e.target.value })}
                  style={getInput('fontFamily')}
                  onFocus={() => setFocusedInput('fontFamily')}
                  onBlur={() => setFocusedInput(null)}
                >
                  <option value="Cairo">Cairo</option>
                  <option value="Tajawal">Tajawal</option>
                  <option value="Almarai">Almarai</option>
                  <option value="Noto Kufi Arabic">Noto Kufi Arabic</option>
                  <option value="Arial">Arial</option>
                  <option value="Roboto">Roboto</option>
                </select>
              </div>
            </div>
          </div>

          {/* معاينة التصميم */}
          <div style={{ 
            ...sectionCard, 
            background: previewColors.bg, 
            color: previewColors.text, 
            fontFamily: designForm.fontFamily,
            border: `1px solid ${tint(previewColors.accent, '40')}`
          }}>
            <h3 style={{ fontWeight: 700, fontSize: 18, marginBottom: 8, color: previewColors.primary }}>
              معاينة التصميم
            </h3>
            <p style={{ fontSize: 14, color: previewColors.muted, marginBottom: 16 }}>
              هذا نص تجريبي لإظهار شكل الخط والألوان التي اخترتها
            </p>
            
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <button style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: previewColors.primary, color: previewColors.bg, cursor: 'pointer', fontWeight: 600 }}>
                زر رئيسي
              </button>
              <button style={{ padding: '10px 20px', borderRadius: 10, border: `1px solid ${previewColors.secondary}`, background: 'transparent', color: previewColors.secondary, cursor: 'pointer' }}>
                زر ثانوي
              </button>
              <button style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: previewColors.accent, color: previewColors.bg, cursor: 'pointer', fontWeight: 600 }}>
                زر أكسن
              </button>
            </div>
            
            <div style={{ marginTop: 16, padding: 16, background: previewColors.card, borderRadius: 12, border: `1px solid ${previewColors.border || C.border}` }}>
              <p style={{ color: previewColors.text, margin: 0 }}>🍕 هذا مثال لبطاقة بهذا اللون</p>
              <p style={{ color: previewColors.muted, fontSize: 12, marginTop: 8 }}>نص ثانوي داخل البطاقة</p>
            </div>

            <div style={{ marginTop: 12, padding: 12, background: previewColors.surf, borderRadius: 10 }}>
              <input
                type="text"
                placeholder="مثال لحقل إدخال"
                style={{ width: '100%', padding: 10, borderRadius: 8, border: `1px solid ${tint(previewColors.accent, '40')}`, background: previewColors.bg, color: previewColors.text }}
                readOnly
              />
            </div>
          </div>

          {/* الشكل بعد اللون: صاحب المطعم يضبط هويته أولاً ثم يرى كيف تُرسم */}
          <div style={{ ...sectionCard, marginTop: 20 }}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
              شكل الواجهة والقوالب
            </h2>
            <p style={{ color: C.muted, fontSize: 12.5, margin: '0 0 20px', lineHeight: 1.9 }}>
              الألوان أعلاه تخصّ هويتك، وهذه تخصّ شكلها: القالب ونماذج البطاقات
              والصفحات واستدارة كل عنصر. المعاينة أدناه بألوان مطعمك نفسها.
            </p>
            <StorefrontDesignPicker
              value={designShape}
              onChange={setDesignShape}
              colors={designForm}
              kind="restaurant"
            />
          </div>

          <button style={saveBtn} onClick={handleSaveDesign}>
            <IoSave size={16} /> حفظ التصميم والألوان
          </button>
        </div>
      )}

      {/* ==================== الصور ==================== */}
      {activeTab === 'images' && (
        // ... (نفس الكود السابق للصور)
        <div>
          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoImage style={{ color: C.accent }} />
              شعار المطعم
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
              {restaurant?.logo && (
                <img
                  src={getImageUrl(restaurant.logo)}
                  alt="Logo"
                  style={{ width: 128, height: 128, objectFit: 'cover', borderRadius: 12, border: `1px solid ${C.border}` }}
                />
              )}
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ border: `2px dashed ${C.border}`, borderRadius: 12, background: C.surf, padding: 20, textAlign: 'center' }}>
                  <p style={{ color: C.muted, fontSize: 13, marginBottom: 12 }}>يفضل صورة مربعة بحجم 200×200 بكسل</p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploading}
                    style={{ color: C.text, fontFamily: 'Cairo, sans-serif', fontSize: 13 }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoImage style={{ color: C.accent }} />
              صورة الغلاف
            </h2>
            {restaurant?.coverImage && (
              <img
                src={getImageUrl(restaurant.coverImage)}
                alt="Cover"
                style={{ width: '100%', height: 200, objectFit: 'cover', borderRadius: 12, border: `1px solid ${C.border}`, marginBottom: 16 }}
              />
            )}
            <div style={{ border: `2px dashed ${C.border}`, borderRadius: 12, background: C.surf, padding: 20, textAlign: 'center' }}>
              <p style={{ color: C.muted, fontSize: 13, marginBottom: 12 }}>يفضل صورة بحجم 1200×400 بكسل</p>
              <input
                type="file"
                accept="image/*"
                onChange={handleCoverUpload}
                disabled={uploading}
                style={{ color: C.text, fontFamily: 'Cairo, sans-serif', fontSize: 13 }}
              />
            </div>
            {uploading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, color: C.accent }}>
                <BusyDots />
                <span style={{ fontSize: 13 }}>جاري رفع الصورة...</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== أوقات العمل ==================== */}
      {activeTab === 'hours' && (
        // ... (نفس الكود السابق لأوقات العمل)
        <div>
          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoTimer style={{ color: C.accent }} />
              أوقات العمل
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {days.map(({ key, name }) => {
                const dayData = openingHours[key] || defaultHours;
                const isOpen = !dayData.closed;
                return (
                  <div key={key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 16px', background: C.surf, borderRadius: 10, border: `1px solid ${C.border}` }}>
                    <span style={{ color: C.text, fontWeight: 600, width: 64, fontSize: 14 }}>{name}</span>

                    <button
                      onClick={() => handleDayChange(key, 'closed', isOpen)}
                      style={{
                        width: 44,
                        height: 24,
                        borderRadius: 12,
                        border: 'none',
                        cursor: 'pointer',
                        background: isOpen ? C.accent : 'rgba(255,255,255,0.15)',
                        position: 'relative',
                        transition: 'background 0.2s',
                        flexShrink: 0,
                      }}
                    >
                      <span style={{
                        position: 'absolute',
                        top: 3,
                        right: isOpen ? 3 : undefined,
                        left: isOpen ? undefined : 3,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: 'rgb(var(--c-card))',
                        transition: 'all 0.2s',
                      }} />
                    </button>
                    <span style={{ color: isOpen ? C.accent : C.muted, fontSize: 13, minWidth: 40 }}>{isOpen ? 'مفتوح' : 'مغلق'}</span>

                    {isOpen && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="time"
                          value={dayData.open}
                          onChange={(e) => handleDayChange(key, 'open', e.target.value)}
                          style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: 13 }}
                        />
                        <span style={{ color: C.muted, fontSize: 13 }}>إلى</span>
                        <input
                          type="time"
                          value={dayData.close}
                          onChange={(e) => handleDayChange(key, 'close', e.target.value)}
                          style={{ ...inputStyle, width: 'auto', padding: '6px 10px', fontSize: 13 }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <button style={saveBtn} onClick={handleSaveHours}>
            <IoSave size={16} /> حفظ أوقات العمل
          </button>
        </div>
      )}

      {/* ==================== التوصيل ==================== */}
      {activeTab === 'delivery' && (
        // ... (نفس الكود السابق للتوصيل)
        <div>
          <div style={{ ...sectionCard, background: `rgba(var(--c-accent), 0.07)`, border: `1px solid rgba(var(--c-accent), 0.25)`, marginBottom: 16 }}>
            <p style={{ color: C.text, fontSize: 13, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <IoWarning style={{ color: C.accent, flexShrink: 0, marginTop: 1 }} />
              قم بتعيين أسعار التوصيل حسب المسافة. سيتم حساب سعر التوصيل تلقائياً بناءً على موقع العميل.
            </p>
          </div>

          <div style={sectionCard}>
            <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoCar style={{ color: C.accent }} />
              إعدادات خدمة التوصيل
            </h2>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, padding: '12px 16px', background: C.surf, borderRadius: 10, border: `1px solid ${C.border}` }}>
              <button
                onClick={() => setDeliverySettings({ ...deliverySettings, enableDelivery: !deliverySettings.enableDelivery })}
                style={{
                  width: 48, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
                  background: deliverySettings.enableDelivery ? C.accent : 'rgba(255,255,255,0.15)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
              >
                <span style={{
                  position: 'absolute', top: 3,
                  right: deliverySettings.enableDelivery ? 3 : undefined,
                  left: deliverySettings.enableDelivery ? undefined : 3,
                  width: 20, height: 20, borderRadius: '50%', background: 'rgb(var(--c-card))', transition: 'all 0.2s',
                }} />
              </button>
              <span style={{ color: C.text, fontWeight: 600, fontSize: 14 }}>تفعيل خدمة التوصيل</span>
            </div>

            <div style={{ marginBottom: 20, padding: '14px 16px', background: C.surf, borderRadius: 10, border: `1px solid ${C.border}` }}>
              <p style={{ color: C.text, fontWeight: 600, fontSize: 14, marginBottom: 10 }}>جهة تنفيذ التوصيل</p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontSize: 13, marginBottom: 8 }}>
                <input type="radio" name="restaurant-delivery-provider" checked={deliverySettings.deliveryProvider !== 'platform'} onChange={() => setDeliverySettings({ ...deliverySettings, deliveryProvider: 'business' })} />
                سائقو المطعم، ثم التحويل تلقائياً للمنصة عند عدم توفرهم
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontSize: 13 }}>
                <input type="radio" name="restaurant-delivery-provider" checked={deliverySettings.deliveryProvider === 'platform'} onChange={() => setDeliverySettings({ ...deliverySettings, deliveryProvider: 'platform' })} />
                توصيل المنصة لكل الطلبات
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoCash size={13} /> سعر التوصيل الأساسي (ل.س)
                </label>
                <input
                  type="number"
                  value={deliverySettings.baseFee}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, baseFee: Number(e.target.value) })}
                  style={getInput('baseFee')}
                  min={0} step={0.5}
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoCar size={13} /> سعر الكيلومتر الإضافي (ل.س/كم)
                </label>
                <input
                  type="number"
                  value={deliverySettings.feePerKm}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, feePerKm: Number(e.target.value) })}
                  style={getInput('feePerKm')}
                  min={0} step={0.5}
                />
              </div>
              <div>
                <label style={labelStyle}>الحد الأدنى للمسافة (كم)</label>
                <input
                  type="number"
                  value={deliverySettings.minDistance}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, minDistance: Number(e.target.value) })}
                  style={getInput('minDist')}
                  min={0} step={0.5}
                />
              </div>
              <div>
                <label style={labelStyle}>أقصى مسافة للتوصيل (كم)</label>
                <input
                  type="number"
                  value={deliverySettings.maxDistance}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, maxDistance: Number(e.target.value) })}
                  style={getInput('maxDist')}
                  min={0} step={0.5}
                />
              </div>
              <div>
                <label style={labelStyle}>توصيل مجاني للطلبات فوق (ل.س)</label>
                <input
                  type="number"
                  value={deliverySettings.freeDeliveryAbove}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, freeDeliveryAbove: Number(e.target.value) })}
                  style={getInput('freeDel')}
                  min={0}
                />
              </div>
              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IoTime size={13} /> الوقت التقديري للتوصيل (دقيقة)
                </label>
                <input
                  type="number"
                  value={deliverySettings.estimatedTime}
                  onChange={(e) => setDeliverySettings({ ...deliverySettings, estimatedTime: Number(e.target.value) })}
                  style={getInput('estTime')}
                  min={15} step={5}
                />
              </div>
            </div>
          </div>

          <div style={{ ...sectionCard, background: C.surfL }}>
            <h3 style={{ color: C.text, fontSize: 15, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IoCalculator size={16} style={{ color: C.accent }} />
              مثال لحساب سعر التوصيل (لمسافة 5 كم)
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              <p style={{ color: C.muted }}>• السعر الأساسي: <span style={{ color: C.text, fontWeight: 600 }}>{deliverySettings.baseFee} ل.س</span></p>
              <p style={{ color: C.muted }}>• المسافة الأساسية: <span style={{ color: C.text, fontWeight: 600 }}>{deliverySettings.minDistance} كم</span></p>
              <p style={{ color: C.muted }}>• المسافة الإضافية: <span style={{ color: C.text, fontWeight: 600 }}>{Math.max(0, 5 - deliverySettings.minDistance)} كم</span></p>
              <p style={{ color: C.muted }}>• تكلفة المسافة الإضافية: <span style={{ color: C.text, fontWeight: 600 }}>{Math.max(0, 5 - deliverySettings.minDistance) * deliverySettings.feePerKm} ل.س</span></p>
              <div style={{ paddingTop: 8, borderTop: `1px solid ${C.border}`, marginTop: 4 }}>
                <p style={{ color: C.accent, fontWeight: 700, fontSize: 15 }}>
                  إجمالي سعر التوصيل: {calculateExampleFee()} ل.س
                </p>
              </div>
            </div>
          </div>

          <button style={saveBtn} onClick={handleSaveDeliverySettings}>
            <IoSave size={16} /> حفظ إعدادات التوصيل
          </button>
        </div>
      )}

      {/* ==================== SEO والدومين ==================== */}
      {activeTab === 'payment' && (
        <>
        <ShamCashSettingsTab
          value={paymentSettings}
          onSave={handleSavePayment}
          saving={savingPayment}
          colors={C}
        />
        {/* واتساب بعد الطلب، المعاينة، هدايا المغتربين — يحفظ نفسه بنفسه */}
        <CheckoutOptionsSettings colors={C} />
        <LoyaltySettings colors={C} />
        </>
      )}

      {activeTab === 'seo' && (
        <div>
          {/* إعدادات البحث لهذا المطعم وحده — كان التبويب يرسل «metaTitle» و
              «metaDescription» إلى حقلين لا وجود لهما، فيُحفظ ولا يتغيّر شيء */}
          <SeoSettingsPanel
            value={(restaurant as any)?.seoSettings}
            business={{
              type: 'restaurant',
              id: restaurant?.id,
              name: restaurant?.name || '',
              description: restaurant?.description,
              logo: restaurant?.logo,
              coverImage: restaurant?.coverImage,
              url: publicStorefrontUrl(restaurant)
            }}
            onSave={handleSaveSeo}
            saving={savingSeo}
            canEdit={true}
            colors={C}
          />
          <TrackingSettingsPanel
            value={(restaurant as any)?.trackingSettings}
            onSave={handleSaveTracking}
            saving={savingTracking}
            canEdit={true}
            entitled={permissions.canViewAnalytics || isSuperAdmin}
            colors={C}
          />
          {/* الظهور في «سوق شام ستورز» — من باب الوصول إلى الزبائن كمحرّكات البحث */}
          <SouqListingPanel canEdit={true} colors={C} />

          {/* إدارة الروابط والنطاق المخصص — تتحقق فعلياً من DNS */}
          <DomainManager
            hasCustomDomainFeature={permissions.checkPermission('customDomain') || isSuperAdmin}
            canEdit={true}
            onChanged={() => window.location.reload()}
          />
        </div>
      )}


      {activeTab === 'branches' && (
  <div>
    {/* معلومات الفرع الحالي */}
    <div style={sectionCard}>
      <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
        <IoRestaurant style={{ color: C.accent }} /> الفرع الحالي (الرئيسي)
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
          <div style={{ color: C.muted, fontSize: 12 }}>اسم الفرع</div>
          <div style={{ color: C.text, fontWeight: 700, marginTop: 6 }}>{restaurant?.name || '-'}</div>
          <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>{restaurant?.branchLabel || restaurant?.subdomain || restaurant?.slug || '-'}</div>
        </div>
        <div style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
          <div style={{ color: C.muted, fontSize: 12 }}>الفروع المرتبطة</div>
          <div style={{ color: C.text, fontWeight: 700, marginTop: 6 }}>{linkedBranches.length}</div>
        </div>
      </div>
    </div>

    {/* قائمة الفروع المرتبطة */}
    <div style={sectionCard}>
      <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
        <IoGitBranch style={{ color: C.accent }} /> الفروع المرتبطة بحسابك
      </h2>
      <p style={{ color: C.muted, fontSize: 13, marginBottom: 16 }}>يمكنك إنشاء فروع إضافية لنفس المطعم.</p>

      {linkedBranches.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {linkedBranches.map((branch: any) => (
            <div key={branch.id} style={{ background: C.surf, border: `1px solid ${branch.isActive ? C.accent : C.border}`, borderRadius: 16, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ color: C.text, fontSize: 16, fontWeight: 700 }}>{branch.name}</h3>
                  <code style={{ color: C.accent, fontSize: 12, display: 'block', marginTop: 4 }}>{branch.linkLabel}</code>
                </div>
                <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 10, fontWeight: 600, background: branch.isActive ? tint(C.accent, '20') : tint(C.red, '20'), color: branch.isActive ? C.accent : C.red }}>
                  {branch.isActive ? '✅ نشط' : '⛔ غير نشط'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ textAlign: 'center', padding: '32px', background: C.surf, borderRadius: 16 }}>
          <p style={{ color: C.muted }}>لا توجد فروع إضافية. يمكنك إنشاء فرع جديد أدناه.</p>
        </div>
      )}
    </div>

    {/* إنشاء فرع جديد */}
    <div style={sectionCard}>
      <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
        <IoAdd style={{ color: C.accent }} /> إضافة فرع جديد
      </h2>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 16 }}>
        <div>
          <label style={labelStyle}>اسم الفرع *</label>
          <input type="text" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} style={inputStyle} placeholder="مثال: فرع الرياض" />
        </div>
        <div>
          <label style={labelStyle}>البريد الإلكتروني *</label>
          <input type="email" value={branchForm.email} onChange={(e) => setBranchForm({ ...branchForm, email: e.target.value })} style={inputStyle} placeholder="branch@example.com" />
        </div>
        <div>
          <label style={labelStyle}>رقم الهاتف</label>
          <input type="tel" value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} style={inputStyle} placeholder="05XXXXXXXX" />
        </div>
      </div>

      <div style={{ background: tint(C.accent, '10'), borderRadius: 12, padding: 12, marginBottom: 16 }}>
        <p style={{ color: C.muted, fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <IoWarning size={16} style={{ color: C.accent }} />
          سيتم إنشاء حساب دخول لهذا الفرع باستخدام البريد الإلكتروني وكلمة المرور. سيتم إنشاء كلمة مرور عشوائية وسيتم إرسالها إلى البريد الإلكتروني.
        </p>
      </div>

      <button
        onClick={handleCreateBranch}
        disabled={creatingBranch}
        style={{ ...saveBtn, width: '100%', justifyContent: 'center', opacity: creatingBranch ? 0.7 : 1, cursor: creatingBranch ? 'not-allowed' : 'pointer' }}
      >
        {creatingBranch ? <><BusyDots /> جاري إنشاء الفرع...</> : <><IoAdd size={18} /> إنشاء فرع جديد</>}
      </button>
    </div>

    {/* إعدادات عرض جميع أطباق الفروع */}
    <div style={sectionCard}>
      <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
        <IoGlobe style={{ color: C.accent }} /> عرض أطباق جميع الفروع
      </h2>
      <p style={{ color: C.muted, fontSize: 13, marginBottom: 16 }}>
        عند تفعيل هذا الخيار، سيتم عرض أطباق جميع فروعك في الصفحة الرئيسية للمطعم (الفرع الرئيسي).
      </p>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
          <span style={{ color: C.text }}>تفعيل عرض جميع الأطباق</span>
          <div style={{ position: 'relative' }}>
            <input
              type="checkbox"
              checked={restaurant?.showAllBranchesMenuItems || false}
              onChange={async (e) => {
                try {
                  await api.patch(`/restaurants/branches/show-all-menu-items`, { showAllBranchesMenuItems: e.target.checked });
                  await refresh();
                  toast.success(e.target.checked ? 'تم تفعيل عرض أطباق جميع الفروع' : 'تم تعطيل عرض أطباق جميع الفروع');
                } catch (error) {
                  toast.error('فشل تحديث الإعداد');
                }
              }}
              style={{ width: 44, height: 22, appearance: 'none', background: restaurant?.showAllBranchesMenuItems ? C.accent : C.muted, borderRadius: 22, cursor: 'pointer', transition: '0.2s' }}
            />
            <span style={{ position: 'absolute', top: 2, right: restaurant?.showAllBranchesMenuItems ? 24 : 2, width: 18, height: 18, background: 'rgb(var(--c-card))', borderRadius: '50%', transition: '0.2s' }} />
          </div>
        </label>
      </div>
    </div>
  </div>
)}

      <div style={sectionCard}>
        <h2 style={{ color: C.text, fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          <IoGitBranch style={{ color: C.accent }} />
          الفروع المرتبطة
        </h2>
        <p style={{ color: C.muted, fontSize: 13, marginBottom: 16 }}>
          هنا ترى الفروع المرتبطة بنفس الحساب، ويمكنك إضافة فرع جديد إذا كانت الخطة تسمح بذلك.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
          <div style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
            <div style={{ color: C.muted, fontSize: 12 }}>الفرع الحالي</div>
            <div style={{ color: C.text, fontWeight: 700, marginTop: 6 }}>{restaurant?.name || '-'}</div>
            <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>{restaurant?.branchLabel || restaurant?.subdomain || restaurant?.slug || '-'}</div>
          </div>
          <div style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
            <div style={{ color: C.muted, fontSize: 12 }}>الفروع المرتبطة</div>
            <div style={{ color: C.text, fontWeight: 700, marginTop: 6 }}>{linkedBranches.length}</div>
            <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>فروع إضافية تحت نفس المالك</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
          {linkedBranches.length > 0 ? linkedBranches.map((branch) => (
            <div key={branch.id} style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
              <div style={{ color: C.text, fontWeight: 700 }}>{branch.name}</div>
              <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>{branch.linkLabel}</div>
              <div style={{ color: branch.isActive ? C.accent : C.red, fontSize: 12, marginTop: 8 }}>{branch.isActive ? 'نشط' : 'غير نشط'}</div>
            </div>
          )) : (
            <div style={{ color: C.muted, fontSize: 13 }}>لا توجد فروع إضافية مرتبطة حتى الآن.</div>
          )}
        </div>

        <div style={{ background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
          <h3 style={{ color: C.text, fontSize: 14, fontWeight: 700, marginBottom: 12 }}>إضافة فرع جديد</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div>
              <label style={labelStyle}>اسم الفرع</label>
              <input value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} style={getInput('branchName')} />
            </div>
            <div>
              <label style={labelStyle}>البريد الإلكتروني</label>
              <input value={branchForm.email} onChange={(e) => setBranchForm({ ...branchForm, email: e.target.value })} style={getInput('branchEmail')} />
            </div>
            <div>
              <label style={labelStyle}>الهاتف</label>
              <input value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} style={getInput('branchPhone')} />
            </div>
          </div>
          <button
            onClick={handleCreateBranch}
            disabled={creatingBranch}
            style={{ ...saveBtn, marginTop: 14, opacity: creatingBranch ? 0.7 : 1, cursor: creatingBranch ? 'wait' : 'pointer' }}
          >
            <IoAdd size={16} /> {creatingBranch ? 'جاري الإنشاء...' : 'إنشاء فرع جديد'}
          </button>
        </div>
      </div>

    </div>
  );
};

export default SettingsPage;
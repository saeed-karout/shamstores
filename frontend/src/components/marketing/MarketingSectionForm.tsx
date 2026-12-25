// frontend/src/components/marketing/MarketingSectionForm.tsx

import React, { useState, useEffect, useRef } from 'react';
import {
  IoClose,
  IoImage,
  IoLink,
  IoCalendar,
  IoSave,
  IoMegaphone,
  IoImageOutline,
  IoPricetagOutline,
  IoCloudUpload,
  IoTrash,
  IoCloudDone,
  IoWarning,
} from 'react-icons/io5';
import { MarketingSection, MarketingSectionType } from '../../types/marketing';
import { uploadService } from '../../services/api/upload.service';
import { useTheme } from '@/context/ThemeContext';
import toast from 'react-hot-toast';
import { BusyDots } from '@/components/common/Skeleton';
import api from '@/services/api';
import { CouponRecord, couponStatus } from '@/utils/coupons';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  initialData?: MarketingSection;
  businessType: 'restaurant' | 'store';
  businessId: string;
  isAdminOnly?: boolean;
  allowedSectionType?: MarketingSectionType;
}

const sectionTypes: { value: MarketingSectionType; label: string; icon: JSX.Element }[] = [
  { value: 'announcement', label: '📢 إعلان', icon: <IoMegaphone className="w-4 h-4" /> },
  { value: 'banner', label: '🎨 بانر', icon: <IoImageOutline className="w-4 h-4" /> },
  { value: 'offer', label: '🏷️ عرض', icon: <IoPricetagOutline className="w-4 h-4" /> },
  { value: 'popup', label: '🪟 نافذة منبثقة', icon: <IoMegaphone className="w-4 h-4" /> }
];

const POPUP_DEFAULTS = { couponCode: '', ctaLabel: '', ctaLabelEn: '', showEvery: 'visit', delaySeconds: 3 };

const MarketingSectionForm: React.FC<Props> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  businessType,
  businessId,
  allowedSectionType
}) => {
  const [loading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const theme = useTheme();
  
  // ✅ ألوان المودال باستخدام ThemeContext
  const colors = {
    bg: theme.backgroundColor || 'rgb(var(--c-bg))',
    card: theme.cardBgColor || 'rgb(var(--c-card))',
    surf: theme.surfaceColor || 'rgb(var(--c-surf))',
    accent: theme.primaryColor || 'rgb(var(--c-blue))',
    text: theme.textColor || 'rgb(var(--c-text))',
    muted: theme.mutedColor || 'rgb(var(--c-muted))',
    border: `rgba(var(--c-accent), 0.15)`,
    red: 'rgb(var(--c-red))',
    blue: 'rgb(var(--c-blue))',
  };
  
  const [formData, setFormData] = useState({
    sectionType: (allowedSectionType || 'announcement') as MarketingSectionType,
    title: '',
    titleEn: '',
    description: '',
    descriptionEn: '',
    imageUrl: '',
    linkUrl: '',
    isActive: true,
    sortOrder: 0,
    startAt: '',
    endAt: '',
    ...POPUP_DEFAULTS
  });
  const isPopup = formData.sectionType === 'popup';
  const [coupons, setCoupons] = useState<CouponRecord[] | null>(null);

  // كوبونات النشاط لقائمة الاختيار — تُجلب حين تُفتح نافذةٌ من نوع «منبثقة» فقط
  useEffect(() => {
    if (!isOpen || !isPopup || coupons) return;
    api
      .get<CouponRecord[]>(businessType === 'store' ? '/store/coupons' : '/coupons')
      .then((data: any) => setCoupons(Array.isArray(data) ? data : data?.coupons || []))
      .catch(() => setCoupons([]));
  }, [isOpen, isPopup, coupons, businessType]);

  useEffect(() => {
    if (initialData) {
      setFormData({
        sectionType: initialData.sectionType,
        title: initialData.title || '',
        titleEn: initialData.titleEn || '',
        description: initialData.description || '',
        descriptionEn: initialData.descriptionEn || '',
        imageUrl: initialData.imageUrl || '',
        linkUrl: initialData.linkUrl || '',
        isActive: initialData.isActive,
        sortOrder: initialData.sortOrder,
        startAt: initialData.startAt ? initialData.startAt.split('T')[0] : '',
        endAt: initialData.endAt ? initialData.endAt.split('T')[0] : '',
        couponCode: initialData.couponCode || '',
        ctaLabel: initialData.ctaLabel || '',
        ctaLabelEn: initialData.ctaLabelEn || '',
        showEvery: initialData.showEvery || 'visit',
        delaySeconds: initialData.delaySeconds ?? 3
      });
      setImagePreview(initialData.imageUrl);
    } else {
      setFormData({
        sectionType: allowedSectionType || 'announcement',
        title: '',
        titleEn: '',
        description: '',
        descriptionEn: '',
        imageUrl: '',
        linkUrl: '',
        isActive: true,
        sortOrder: 0,
        startAt: '',
        endAt: '',
        ...POPUP_DEFAULTS
      });
      setImagePreview(null);
    }
    setImageError(null);
  }, [initialData, allowedSectionType]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value
    }));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setImageError('حجم الصورة يجب أن لا يتجاوز 5 ميجابايت');
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      setImageError('نوع الملف غير مدعوم. يرجى رفع صورة من نوع JPG, PNG, أو WEBP');
      return;
    }

    setUploadingImage(true);
    setImageError(null);

    const reader = new FileReader();
    reader.onloadend = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    try {
      const uploadType = businessType === 'restaurant' ? 'restaurant' : 'store';
      // الوسيط الثاني كائن خيارات لا سلسلة: تمريرها نصاً كان يجعل type
      // undefined فتهبط الصورة في misc/ بدل مجلد النشاط.
      const response = await uploadService.uploadImage(file, {
        type: uploadType === 'restaurant' ? 'restaurants' : 'stores',
        id: businessId,
        subType: 'gallery'
      });
      
      if (response && response.imageUrl) {
        setFormData(prev => ({ ...prev, imageUrl: response.imageUrl }));
        toast.success('تم رفع الصورة بنجاح');
      } else {
        throw new Error('فشل رفع الصورة');
      }
    } catch (error) {
      console.error('Error uploading image:', error);
      setImageError('حدث خطأ في رفع الصورة. يرجى المحاولة مرة أخرى.');
      setImagePreview(null);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = () => {
    setFormData(prev => ({ ...prev, imageUrl: '' }));
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // صورة النافذة المنبثقة اختيارية: عنوانٌ وكوبون يكفيان
    if (!isPopup && !formData.imageUrl && !initialData?.imageUrl) {
      toast.error('الرجاء رفع صورة للعنصر التسويقي');
      return;
    }
    if (isPopup && !formData.title.trim() && !formData.description.trim()) {
      toast.error('اكتب عنواناً للنافذة — هو أوّل ما يقرؤه الزبون');
      return;
    }

    setLoading(true);
    try {
      const { couponCode, ctaLabel, ctaLabelEn, showEvery, delaySeconds, ...base } = formData;
      const payload = {
        ...base,
        startAt: base.startAt || null,
        endAt: base.endAt || null,
        sortOrder: Number(base.sortOrder),
        ...(isPopup ? { couponCode: couponCode || null, ctaLabel, ctaLabelEn, showEvery, delaySeconds: Number(delaySeconds) } : {})
      };
      await onSubmit(payload);
      onClose();
    } catch (error) {
      console.error('Error submitting form:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  // ✅ Styles مخصصة باستخدام ألوان ThemeContext
  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 1300, // فوق الشريط الجانبي للّوحة
    overflowY: 'auto'
  };

  const backdropStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.75)',
    transition: 'opacity 0.2s'
  };

  const modalStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    padding: '1rem',
    position: 'relative',
    zIndex: 1301
  };

  const containerStyle: React.CSSProperties = {
    background: colors.card,
    borderRadius: '1rem',
    width: '100%',
    maxWidth: '50rem',
    // dvh: على الجوال يأكل شريط المتصفّح من 95vh فيختفي زرّ الحفظ تحته
    maxHeight: 'calc(100dvh - 2rem)',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
    border: `1px solid ${colors.border}`
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1.25rem 1.5rem',
    borderBottom: `1px solid ${colors.border}`
  };

  const titleStyle: React.CSSProperties = {
    fontSize: '1.25rem',
    fontWeight: 700,
    color: colors.text,
    margin: 0
  };

  const closeBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    color: colors.muted,
    cursor: 'pointer',
    padding: '0.25rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '0.5rem',
    transition: 'all 0.2s'
  };

  const bodyStyle: React.CSSProperties = {
    padding: '1.5rem',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    WebkitOverflowScrolling: 'touch',
    flex: 1,
    minHeight: 0
  };

  /**
   * ⚠️ النموذج هو الابن الوحيد للحاوية، فإن لم يكن عموداً مرناً بارتفاعٍ
   * محدود لا يعرف الجسم حدّه: يطول النموذج خارج `maxHeight` فتقصّه الحاوية
   * (`overflow: hidden`) بلا تمرير — وعلى الجوال يختفي باقي الحقول وزرّ الإضافة.
   */
  const formStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0
  };

  const footerStyle: React.CSSProperties = {
    padding: '1rem 1.5rem',
    borderTop: `1px solid ${colors.border}`,
    display: 'flex',
    gap: '0.75rem',
    justifyContent: 'flex-end',
    background: colors.surf
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '0.875rem',
    fontWeight: 500,
    color: colors.muted,
    marginBottom: '0.5rem'
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '0.5rem 0.75rem',
    background: colors.surf,
    border: `1px solid ${colors.border}`,
    borderRadius: '0.5rem',
    color: colors.text,
    fontSize: '0.875rem',
    outline: 'none',
    transition: 'all 0.2s'
  };

  const textareaStyle: React.CSSProperties = {
    ...inputStyle,
    resize: 'vertical'
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: 'pointer'
  };

  const uploadAreaStyle: React.CSSProperties = {
    marginTop: '0.25rem',
    display: 'flex',
    justifyContent: 'center',
    padding: '1.25rem 1.5rem',
    border: `2px dashed ${colors.border}`,
    borderRadius: '0.5rem',
    transition: 'all 0.2s',
    background: colors.surf
  };

  const uploadContentStyle: React.CSSProperties = {
    textAlign: 'center'
  };

  const uploadIconStyle: React.CSSProperties = {
    width: '3rem',
    height: '3rem',
    margin: '0 auto',
    color: colors.muted
  };

  const uploadTextStyle: React.CSSProperties = {
    color: colors.muted,
    fontSize: '0.875rem'
  };

  const uploadLinkStyle: React.CSSProperties = {
    color: colors.accent,
    cursor: 'pointer',
    fontWeight: 500,
    background: 'transparent',
    border: 'none',
    padding: 0,
    fontSize: '0.875rem'
  };

  const previewContainerStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%'
  };

  const previewImageStyle: React.CSSProperties = {
    width: '100%',
    height: '12rem',
    objectFit: 'cover',
    borderRadius: '0.5rem'
  };

  const removeBtnStyle: React.CSSProperties = {
    position: 'absolute',
    top: '0.5rem',
    right: '0.5rem',
    padding: '0.25rem',
    background: colors.red,
    color: '#fff',
    border: 'none',
    borderRadius: '9999px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s'
  };

  const checkboxContainerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem'
  };

  const checkboxStyle: React.CSSProperties = {
    width: '1rem',
    height: '1rem',
    accentColor: colors.accent
  };

  const checkboxLabelStyle: React.CSSProperties = {
    color: colors.text,
    fontSize: '0.875rem'
  };

  const errorStyle: React.CSSProperties = {
    marginTop: '0.5rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    color: colors.red,
    fontSize: '0.75rem'
  };



  const cancelBtnStyle: React.CSSProperties = {
    padding: '0.5rem 1rem',
    background: 'transparent',
    color: colors.muted,
    border: `1px solid ${colors.border}`,
    borderRadius: '0.5rem',
    cursor: 'pointer',
    transition: 'all 0.2s'
  };

  const submitBtnStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.5rem 1rem',
    background: colors.accent,
    color: colors.bg,
    border: 'none',
    borderRadius: '0.5rem',
    cursor: loading || uploadingImage ? 'not-allowed' : 'pointer',
    opacity: loading || uploadingImage ? 0.6 : 1,
    transition: 'all 0.2s'
  };

  return (
    <div style={overlayStyle}>
      <div style={backdropStyle} onClick={onClose} />
      <div style={modalStyle}>
        <div style={containerStyle}>
          <form onSubmit={handleSubmit} style={formStyle}>
            <div style={headerStyle}>
              <h3 style={titleStyle}>
                {initialData ? 'تعديل العنصر التسويقي' : 'إضافة عنصر تسويقي جديد'}
              </h3>
              <button type="button" onClick={onClose} style={closeBtnStyle} aria-label="إغلاق">
                <IoClose size={20} />
              </button>
            </div>

            <div style={bodyStyle}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Section Type */}
                {!allowedSectionType && (
                  <div>
                    <label style={labelStyle}>نوع القسم *</label>
                    <select
                      name="sectionType"
                      value={formData.sectionType}
                      onChange={handleChange}
                      style={selectStyle}
                      required
                    >
                      {sectionTypes.map(type => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Image Upload */}
                <div>
                  <label style={labelStyle}>
                    <IoImage style={{ display: 'inline', marginLeft: '0.25rem' }} size={14} />
                    {isPopup ? 'الصورة (اختيارية)' : 'الصورة *'}
                  </label>
                  
                  <div style={uploadAreaStyle}>
                    {imagePreview ? (
                      <div style={previewContainerStyle}>
                        <img src={imagePreview} alt="Preview" style={previewImageStyle} />
                        <button type="button" onClick={handleRemoveImage} style={removeBtnStyle} aria-label="حذف الصورة">
                          <IoTrash size={14} />
                        </button>
                      </div>
                    ) : (
                      <div style={uploadContentStyle}>
                        <IoCloudUpload style={uploadIconStyle} />
                        <div style={uploadTextStyle}>
                          <label htmlFor="image-upload" style={{ cursor: 'pointer' }}>
                            <span style={uploadLinkStyle}>رفع صورة</span>
                            <input
                              id="image-upload"
                              name="image-upload"
                              type="file"
                              ref={fileInputRef}
                              style={{ display: 'none' }}
                              accept="image/jpeg,image/png,image/webp,image/jpg"
                              onChange={handleImageUpload}
                              disabled={uploadingImage}
                            />
                          </label>
                          <span> أو اسحب وأفلت</span>
                        </div>
                        <p style={{ fontSize: '0.75rem', color: colors.muted, marginTop: '0.5rem' }}>
                          PNG, JPG, WEBP حتى 5MB
                        </p>
                      </div>
                    )}
                  </div>
                  
                  {uploadingImage && (
                    <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.accent }}>
                      <BusyDots style={{ color: colors.accent }} />
                      <span style={{ fontSize: '0.75rem' }}>جاري رفع الصورة...</span>
                    </div>
                  )}
                  
                  {imageError && (
                    <div style={errorStyle}>
                      <IoWarning size={14} />
                      <span>{imageError}</span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={labelStyle}>العنوان (عربي)</label>
                    <input
                      type="text"
                      name="title"
                      value={formData.title}
                      onChange={handleChange}
                      style={inputStyle}
                      placeholder="أدخل العنوان بالعربية"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>العنوان (English)</label>
                    <input
                      type="text"
                      name="titleEn"
                      value={formData.titleEn}
                      onChange={handleChange}
                      style={inputStyle}
                      placeholder="Enter title in English"
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={labelStyle}>الوصف (عربي)</label>
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                      rows={3}
                      style={textareaStyle}
                      placeholder="أدخل الوصف بالعربية"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>الوصف (English)</label>
                    <textarea
                      name="descriptionEn"
                      value={formData.descriptionEn}
                      onChange={handleChange}
                      rows={3}
                      style={textareaStyle}
                      placeholder="Enter description in English"
                    />
                  </div>
                </div>

                {isPopup && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem', borderRadius: '0.75rem', background: colors.surf, border: `1px solid ${colors.border}` }}>
                    <div>
                      <label style={labelStyle}>
                        <IoPricetagOutline style={{ display: 'inline', marginLeft: '0.25rem' }} size={14} />
                        كوبون العرض
                      </label>
                      <select name="couponCode" value={formData.couponCode} onChange={handleChange} style={selectStyle}>
                        <option value="">بلا كوبون — إعلان فقط</option>
                        {(coupons || [])
                          .filter((c) => couponStatus(c) === 'active' || c.code === formData.couponCode)
                          .map((c) => (
                            <option key={c.id} value={c.code}>
                              {c.code} — {c.discountType === 'percentage' ? `${c.discountValue}%` : c.discountValue}
                            </option>
                          ))}
                      </select>
                      <p style={{ fontSize: '0.75rem', color: colors.muted, marginTop: '0.25rem' }}>
                        {coupons === null
                          ? 'جاري تحميل كوبوناتك…'
                          : coupons.length === 0
                            ? 'لا كوبونات لديك بعد — أنشئ واحداً من صفحة الكوبونات ثم اختره هنا.'
                            : businessType === 'store'
                              ? 'زرّ «طبّق» يضع الكود في سلّة الزبون تلقائياً. وتختفي النافذة وحدها إن انتهى الكوبون.'
                              : 'زرّ النافذة ينسخ الكود للزبون. وتختفي النافذة وحدها إن انتهى الكوبون.'}
                      </p>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                      <div>
                        <label style={labelStyle}>نص الزر (عربي)</label>
                        <input type="text" name="ctaLabel" value={formData.ctaLabel} onChange={handleChange} style={inputStyle} maxLength={60} placeholder={formData.couponCode ? 'طبّق الخصم' : 'تسوّق الآن'} />
                      </div>
                      <div>
                        <label style={labelStyle}>نص الزر (English)</label>
                        <input type="text" name="ctaLabelEn" value={formData.ctaLabelEn} onChange={handleChange} style={inputStyle} maxLength={60} placeholder={formData.couponCode ? 'Apply discount' : 'Shop now'} dir="ltr" />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                      <div>
                        <label style={labelStyle}>متى تظهر للزبون نفسه؟</label>
                        <select name="showEvery" value={formData.showEvery} onChange={handleChange} style={selectStyle}>
                          <option value="visit">مرّة في كل زيارة</option>
                          <option value="day">مرّة في اليوم</option>
                          <option value="once">مرّة واحدة فقط</option>
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>تظهر بعد (ثوانٍ)</label>
                        <input type="number" name="delaySeconds" value={formData.delaySeconds} onChange={handleChange} style={inputStyle} min={0} max={60} />
                      </div>
                    </div>
                    <p style={{ fontSize: '0.75rem', color: colors.muted, margin: 0 }}>
                      يرى الزبون زرّين: زرّ العرض و«تخطٍّ». تُعرض نافذةٌ واحدة فقط في كل مرّة — الأعلى ترتيباً.
                    </p>
                  </div>
                )}

                <div>
                  <label style={labelStyle}>
                    <IoLink style={{ display: 'inline', marginLeft: '0.25rem' }} size={14} />
                    رابط الوجهة
                  </label>
                  <input
                    type="url"
                    name="linkUrl"
                    value={formData.linkUrl}
                    onChange={handleChange}
                    style={inputStyle}
                    placeholder="https://example.com/product"
                  />
                  <p style={{ fontSize: '0.75rem', color: colors.muted, marginTop: '0.25rem' }}>
                    {isPopup
                      ? 'إن وضعته ينتقل الزبون إليه بعد ضغط الزر — صفحة منتج أو قسم مثلاً (اختياري)'
                      : 'الرابط الذي ينتقل إليه المستخدم عند النقر على البانر (اختياري)'}
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
                  <div>
                    <label style={labelStyle}>ترتيب العرض</label>
                    <input
                      type="number"
                      name="sortOrder"
                      value={formData.sortOrder}
                      onChange={handleChange}
                      style={inputStyle}
                      min="0"
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>
                      <IoCalendar style={{ display: 'inline', marginLeft: '0.25rem' }} size={14} />
                      تاريخ البداية
                    </label>
                    <input
                      type="date"
                      name="startAt"
                      value={formData.startAt}
                      onChange={handleChange}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>
                      <IoCalendar style={{ display: 'inline', marginLeft: '0.25rem' }} size={14} />
                      تاريخ النهاية
                    </label>
                    <input
                      type="date"
                      name="endAt"
                      value={formData.endAt}
                      onChange={handleChange}
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={checkboxContainerStyle}>
                  <input
                    type="checkbox"
                    name="isActive"
                    checked={formData.isActive}
                    onChange={handleChange}
                    style={checkboxStyle}
                  />
                  <label style={checkboxLabelStyle}>مفعل</label>
                </div>
              </div>
            </div>

            <div style={footerStyle}>
              <button type="button" onClick={onClose} style={cancelBtnStyle}>
                إلغاء
              </button>
              <button
                type="submit"
                disabled={loading || uploadingImage}
                style={submitBtnStyle}
              >
                {uploadingImage ? (
                  <>
                    <BusyDots style={{ color: colors.accent }} />
                    جاري رفع الصورة...
                  </>
                ) : (
                  <>
                    <IoSave size={14} />
                    {loading ? 'جاري الحفظ...' : (initialData ? 'تحديث' : 'إضافة')}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

export default MarketingSectionForm;
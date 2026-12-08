// components/qr/QRGenerator.tsx

import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import Modal from '../common/Modal';
import { useTheme } from '@/context/ThemeContext';
import { IoDownload, IoPrint, IoQrCode, IoColorPalette, IoCopy } from 'react-icons/io5';
import toast from 'react-hot-toast';
import { BusyDots } from '../common/Skeleton';
import { QRDesign, renderQrCanvas, renderQrDataUrl } from '../../utils/qrGenerator';
import { getImageUrl } from '@/utils/imageHelpers';

interface QRGeneratorProps {
  type: 'restaurant' | 'table' | 'item' | 'store' | 'store-product';
  id?: string;
  name?: string;
  slug?: string;
  subdomain?: string;
  customDomain?: string;
  buttonText?: string | React.ReactNode;
  className?: string;
  variant?: 'primary' | 'outline' | 'accent';
  shareToken?: string;
  restaurantLogo?: string;
  restaurantName?: string;
  storeLogo?: string;
  storeName?: string;
}

const QRGenerator: React.FC<QRGeneratorProps> = ({
  type,
  id,
  name,
  slug,
  subdomain,
  customDomain,
  buttonText = 'إنشاء QR',
  className = '',
  variant = 'primary',
  restaurantLogo,
  restaurantName,
  storeLogo,
  storeName
}) => {
  const [showModal, setShowModal] = useState(false);
  const [showDesignModal, setShowDesignModal] = useState(false);
  const [qrData, setQrData] = useState<{ url: string } | null>(null);
  const [qrPreview, setQrPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const theme = useTheme();
  
  const [design, setDesign] = useState<QRDesign>({
    backgroundColor: '#FFFFFF',
    foregroundColor: '#000000',
    size: 200,
    includeLogo: true,
    includeText: true,
    frameStyle: 'modern',
    cornerStyle: 'rounded',
    gradient: false,
    gradientStart: theme.primaryColor || '#084835',
    gradientEnd: '#2563EB',
    shadow: true
  });

  // ✅ الدومين الثابت للمنصة
  const PRODUCTION_DOMAIN = 'https://shamstores.com';

  // ✅ دالة للحصول على الرابط الصحيح
  const getEntityUrl = (): string => {
    if (customDomain) {
      return `https://${customDomain}`;
    }
    if (subdomain) {
      return `https://${subdomain}.shamstores.com`;
    }
    return `${PRODUCTION_DOMAIN}/${slug}`;
  };

  useEffect(() => {
    const savedDesign = localStorage.getItem('qr_design_settings');
    if (savedDesign) {
      try {
        setDesign((current) => ({ ...current, ...JSON.parse(savedDesign) }));
      } catch (e) {
        console.error('Error loading QR design:', e);
      }
    }
  }, []);

  const getLogo = () =>
    type === 'restaurant' || type === 'table' || type === 'item'
      ? restaurantLogo
      : storeLogo;
  const getLogoUrl = () => {
    const logo = getLogo();
    return logo ? getImageUrl(logo) : undefined;
  };

  useEffect(() => {
    let cancelled = false;
    if (!qrData?.url) {
      setQrPreview('');
      return;
    }

    renderQrDataUrl({ value: qrData.url, design, logoUrl: getLogoUrl() })
      .then((preview) => {
        if (!cancelled) setQrPreview(preview);
      })
      .catch((error) => {
        console.error('QR Preview Error:', error);
        if (!cancelled) setQrPreview('');
      });

    return () => {
      cancelled = true;
    };
  }, [qrData?.url, design, restaurantLogo, storeLogo]);

  const saveDesignSettings = () => {
    localStorage.setItem('qr_design_settings', JSON.stringify(design));
    toast.success('تم حفظ إعدادات التصميم');
    setShowDesignModal(false);
  };

  const generateQR = async () => {
    setLoading(true);
    try {
      let response;
      const qrUrl = getEntityUrl();
      
      console.log('🔍 Generating QR for URL:', qrUrl);

      if (type === 'restaurant' && slug) {
        const endpoint = id ? `/qr/admin/restaurant/${id}` : '/qr/restaurant';
        response = await api.post(endpoint, {
          backgroundColor: design.backgroundColor,
          foregroundColor: design.foregroundColor
        });
      } 
      else if (type === 'store' && slug) {
        const endpoint = id ? `/qr/admin/store/${id}` : '/qr/store';
        response = await api.post(endpoint, {
          backgroundColor: design.backgroundColor,
          foregroundColor: design.foregroundColor
        });
      }
      else if (type === 'table' && id) {
        if (id === 'all') {
          response = await api.post('/qr/tables/all');
          toast.success(`تم إنشاء ${response.length} رمز QR`);
          setLoading(false);
          return;
        } else {
          response = await api.post(`/qr/table/${id}`, {
            backgroundColor: design.backgroundColor,
            foregroundColor: design.foregroundColor
          });
        }
      }
      else if (type === 'item' && id && slug) {
        response = await api.post(`/qr/item/${id}`, {
          backgroundColor: design.backgroundColor,
          foregroundColor: design.foregroundColor
        });
      }
      else if (type === 'store-product' && id && slug) {
        response = await api.post(`/qr/store-product/${id}`, {
          backgroundColor: design.backgroundColor,
          foregroundColor: design.foregroundColor
        });
      }

      setQrData({
        url: response?.data?.data?.url || response?.data?.url || response?.url || qrUrl
      });
      setShowModal(true);
    } catch (error: any) {
      console.error('QR Generation Error:', error);
      toast.error(error.response?.data?.error || 'فشل إنشاء رمز QR');
    } finally {
      setLoading(false);
    }
  };

  const downloadQR = async (format: 'png' | 'svg') => {
    if (!qrData) return;

    let fileName = '';
    if (type === 'restaurant') fileName = `restaurant-${slug}-qr.${format}`;
    else if (type === 'store') fileName = `store-${slug}-qr.${format}`;
    else if (type === 'table') fileName = `table-${name || id}-qr.${format}`;
    else if (type === 'item') fileName = `item-${name || id}-qr.${format}`;
    else if (type === 'store-product') fileName = `product-${name || id}-qr.${format}`;

    try {
      const canvas = await renderQrCanvas({
        value: qrData.url,
        design,
        logoUrl: getLogoUrl()
      });
      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      if (format === 'png') {
        link.href = pngUrl;
      } else {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}"><image width="${canvas.width}" height="${canvas.height}" href="${pngUrl}"/></svg>`;
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast.success(`تم تحميل رمز QR كملف ${format.toUpperCase()}`);
        return;
      }
      link.download = fileName;
      link.click();
      toast.success(`تم تحميل رمز QR كملف ${format.toUpperCase()}`);
    } catch (error) {
      console.error('QR Download Error:', error);
      toast.error('فشل تحميل رمز QR');
    }
  };

  const copyUrl = () => {
    if (qrData?.url) {
      navigator.clipboard.writeText(qrData.url);
      toast.success('تم نسخ الرابط');
    }
  };

  const printQR = async () => {
    if (!qrData) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const entityName = type === 'restaurant' || type === 'table' || type === 'item' ? restaurantName : storeName;
    try {
      const image = await renderQrDataUrl({
        value: qrData.url,
        design,
        logoUrl: getLogoUrl()
      });
      printWindow.onload = () => printWindow.print();
      printWindow.document.write(`
      <html>
        <head>
          <title>QR Code - ${entityName || ''}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap');
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { 
              text-align: center; 
              font-family: 'Cairo', Arial, sans-serif; 
              padding: 40px;
              direction: rtl;
              background: #ffffff;
            }
            img { max-width: 100%; height: auto; }
            @media print { body { padding: 0; margin: 0; } }
          </style>
        </head>
        <body>
          <img src="${image}" alt="رمز QR" />
        </body>
      </html>
    `);
      printWindow.document.close();
    } catch (error) {
      console.error('QR Print Error:', error);
      printWindow.close();
      toast.error('فشل تجهيز رمز QR للطباعة');
    }
  };

  // ✅ تحديث الـ variant styles لاستخدام ألوان ThemeContext
  const getVariantStyles = () => {
    const primaryColor = theme.primaryColor || '#3B82F6';
    const accentColor = theme.accentColor || '#084835';
    const bgColor = theme.backgroundColor || '#F4F7F4';
    
    switch (variant) {
      case 'primary':
        return `bg-[${primaryColor}] text-[${bgColor}] hover:bg-[${primaryColor}]dd shadow-md`;
      case 'accent':
        return `bg-[${accentColor}] text-[${bgColor}] hover:bg-[${accentColor}]dd shadow-md`;
      default:
        return `border border-[${theme.mutedColor || '#5F736A'}] text-[${theme.textColor || '#10231B'}] hover:bg-[${theme.surfaceColor || '#F1F5F2'}]`;
    }
  };

  const getModalTitle = () => {
    if (type === 'restaurant') return 'QR Code المطعم';
    if (type === 'store') return 'QR Code المتجر';
    if (type === 'table') return `QR Code ${name || 'الطاولة'}`;
    if (type === 'item') return `QR Code ${name || 'العنصر'}`;
    if (type === 'store-product') return `QR Code ${name || 'المنتج'}`;
    return 'QR Code';
  };

  return (
    <>
      <button
        onClick={generateQR}
        disabled={loading}
        className={`flex items-center justify-center px-5 py-2.5 rounded-xl disabled:opacity-50 transition-all duration-200 font-semibold ${getVariantStyles()} ${className}`}
        style={{
          backgroundColor: variant === 'primary' ? theme.primaryColor : variant === 'accent' ? theme.accentColor : undefined,
          color: variant === 'primary' || variant === 'accent' ? theme.backgroundColor : undefined,
          border: variant === 'outline' ? `1px solid ${theme.primaryColor}` : undefined,
        }}
      >
        {loading ? (
          <BusyDots />
        ) : (
          <><IoQrCode className="ml-2" size={18} /> {buttonText}</>
        )}
      </button>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={getModalTitle()} size="md">
        <div className="text-center">
          <div className={`p-6 bg-white rounded-2xl ${design.shadow ? 'shadow-xl' : ''} ${design.frameStyle === 'rounded' ? 'rounded-2xl' : design.frameStyle === 'modern' ? 'rounded-3xl' : 'rounded-lg'}`}>
            {qrPreview ? (
              <img
                src={qrPreview}
                alt="QR Code"
                className="mx-auto max-w-full"
                style={{ width: 'min(100%, 440px)', height: 'auto' }}
              />
            ) : (
              <div className="flex justify-center p-8"><BusyDots /></div>
            )}
          </div>

          {design.includeText && qrData?.url && (
            <div className="mt-4 p-3 bg-gray-800 rounded-xl">
              <code className="text-xs text-[#084835] break-all font-mono">{qrData.url}</code>
            </div>
          )}

          <div className="flex justify-center gap-2 mt-6 flex-wrap">
            <button
              onClick={copyUrl}
              className="flex items-center gap-2 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-all"
            >
              <IoCopy size={16} /> نسخ الرابط
            </button>
            <button
              onClick={() => setShowDesignModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-all"
            >
              <IoColorPalette size={16} /> تخصيص
            </button>
            <button
              onClick={() => downloadQR('png')}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all"
            >
              <IoDownload size={16} /> PNG
            </button>
            {qrData && (
              <button
                onClick={() => downloadQR('svg')}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg transition-all"
              >
                <IoDownload size={16} /> SVG
              </button>
            )}
            <button
              onClick={printQR}
              className="flex items-center gap-2 px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg transition-all"
            >
              <IoPrint size={16} /> طباعة
            </button>
          </div>
        </div>
      </Modal>

      {/* Design Modal */}
      {showDesignModal && (
        <Modal isOpen={showDesignModal} onClose={() => setShowDesignModal(false)} title="تخصيص تصميم QR Code" size="lg">
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">لون الخلفية</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={design.backgroundColor}
                    onChange={(e) => setDesign({ ...design, backgroundColor: e.target.value })}
                    className="w-12 h-10 rounded border cursor-pointer"
                  />
                  <input
                    type="text"
                    value={design.backgroundColor}
                    onChange={(e) => setDesign({ ...design, backgroundColor: e.target.value })}
                    className="flex-1 p-2 border rounded bg-gray-800 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">لون الرمز</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={design.foregroundColor}
                    onChange={(e) => setDesign({ ...design, foregroundColor: e.target.value })}
                    className="w-12 h-10 rounded border cursor-pointer"
                  />
                  <input
                    type="text"
                    value={design.foregroundColor}
                    onChange={(e) => setDesign({ ...design, foregroundColor: e.target.value })}
                    className="flex-1 p-2 border rounded bg-gray-800 text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">حجم QR (بكسل): {design.size}px</label>
              <input
                type="range"
                min="150"
                max="400"
                step="10"
                value={design.size}
                onChange={(e) => setDesign({ ...design, size: parseInt(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">شكل الإطار</label>
                <select
                  value={design.frameStyle}
                  onChange={(e) => setDesign({ ...design, frameStyle: e.target.value as any })}
                  className="w-full p-2 border rounded bg-gray-800 text-white"
                >
                  <option value="none">بدون إطار</option>
                  <option value="simple">بسيط</option>
                  <option value="rounded">مدور</option>
                  <option value="modern">حديث</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">شكل الزوايا</label>
                <select
                  value={design.cornerStyle}
                  onChange={(e) => setDesign({ ...design, cornerStyle: e.target.value as any })}
                  className="w-full p-2 border rounded bg-gray-800 text-white"
                >
                  <option value="square">مربعة</option>
                  <option value="rounded">مدورة</option>
                  <option value="circle">دائرية</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.includeLogo}
                  onChange={(e) => setDesign({ ...design, includeLogo: e.target.checked })}
                  className="w-4 h-4"
                />
                <span>إظهار الشعار</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.includeText}
                  onChange={(e) => setDesign({ ...design, includeText: e.target.checked })}
                  className="w-4 h-4"
                />
                <span>إظهار النص</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.shadow}
                  onChange={(e) => setDesign({ ...design, shadow: e.target.checked })}
                  className="w-4 h-4"
                />
                <span>إظهار الظل</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.gradient}
                  onChange={(e) => setDesign({ ...design, gradient: e.target.checked })}
                  className="w-4 h-4"
                />
                <span>تدرج لوني</span>
              </label>
            </div>

            {design.gradient && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">بداية التدرج</label>
                  <input
                    type="color"
                    value={design.gradientStart}
                    onChange={(e) => setDesign({ ...design, gradientStart: e.target.value })}
                    className="w-full h-10 rounded border cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">نهاية التدرج</label>
                  <input
                    type="color"
                    value={design.gradientEnd}
                    onChange={(e) => setDesign({ ...design, gradientEnd: e.target.value })}
                    className="w-full h-10 rounded border cursor-pointer"
                  />
                </div>
              </div>
            )}

            <div className="border-t pt-4 mt-2">
              <h4 className="font-bold mb-3">معاينة التصميم</h4>
              <div className="bg-gray-100 p-6 rounded-xl flex justify-center">
                {qrPreview ? (
                  <img
                    src={qrPreview}
                    alt="معاينة تصميم QR"
                    className="max-w-full h-auto"
                    style={{ width: 'min(100%, 440px)' }}
                  />
                ) : (
                  <div className="flex h-32 items-center"><BusyDots /></div>
                )}
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={saveDesignSettings}
                className="flex-1 bg-[#084835] text-[#F4F7F4] py-2.5 rounded-xl font-semibold hover:bg-[#06382A] transition-all"
              >
                حفظ الإعدادات
              </button>
              <button
                onClick={() => setShowDesignModal(false)}
                className="flex-1 bg-gray-700 text-white py-2.5 rounded-xl font-semibold hover:bg-gray-600 transition-all"
              >
                إلغاء
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

export default QRGenerator;
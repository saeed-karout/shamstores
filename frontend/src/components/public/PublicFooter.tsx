// frontend/src/components/public/PublicFooter.tsx

import React from 'react';
import { 
  IoLogoFacebook, 
  IoLogoInstagram, 
  IoLogoWhatsapp, 
  IoLogoTwitter, 
  IoLogoYoutube,
  IoCall, 
  IoMail, 
  IoLocation, 
  IoTime, 
  IoArrowUp,
  IoStorefront,
  IoRestaurant,
  IoCart,
  IoHeart,
  IoInformationCircle,
  IoHelpBuoy,
  IoDocumentText,
  IoLockClosed
} from 'react-icons/io5';
import { Link } from 'react-router-dom';
import { useT } from '@/i18n/storefront';
import { normalizeSocialUrl, type SocialPlatform } from '@/utils/socialLinks';
import { toWaNumber } from '@/utils/whatsapp';
import { getStorefrontPath } from '@/utils/storefrontPaths';
import { APP_DOMAIN } from '@/utils/subdomain';

interface SocialLinks {
  facebook?: string;
  instagram?: string;
  whatsapp?: string;
  twitter?: string;
  youtube?: string;
  tiktok?: string;
}

interface ContactInfo {
  phone?: string;
  email?: string;
  address?: string;
  /**
   * نصٌّ حرّ، أو جدول الأسبوع كما تحفظه إعدادات المطعم
   * (`{ sunday: { open, close, closed } , … }`) — كائناً أو JSON.
   */
  openingHours?: unknown;
}

const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

/**
 * ⚠️ كان الحقل يُطبع كما هو: `<span>{openingHours}</span>`. ومطعمٌ حفظ
 * ساعاته من الإعدادات يرسل **كائن** الأسبوع، وطباعة كائن في React ترمي
 * خطأ #31 فتسقط صفحة المطعم كلّها بشاشة بيضاء. نحوّله هنا إلى سطرٍ مقروء
 * (ساعات اليوم)، ونُسقطه إن لم نفهمه بدل أن نُسقط الصفحة.
 */
const formatOpeningHours = (value: unknown, t: (s: string) => string): string | null => {
  let v: unknown = value;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    if (!trimmed.startsWith('{')) return trimmed;
    try {
      v = JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const today = (v as Record<string, any>)[WEEK_DAYS[new Date().getDay()]];
  if (!today || typeof today !== 'object') return null;
  if (today.closed) return t('مغلق اليوم');
  if (typeof today.open === 'string' && typeof today.close === 'string' && today.open && today.close) {
    return `${t('اليوم')} ${today.open} – ${today.close}`;
  }
  return null;
};

interface PublicFooterProps {
  businessName: string;
  businessType: 'restaurant' | 'store';
  businessLogo?: string;
  businessSlug?: string;
  description?: string;
  socialLinks?: SocialLinks;
  contactInfo?: ContactInfo;
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  textColor?: string;
  mutedColor?: string;
  accentColor?: string;
  showNewsletter?: boolean;
  showQuickLinks?: boolean;
  /** «مدعوم من شام ستورز» — يحسمه الخادم مع شارة المنصّة (showPlatformBadge) */
  showPlatformLink?: boolean;
  year?: number;
}

const PublicFooter: React.FC<PublicFooterProps> = ({
  businessName,
  businessType,
  businessLogo,
  businessSlug,
  description,
  socialLinks = {},
  contactInfo = {},
  primaryColor = '#C8E235',
  secondaryColor = '#10B981',
  backgroundColor = '#0F3D31',
  textColor = '#E8F5E9',
  mutedColor = '#9DC4AC',
  accentColor = '#C8E235',
  showNewsletter = false,
  showQuickLinks = true,
  showPlatformLink = false,
  year = new Date().getFullYear()
}) => {
  const { t } = useT();
  const hoursText = formatOpeningHours(contactInfo?.openingHours, t);
  
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // روابط سريعة حسب نوع النشاط التجاري
  const quickLinks = [
    { name: businessType === 'restaurant' ? 'القائمة' : 'المنتجات', path: getStorefrontPath(businessSlug) },
    { name: 'السلة', path: getStorefrontPath(businessSlug, 'cart') },
    { name: 'المفضلة', path: getStorefrontPath(businessSlug, 'favorites') }
  ];

  const infoLinks = [
    { name: 'عن الشركة', path: '/about' },
    { name: 'سياسة الخصوصية', path: '/privacy' },
    { name: 'الشروط والأحكام', path: '/terms' },
    { name: 'الأسئلة الشائعة', path: '/faq' },
  ];

  /** اسم الشبكة لقارئ الشاشة ولجوجل — الأيقونة وحدها رابطٌ بلا اسم */
  const socialNames: Record<string, string> = {
    facebook: 'فيسبوك',
    instagram: 'إنستغرام',
    whatsapp: 'واتساب',
    twitter: 'X',
    youtube: 'يوتيوب',
    tiktok: 'تيك توك'
  };

  const socialIcons: Record<string, { icon: JSX.Element; color: string }> = {
    facebook: { icon: <IoLogoFacebook size={20} />, color: '#1877F2' },
    instagram: { icon: <IoLogoInstagram size={20} />, color: '#E4405F' },
    whatsapp: { icon: <IoLogoWhatsapp size={20} />, color: '#25D366' },
    twitter: { icon: <IoLogoTwitter size={20} />, color: '#1DA1F2' },
    youtube: { icon: <IoLogoYoutube size={20} />, color: '#FF0000' },
    tiktok: { icon: <IoLogoInstagram size={20} />, color: '#000000' },
  };

  const styles = {
    footer: {
      background: backgroundColor,
      color: textColor,
      marginTop: 'auto',
      fontFamily: 'Cairo, sans-serif',
      direction: 'rtl' as const,
    },
    container: {
      maxWidth: 1280,
      margin: '0 auto',
      padding: '48px 24px 24px',
    },
    grid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
      gap: 32,
      marginBottom: 32,
    },
    section: {
      display: 'flex',
      flexDirection: 'column' as const,
      gap: 16,
    },
    logo: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
    },
    logoImage: {
      width: 48,
      height: 48,
      borderRadius: 12,
      objectFit: 'cover' as const,
    },
    logoText: {
      fontSize: 20,
      fontWeight: 800,
      color: primaryColor,
    },
    description: {
      fontSize: 14,
      lineHeight: 1.6,
      color: mutedColor,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: 700,
      marginBottom: 8,
      position: 'relative' as const,
      paddingBottom: 12,
      borderBottom: `2px solid ${primaryColor}`,
      display: 'inline-block',
    },
    contactItem: {
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      fontSize: 14,
      color: mutedColor,
    },
    contactIcon: {
      width: 32,
      height: 32,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: `${primaryColor}15`,
      borderRadius: '50%',
      color: primaryColor,
    },
    link: {
      display: 'block',
      color: mutedColor,
      textDecoration: 'none',
      fontSize: 14,
      padding: '6px 0',
      transition: 'all 0.2s',
    },
    socialLinks: {
      display: 'flex',
      gap: 12,
      flexWrap: 'wrap' as const,
    },
    socialIcon: {
      width: 36,
      height: 36,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: `${primaryColor}10`,
      borderRadius: '50%',
      transition: 'all 0.2s',
      cursor: 'pointer',
      textDecoration: 'none',
    },
    newsletter: {
      display: 'flex',
      flexDirection: 'column' as const,
      gap: 12,
    },
    newsletterInput: {
      display: 'flex',
      gap: 8,
    },
    input: {
      flex: 1,
      padding: '12px 16px',
      background: `${backgroundColor}CC`,
      border: `1px solid ${mutedColor}30`,
      borderRadius: 12,
      color: textColor,
      fontSize: 14,
      outline: 'none',
      fontFamily: 'Cairo, sans-serif',
    },
    button: {
      padding: '12px 24px',
      background: primaryColor,
      color: backgroundColor,
      border: 'none',
      borderRadius: 12,
      fontWeight: 600,
      cursor: 'pointer',
      fontSize: 14,
      fontFamily: 'Cairo, sans-serif',
      transition: 'all 0.2s',
    },
    bottom: {
      paddingTop: 24,
      borderTop: `1px solid ${mutedColor}20`,
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap' as const,
      gap: 16,
      fontSize: 13,
      color: mutedColor,
    },
   
  };

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // يمكن إضافة منطق الـ Newsletter هنا
    alert('شكراً للاشتراك في النشرة البريدية');
  };

  return (
    <footer style={styles.footer}>
      <div style={styles.container}>
        <div style={styles.grid}>
          {/* قسم معلومات المتجر/المطعم */}
          <div style={styles.section}>
            <div style={styles.logo}>
              {businessLogo ? (
                <img src={businessLogo} alt={businessName} style={styles.logoImage} />
              ) : (
                <div style={{
                  ...styles.logoImage,
                  background: primaryColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  {businessType === 'restaurant' ? (
                    <IoRestaurant size={24} color={backgroundColor} />
                  ) : (
                    <IoStorefront size={24} color={backgroundColor} />
                  )}
                </div>
              )}
              <span style={styles.logoText}>{businessName}</span>
            </div>
            {description && (
              <p style={styles.description}>{description}</p>
            )}
            <div style={styles.socialLinks}>
              {Object.entries(socialLinks).map(([platform, url]) => {
                // واتساب رقمٌ لا رابط: `https://0944…` كان يفتح صفحةً لا وجود لها
                const waNumber = platform === 'whatsapp' && !url?.trim().startsWith('http') ? toWaNumber(url) : null;
                const normalizedUrl =
                  platform === 'facebook' || platform === 'instagram'
                    ? normalizeSocialUrl(url, platform as SocialPlatform)
                    : platform === 'whatsapp' && !url?.trim().startsWith('http')
                      ? waNumber ? `https://wa.me/${waNumber}` : null
                      : url?.trim()
                        ? url.startsWith('http') ? url : `https://${url}`
                        : null;
                if (!normalizedUrl) return null;
                const social = socialIcons[platform];
                if (!social) return null;
                return (
                  <a
                    key={platform}
                    href={normalizedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={socialNames[platform] || platform}
                    style={styles.socialIcon}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = social.color;
                      e.currentTarget.style.transform = 'translateY(-2px)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = `${primaryColor}10`;
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}
                  >
                    {social.icon}
                  </a>
                );
              })}
            </div>
          </div>

          {/* روابط سريعة */}
          {showQuickLinks && (
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>{t('روابط سريعة')}</h3>
              <div>
                {quickLinks.map((link, index) => (
                  <Link
                    key={index}
                    to={link.path}
                    style={styles.link}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = primaryColor;
                      e.currentTarget.style.paddingRight = '8px';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = mutedColor;
                      e.currentTarget.style.paddingRight = '0';
                    }}
                  >
                    {t(link.name)}
                  </Link>
                ))}
                {(contactInfo.phone || contactInfo.email) && (
                  <a
                    href={contactInfo.phone ? `tel:${contactInfo.phone}` : `mailto:${contactInfo.email}`}
                    style={styles.link}
                  >
                    {t('تواصل معنا')}
                  </a>
                )}
              </div>
            </div>
          )}

          {/* معلومات الاتصال */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>{t('تواصل معنا')}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {contactInfo.phone && (
                <a href={`tel:${contactInfo.phone}`} style={styles.contactItem}>
                  <div style={styles.contactIcon}>
                    <IoCall size={16} />
                  </div>
                  <span>{contactInfo.phone}</span>
                </a>
              )}
              {contactInfo.email && (
                <a href={`mailto:${contactInfo.email}`} style={styles.contactItem}>
                  <div style={styles.contactIcon}>
                    <IoMail size={16} />
                  </div>
                  <span>{contactInfo.email}</span>
                </a>
              )}
              {contactInfo.address && (
                <div style={styles.contactItem}>
                  <div style={styles.contactIcon}>
                    <IoLocation size={16} />
                  </div>
                  <span>{contactInfo.address}</span>
                </div>
              )}
              {hoursText && (
                <div style={styles.contactItem}>
                  <div style={styles.contactIcon}>
                    <IoTime size={16} />
                  </div>
                  <span>{hoursText}</span>
                </div>
              )}
            </div>
          </div>

          {/* روابط المعلومات */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>{t('معلومات')}</h3>
            <div>
              {infoLinks.map((link, index) => (
                <Link
                  key={index}
                  to={link.path}
                  style={styles.link}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = primaryColor;
                    e.currentTarget.style.paddingRight = '8px';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = mutedColor;
                    e.currentTarget.style.paddingRight = '0';
                  }}
                >
                  {t(link.name)}
                </Link>
              ))}
            </div>
          </div>

          {/* نشرة بريدية (اختياري) */}
          {showNewsletter && (
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>{t('النشرة البريدية')}</h3>
              <p style={styles.description}>{t('اشترك ليصلك كل جديد عن العروض والمنتجات')}</p>
              <form onSubmit={handleNewsletterSubmit} style={styles.newsletter}>
                <div style={styles.newsletterInput}>
                  <input
                    type="email"
                    placeholder={t('بريدك الإلكتروني')}
                    style={styles.input}
                    required
                  />
                  <button type="submit" style={styles.button}>{t('اشتراك')}</button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* القسم السفلي */}
        <div style={styles.bottom}>
          <div>
            © {year} {businessName}. جميع الحقوق محفوظة
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <Link to="/privacy" style={{ color: mutedColor, textDecoration: 'none' }}>{t('سياسة الخصوصية')}</Link>
            <Link to="/terms" style={{ color: mutedColor, textDecoration: 'none' }}>{t('الشروط والأحكام')}</Link>
          </div>
          {/* رابطٌ مطلق إلى المنصّة: التذييل يعيش على نطاق التاجر. وفي تبويبٍ
              جديد كي لا يخرج الزبون من المتجر */}
          {showPlatformLink && (
            <a
              href={`https://${APP_DOMAIN}${businessType === 'restaurant' ? '/menu-qr' : '/online-store-syria'}`}
              target="_blank"
              rel="noopener"
              style={{ color: mutedColor, textDecoration: 'none' }}
            >
              {businessType === 'restaurant'
                ? t('مدعوم من شام ستورز: منيو إلكتروني QR للمطاعم')
                : t('مدعوم من شام ستورز: متجر إلكتروني في سوريا')}
            </a>
          )}
        </div>
      </div>

    </footer>
  );
};

export default PublicFooter;
// frontend/src/pages/legal/ContactPage.tsx
//
// تواصل معنا.
//
// **بيانات التواصل من إعدادات المنصّة** (`contact_email`، `contact_phone`،
// `contact_whatsapp`، `address`) لا ثوابت في الشيفرة. كانت هنا قيمٌ سعودية
// ثم بدائل `+963 000 000 000` — رقمٌ وهميّ على صفحة ثقة أسوأ من غيابه.
// الآن ما لم يضبطه المشرف **لا يُعرض**، والبريد وحده له بديل حقيقي.
//
// ⚠️ وأُزيلت روابط فيسبوك وإنستغرام وتويتر الثابتة: لم تكن من الإعدادات،
// ولا يُعرف إن كانت الحسابات موجودة. رابطٌ يفتح صفحةً غير موجودة يهدم الثقة.

import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import toast from 'react-hot-toast';
import { IoCall, IoMail, IoLocation, IoTime, IoSend, IoLogoWhatsapp } from 'react-icons/io5';
import SiteShell, { PageHero } from '@/components/marketing/SiteShell';
import api from '../../services/api';
import settingsService from '../../services/settingsService';
import { toWaNumber } from '../../utils/whatsapp';

const EMPTY = { name: '', email: '', phone: '', subject: '', message: '' };

const ContactPage: React.FC = () => {
  const [formData, setFormData] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [contact, setContact] = useState({
    email: 'support@shamstores.com',
    phone: '',
    whatsapp: '',
    address: ''
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [email, phone, whatsapp, address] = await Promise.all([
          settingsService.getString('contact_email', ''),
          settingsService.getString('contact_phone', ''),
          settingsService.getString('contact_whatsapp', ''),
          settingsService.getString('address', '')
        ]);
        if (cancelled) return;
        setContact((prev) => ({
          email: email || prev.email,
          phone: phone || '',
          whatsapp: whatsapp || '',
          address: address || ''
        }));
      } catch {
        /* الإعدادات تحسين — يبقى البريد */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) {
      toast.error('يرجى ملء الاسم والبريد والرسالة');
      return;
    }
    setSending(true);
    try {
      await api.post('/public/contact-messages', formData);
      toast.success('وصلت رسالتك، وسنردّ عليك قريباً');
      setFormData(EMPTY);
    } catch (error: any) {
      console.error('Contact form error:', error);
      toast.error(error.response?.data?.error || 'تعذّر إرسال الرسالة حالياً');
    } finally {
      setSending(false);
    }
  };

  const waDigits = toWaNumber(contact.whatsapp);
  const phoneDigits = contact.phone.replace(/[^\d+]/g, '');

  return (
    <SiteShell>
      <Helmet>
        <title>تواصل معنا — شام ستورز</title>
        <meta name="description" content="تواصل مع فريق شام ستورز عبر واتساب أو البريد الإلكتروني أو نموذج الرسائل. دعمٌ بالعربية للتجّار وأصحاب المطاعم." />
      </Helmet>

      <PageHero
        eyebrow="تواصل معنا"
        title={<>نحن هنا <em>لنساعدك</em></>}
        lead="سؤال قبل التسجيل، أو مساعدة في إعداد متجرك؟ راسلنا من أيّ قناة تناسبك وسنردّ عليك بالعربية."
      />

      <section className="sp-section" style={{ paddingTop: 16 }}>
        <div className="ss-container sp-contact">
          <div className="sp-channels">
            {waDigits && (
              <a className="sp-channel is-wa" href={`https://wa.me/${waDigits}`} target="_blank" rel="noopener noreferrer">
                <span className="sp-icon"><IoLogoWhatsapp /></span>
                <span>
                  <small>الأسرع — واتساب</small>
                  <b dir="ltr">{contact.whatsapp}</b>
                </span>
              </a>
            )}
            <a className="sp-channel" href={`mailto:${contact.email}`}>
              <span className="sp-icon"><IoMail /></span>
              <span>
                <small>البريد الإلكتروني</small>
                <b className="latin">{contact.email}</b>
              </span>
            </a>
            {phoneDigits && (
              <a className="sp-channel" href={`tel:${phoneDigits}`}>
                <span className="sp-icon"><IoCall /></span>
                <span>
                  <small>الهاتف</small>
                  <b dir="ltr">{contact.phone}</b>
                </span>
              </a>
            )}
            {contact.address && (
              <div className="sp-channel">
                <span className="sp-icon"><IoLocation /></span>
                <span>
                  <small>العنوان</small>
                  <b>{contact.address}</b>
                </span>
              </div>
            )}
            <div className="sp-channel">
              <span className="sp-icon"><IoTime /></span>
              <span>
                <small>أوقات الدعم</small>
                <b>الأحد – الخميس، 9 صباحاً – 5 مساءً</b>
              </span>
            </div>
          </div>

          <form className="sp-card sp-form" onSubmit={handleSubmit} noValidate>
            <div>
              <h2 className="sp-h2" style={{ fontSize: 22 }}>أرسل رسالة</h2>
              <p className="sp-note">نقرأ كل رسالة ونردّ على بريدك.</p>
            </div>
            <div className="sp-form-row">
              <div className="sp-field">
                <label htmlFor="c-name">الاسم *</label>
                <input id="c-name" name="name" value={formData.name} onChange={handleChange} autoComplete="name" required />
              </div>
              <div className="sp-field">
                <label htmlFor="c-email">البريد الإلكتروني *</label>
                <input id="c-email" name="email" type="email" dir="ltr" value={formData.email} onChange={handleChange} autoComplete="email" required />
              </div>
            </div>
            <div className="sp-form-row">
              <div className="sp-field">
                <label htmlFor="c-phone">رقم الهاتف</label>
                <input id="c-phone" name="phone" type="tel" dir="ltr" value={formData.phone} onChange={handleChange} autoComplete="tel" />
              </div>
              <div className="sp-field">
                <label htmlFor="c-subject">الموضوع</label>
                <input id="c-subject" name="subject" value={formData.subject} onChange={handleChange} />
              </div>
            </div>
            <div className="sp-field">
              <label htmlFor="c-message">الرسالة *</label>
              <textarea id="c-message" name="message" value={formData.message} onChange={handleChange} required />
            </div>
            <button type="submit" className="ss-btn ss-btn-forest" disabled={sending} style={{ justifySelf: 'start' }}>
              <IoSend /> {sending ? 'جاري الإرسال…' : 'أرسل الرسالة'}
            </button>
          </form>
        </div>
      </section>
    </SiteShell>
  );
};

export default ContactPage;

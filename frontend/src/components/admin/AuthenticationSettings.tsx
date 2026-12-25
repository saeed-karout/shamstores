// frontend/src/components/admin/AuthenticationSettings.tsx

import React, { useEffect, useRef, useState } from 'react';
import { IoToggle, IoMail, IoLogoGoogle, IoEye, IoEyeOff } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';

const C = {
  bg: 'rgb(var(--c-bg))', card: 'rgb(var(--c-card))', surf: 'rgb(var(--c-surf))', accent: 'rgb(var(--c-accent))',
  text: 'rgb(var(--c-text))', muted: 'rgb(var(--c-muted))', border: 'rgba(var(--c-accent), 0.15)',
  red: 'rgb(var(--c-red))', blue: 'rgb(var(--c-blue))',
};

interface AuthSettings {
  require_email_verification: boolean;
  enable_firebase_auth: boolean;
  max_login_attempts: number;
  allow_registration: boolean;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_password: string;
  smtp_from_email: string;
  firebase_project_id: string;
  firebase_api_key: string;
}

const DEFAULTS: AuthSettings = {
  require_email_verification: false,
  enable_firebase_auth: false,
  max_login_attempts: 5,
  allow_registration: true,
  smtp_host: '',
  smtp_port: 587,
  smtp_user: '',
  smtp_password: '',
  smtp_from_email: '',
  firebase_project_id: '',
  firebase_api_key: '',
};

/** لا تُعرض: تُترك فارغةً ولا تُرسل إلا إن كُتبت من جديد */
const SECRETS: Array<keyof AuthSettings> = ['smtp_password', 'firebase_api_key'];

interface AuthenticationSettingsProps {
  /** القيم المحفوظة الآن، بمفاتيحها */
  saved: Record<string, unknown>;
  onUpdate?: (changed: Record<string, unknown>) => void;
}

const AuthenticationSettings: React.FC<AuthenticationSettingsProps> = ({ saved, onUpdate }) => {
  const [settings, setSettings] = useState<AuthSettings>(DEFAULTS);
  const touched = useRef(new Set<keyof AuthSettings>());

  // النموذج يبدأ من المحفوظ لا من الافتراضي، ولا يمسّ ما كُتب ولم يُحفظ بعد
  useEffect(() => {
    setSettings((prev) => {
      const next: Record<string, unknown> = { ...prev };
      (Object.keys(DEFAULTS) as Array<keyof AuthSettings>).forEach((key) => {
        const value = saved[key];
        if (value === undefined || value === null || SECRETS.includes(key) || touched.current.has(key)) return;
        const kind = typeof DEFAULTS[key];
        next[key] = kind === 'boolean' ? String(value) === 'true' : kind === 'number' ? Number(value) || DEFAULTS[key] : String(value);
      });
      return next as unknown as AuthSettings;
    });
  }, [saved]);

  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState({
    smtp_password: false,
    firebase_api_key: false,
  });

  const handleChange = (key: keyof AuthSettings, value: any) => {
    touched.current.add(key);
    setSettings(prev => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSave = async () => {
    // ما تغيّر وحده: إرسال النموذج كاملاً كان يكتب الافتراضيّ فوق المحفوظ
    const changed = Object.fromEntries([...touched.current].map((key) => [key, settings[key]]));
    if (Object.keys(changed).length === 0) {
      toast('لا تغييرات لحفظها');
      return;
    }
    setLoading(true);
    try {
      await api.put('/platform-settings/auth', { settings: changed });
      touched.current.clear();
      toast.success('تم حفظ إعدادات المصادقة بنجاح');
      onUpdate?.(changed);
    } catch (error: any) {
      console.error('Error saving auth settings:', error);
      toast.error(error.response?.data?.error || 'حدث خطأ في حفظ الإعدادات');
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    background: C.surf,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    color: C.text,
    fontSize: 14,
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 13,
    fontWeight: 600,
    color: C.muted,
    marginBottom: 6,
  };

  const sectionStyle: React.CSSProperties = {
    marginBottom: 24,
    padding: 16,
    background: C.surf,
    borderRadius: 12,
    border: `1px solid ${C.border}`,
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <h2 style={{ color: C.text, fontSize: 18, fontWeight: 700, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
        <IoToggle size={20} />
        الدخول والبريد
      </h2>

      {/* General Settings */}
      <div style={sectionStyle}>
        <h3 style={{ color: C.accent, fontSize: 14, fontWeight: 600, marginBottom: 14 }}>إعدادات عامة</h3>
        
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={settings.allow_registration}
              onChange={(e) => handleChange('allow_registration', e.target.checked)}
              style={{ marginInlineEnd: 10, cursor: 'pointer', verticalAlign: 'middle' }}
            />
            السماح بالتسجيل الجديد
          </label>
          <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>السماح للمستخدمين بإنشاء حسابات جديدة</p>
        </div>

        <div>
          <label style={labelStyle}>الحد الأقصى لمحاولات تسجيل الدخول</label>
          <input
            type="number"
            value={settings.max_login_attempts}
            onChange={(e) => handleChange('max_login_attempts', parseInt(e.target.value))}
            min="1"
            max="20"
            style={inputStyle}
          />
          <p style={{ fontSize: 12, color: C.muted, marginTop: 4, margin: 0 }}>عدد المحاولات قبل حظر الحساب مؤقتاً</p>
        </div>
      </div>

      {/* Email Verification */}
      <div style={sectionStyle}>
        <h3 style={{ color: C.accent, fontSize: 14, fontWeight: 600, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <IoMail size={16} />
          التحقق من البريد الإلكتروني
        </h3>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={settings.require_email_verification}
              onChange={(e) => handleChange('require_email_verification', e.target.checked)}
              style={{ marginInlineEnd: 10, cursor: 'pointer', verticalAlign: 'middle' }}
            />
            مطلوب التحقق من البريد الإلكتروني
          </label>
          <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>إرسال رابط تحقق إلى جميع المستخدمين الجدد</p>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>خادم SMTP</label>
          <input
            type="text"
            value={settings.smtp_host}
            onChange={(e) => handleChange('smtp_host', e.target.value)}
            placeholder="smtp.gmail.com"
            dir="auto"
            style={inputStyle}
          />
        </div>

        <div style={{ marginBottom: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
          <div>
            <label style={labelStyle}>المنفذ</label>
            <input
              type="number"
              value={settings.smtp_port}
              onChange={(e) => handleChange('smtp_port', parseInt(e.target.value))}
              placeholder="587"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>من البريد</label>
            <input
              type="email"
              value={settings.smtp_from_email}
              onChange={(e) => handleChange('smtp_from_email', e.target.value)}
              placeholder="noreply@example.com"
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>اسم المستخدم (البريد الإلكتروني)</label>
          <input
            type="email"
            value={settings.smtp_user}
            onChange={(e) => handleChange('smtp_user', e.target.value)}
            placeholder="your-email@gmail.com"
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>كلمة المرور</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showPassword.smtp_password ? 'text' : 'password'}
              value={settings.smtp_password}
              onChange={(e) => handleChange('smtp_password', e.target.value)}
              placeholder={saved.smtp_password ? 'محفوظة — اكتب لتغييرها' : '••••••••'}
              style={{ ...inputStyle, paddingInlineEnd: 48 }}
            />
            <button
              type="button"
              aria-label={showPassword.smtp_password ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              onClick={() => setShowPassword(prev => ({ ...prev, smtp_password: !prev.smtp_password }))}
              style={{
                position: 'absolute',
                insetInlineEnd: 4,
                display: 'grid',
                placeItems: 'center',
                width: 40,
                height: 40,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: C.muted,
                cursor: 'pointer',
              }}
            >
              {showPassword.smtp_password ? <IoEyeOff size={16} /> : <IoEye size={16} />}
            </button>
          </div>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 4, margin: 0 }}>
            لـ Gmail استخدم <a href="https://support.google.com/accounts/answer/185833" target="_blank" rel="noreferrer" style={{ color: C.accent }}>كلمة مرور التطبيق</a>
          </p>
        </div>
      </div>

      {/* Firebase Authentication */}
      <div style={sectionStyle}>
        <h3 style={{ color: C.accent, fontSize: 14, fontWeight: 600, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <IoLogoGoogle size={16} />
          تسجيل الدخول عبر Google Firebase
        </h3>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={settings.enable_firebase_auth}
              onChange={(e) => handleChange('enable_firebase_auth', e.target.checked)}
              style={{ marginInlineEnd: 10, cursor: 'pointer', verticalAlign: 'middle' }}
            />
            تفعيل تسجيل الدخول عبر Google
          </label>
          <p style={{ fontSize: 12, color: C.muted, margin: 0 }}>السماح بتسجيل الدخول والتسجيل عبر حساب Google</p>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>معرف المشروع (Project ID)</label>
          <input
            type="text"
            value={settings.firebase_project_id}
            onChange={(e) => handleChange('firebase_project_id', e.target.value)}
            placeholder="your-project-id"
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>مفتاح API</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showPassword.firebase_api_key ? 'text' : 'password'}
              value={settings.firebase_api_key}
              onChange={(e) => handleChange('firebase_api_key', e.target.value)}
              placeholder={saved.firebase_api_key ? 'محفوظ — اكتب لتغييره' : 'AIzaSy...'}
              style={{ ...inputStyle, paddingInlineEnd: 48 }}
            />
            <button
              type="button"
              aria-label={showPassword.firebase_api_key ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
              onClick={() => setShowPassword(prev => ({ ...prev, firebase_api_key: !prev.firebase_api_key }))}
              style={{
                position: 'absolute',
                insetInlineEnd: 4,
                display: 'grid',
                placeItems: 'center',
                width: 40,
                height: 40,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: C.muted,
                cursor: 'pointer',
              }}
            >
              {showPassword.firebase_api_key ? <IoEyeOff size={16} /> : <IoEye size={16} />}
            </button>
          </div>
          <p style={{ fontSize: 12, color: C.muted, marginTop: 4, margin: 0 }}>
            احصل على مفتاح API من <a href="https://console.firebase.google.com" target="_blank" rel="noreferrer" style={{ color: C.accent }}>Firebase Console</a>
          </p>
        </div>
      </div>

      {/* Save Button */}
      <button
        onClick={handleSave}
        disabled={loading}
        style={{
          width: '100%',
          padding: '12px 16px',
          background: loading ? C.muted : C.accent,
          color: 'rgb(var(--c-on-accent))',
          border: 'none',
          borderRadius: 10,
          fontWeight: 700,
          fontSize: 14,
          cursor: loading ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.7 : 1,
        }}
      >
        {loading ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
      </button>
    </div>
  );
};

export default AuthenticationSettings;

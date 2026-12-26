// frontend/src/pages/Admin/AdminPlatformSettings.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  IoBusiness, IoCar, IoCard, IoChatbubble, IoCloud, IoGlobe, IoLink, IoLockClosed,
  IoRefresh, IoSettings, IoShield, IoStatsChart, IoTime
} from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '../../services/api';
import Loader from '../../components/common/Loader';
import Button from '../../components/common/Button';
import MaintenanceToggle from '../../components/admin/MaintenanceToggle';
import AuthenticationSettings from '../../components/admin/AuthenticationSettings';
import ExchangeRateCard from '@/components/admin/ExchangeRateCard';
import SnowEffectCard from '@/components/admin/SnowEffectCard';
import SupportSettingsCard from '@/components/admin/SupportSettingsCard';
import DriverContactsCard from '@/components/admin/DriverContactsCard';

const C = {
  bg: 'rgb(var(--c-bg))', card: 'rgb(var(--c-card))', surf: 'rgb(var(--c-surf))', accent: 'rgb(var(--c-accent))',
  text: 'rgb(var(--c-text))', muted: 'rgb(var(--c-muted))', border: 'rgba(var(--c-accent), 0.15)',
  red: 'rgb(var(--c-red))', blue: 'rgb(var(--c-blue))', purple: 'rgb(var(--c-purple))', orange: 'rgb(var(--c-orange))',
};

interface Setting {
  id: string;
  key_name: string;
  value: unknown;
  type: string;
  setting_group: string;
  description: string | null;
}

/** لها بطاقاتٌ أو نموذجٌ خاصّ: لو ظهرت في القائمة أيضاً لكان للقيمة الواحدة حقلان */
const OWN_FORM = new Set([
  'snow_enabled', 'maintenance_mode', 'maintenance_message', 'maintenance_message_en',
  'usd_exchange_rate', 'support_whatsapp', 'support_tutorial_videos', 'driver_support_contacts',
  // تقييمٌ لا يأتي من مشترين حقيقيين لا يُنشر، فلا حقل له
  'schema_org_rating_value', 'schema_org_rating_count',
  'allow_registration', 'require_email_verification', 'max_login_attempts', 'enable_firebase_auth',
  'smtp_host', 'smtp_port', 'smtp_user', 'smtp_password', 'smtp_from_email', 'firebase_project_id', 'firebase_api_key'
]);

const GROUPS = [
  { id: 'authentication', name: 'الدخول والبريد', icon: <IoShield />, description: '' },
  { id: 'general', name: 'عام', icon: <IoSettings />, description: 'اسم المنصة وألوانها وبيانات التواصل' },
  { id: 'auth', name: 'الجلسات والقفل', icon: <IoLockClosed />, description: 'متى تنتهي الجلسة ومتى يُقفل الحساب' },
  { id: 'payment', name: 'الدفع', icon: <IoCard />, description: 'العملة وطرق الدفع' },
  { id: 'delivery', name: 'التوصيل', icon: <IoCar />, description: 'القيم الافتراضية للتوصيل' },
  { id: 'security', name: 'الأمان', icon: <IoLockClosed />, description: 'كلمات المرور والمصادقة الثنائية' },
  { id: 'analytics', name: 'التحليلات', icon: <IoStatsChart />, description: 'التتبع والتحليلات' },
  { id: 'seo', name: 'محركات البحث', icon: <IoGlobe />, description: 'العناوين والأوصاف التي تظهر في نتائج البحث وعند مشاركة الرابط' },
  { id: 'business', name: 'الأعمال', icon: <IoBusiness />, description: 'حدود الأنشطة' },
  { id: 'subscription', name: 'الاشتراكات', icon: <IoTime />, description: 'الاشتراكات والتجربة' },
  { id: 'domain', name: 'الدومينات', icon: <IoLink />, description: 'الدومينات' },
  { id: 'storage', name: 'التخزين', icon: <IoCloud />, description: 'رفع الملفات' },
  { id: 'notification', name: 'الإشعارات', icon: <IoChatbubble />, description: 'الإشعارات' }
];

const LABELS: Record<string, string> = {
  max_delivery_distance: 'أقصى مسافة بين السائق والمتجر لاستقبال الطلب (كم)',
  enable_2fa: 'المصادقة الثنائية'
};
const labelOf = (s: Setting) => LABELS[s.key_name] || s.description || s.key_name.replace(/_/g, ' ');

/** الخادم يحفظ كل قيمةٍ نصّاً: «false» نصٌّ غير فارغ، فلا تُقرأ بـ Boolean() */
const asText = (value: unknown): string =>
  value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);

const problemWith = (type: string, value: string): string | null => {
  if (type === 'number' && (value.trim() === '' || !Number.isFinite(Number(value)))) return 'اكتب رقماً';
  if (type === 'json' || type === 'array') {
    try {
      const parsed = JSON.parse(value);
      if (type === 'array' && !Array.isArray(parsed)) return 'الصيغة: ["ar","en"]';
    } catch {
      return 'صيغة JSON غير صحيحة';
    }
  }
  return null;
};

const AdminPlatformSettings: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeGroup, setActiveGroup] = useState('general');
  const [settings, setSettings] = useState<Record<string, Setting[]>>({});
  /** ما عُدّل ولم يُحفظ بعد: يُرسل وحده فلا تُكتب قيمةٌ قديمة فوق ما حُفظ في مكانٍ آخر */
  const [edits, setEdits] = useState<Record<string, string>>({});

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const data = await api.get<Record<string, Setting[]>>('/platform-settings/all');
      setSettings(data && typeof data === 'object' ? data : {});
      setEdits({});
    } catch (error) {
      console.error('Error fetching settings:', error);
      toast.error('حدث خطأ في جلب الإعدادات');
      setSettings({});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSettings();
  }, []);

  const all = useMemo(() => Object.values(settings).flat().filter(Boolean), [settings]);
  const saved = useMemo(() => Object.fromEntries(all.map((s) => [s.key_name, s.value])), [all]);
  const shown = (group: string) => (settings[group] || []).filter((s) => !OWN_FORM.has(s.key_name));

  const changedKeys = Object.keys(edits);
  const problems = Object.fromEntries(
    all.flatMap((s) => {
      const problem = s.key_name in edits ? problemWith(s.type, edits[s.key_name]) : null;
      return problem ? [[s.key_name, problem]] : [];
    })
  );

  const edit = (setting: Setting, value: string) =>
    setEdits((prev) => {
      const { [setting.key_name]: _previous, ...rest } = prev;
      return value === asText(setting.value) ? rest : { ...rest, [setting.key_name]: value };
    });

  /** ما حُفظ صار هو الأصل، بلا إعادة تحميلٍ تُفقد مكان الصفحة */
  const applySaved = (changed: Record<string, unknown>) =>
    setSettings((prev) => {
      const next = Object.fromEntries(
        Object.entries(prev).map(([group, list]) => [
          group,
          (list || []).map((s) => (s.key_name in changed ? { ...s, value: changed[s.key_name] } : s))
        ])
      );
      const known = new Set(Object.values(next).flat().map((s) => s.key_name));
      const added = Object.keys(changed)
        .filter((key) => !known.has(key))
        .map((key) => ({ id: key, key_name: key, value: changed[key], type: 'string', setting_group: 'auth', description: null }));
      return added.length ? { ...next, auth: [...(next.auth || []), ...added] } : next;
    });

  const handleSave = async () => {
    const broken = all.find((s) => problems[s.key_name]);
    if (broken) {
      setActiveGroup(Object.keys(settings).find((g) => settings[g]?.includes(broken)) || activeGroup);
      toast.error(`${labelOf(broken)}: ${problems[broken.key_name]}`);
      return;
    }
    setSaving(true);
    try {
      const result = await api.put<{ failed?: string[] }>('/platform-settings', { settings: edits });
      const failed = new Set(result?.failed || []);
      applySaved(Object.fromEntries(Object.entries(edits).filter(([key]) => !failed.has(key))));
      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => failed.has(key))));
      if (failed.size) toast.error(`تعذّر حفظ ${failed.size} من ${changedKeys.length}`);
      else toast.success('حُفظت التغييرات');
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error('حدث خطأ في حفظ الإعدادات');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', minHeight: 44, padding: '9px 12px', background: C.surf, border: `1px solid ${C.border}`,
    borderRadius: 10, color: C.text, fontSize: 15, fontFamily: 'inherit'
  };

  const renderInput = (setting: Setting) => {
    const id = `set-${setting.key_name}`;
    const value = edits[setting.key_name] ?? asText(setting.value);
    const common = {
      id,
      value,
      'aria-invalid': !!problems[setting.key_name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => edit(setting, e.target.value)
    };
    if (setting.type === 'number') return <input type="number" inputMode="decimal" dir="ltr" {...common} style={{ ...inputStyle, maxWidth: 220 }} />;
    if (setting.type === 'json' || setting.type === 'array') {
      return <textarea rows={3} dir="ltr" {...common} style={{ ...inputStyle, fontFamily: 'monospace', fontSize: 13.5 }} />;
    }
    if (/_color$/.test(setting.key_name)) {
      return (
        <div style={{ display: 'flex', gap: 8, maxWidth: 260 }}>
          <input
            type="color"
            aria-label={`${labelOf(setting)} — اختيار من لوحة الألوان`}
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
            onChange={(e) => edit(setting, e.target.value.toUpperCase())}
            style={{ width: 52, height: 44, padding: 4, flexShrink: 0, background: C.surf, border: `1px solid ${C.border}`, borderRadius: 10, cursor: 'pointer' }}
          />
          <input type="text" dir="ltr" {...common} style={inputStyle} />
        </div>
      );
    }
    if (/description|keywords/.test(setting.key_name) || value.length > 70) {
      return <textarea rows={3} dir="auto" {...common} style={{ ...inputStyle, lineHeight: 1.7 }} />;
    }
    return <input type="text" dir="auto" {...common} style={inputStyle} />;
  };

  if (loading) return <Loader fullScreen variant="form" />;

  if (all.length === 0) {
    return (
      <div className="ss-page" dir="rtl" style={{ textAlign: 'center', paddingTop: 64, color: C.muted }}>
        <IoRefresh size={40} style={{ margin: '0 auto 14px' }} aria-hidden="true" />
        <h1 style={{ color: C.text, fontSize: 18, fontWeight: 800, margin: '0 0 6px' }}>لم تُحمَّل الإعدادات</h1>
        <p style={{ margin: '0 0 18px' }}>تحقّق من الاتصال ثم أعد المحاولة.</p>
        <Button variant="primary" onClick={fetchSettings}>إعادة المحاولة</Button>
      </div>
    );
  }

  const known = new Set(GROUPS.map((g) => g.id));
  const groups = [
    ...GROUPS.filter((g) => g.id === 'authentication' || shown(g.id).length > 0),
    ...Object.keys(settings)
      .filter((id) => !known.has(id) && shown(id).length > 0)
      .map((id) => ({ id, name: id, icon: <IoSettings />, description: '' }))
  ];
  const current = groups.find((g) => g.id === activeGroup) || groups[0];

  return (
    <div className="ss-page" dir="rtl">
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ color: C.text, fontWeight: 800, fontSize: 22, margin: 0 }}>إعدادات المنصة</h1>
        <p style={{ color: C.muted, fontSize: 13.5, margin: '4px 0 0' }}>سعر الصرف والدعم والصيانة، ثم بقية الإعدادات بمجموعاتها.</p>
      </div>

      {/* سعر الصرف — بطاقة مستقلة أعلى الصفحة: قيمتها تُضرب في كل سعر على
          المنصة، فلا تصلح حقلاً بين أربعين إعداداً */}
      <ExchangeRateCard colors={C} />

      {/* رقم واتساب الدعم ومقاطع مركز المساعدة — قائمةٌ لا تصلح حقلاً نصّياً */}
      <SupportSettingsCard colors={C} />

      {/* الأرقام التي يراها السائق حين يضغط SOS */}
      <DriverContactsCard colors={C} />

      <SnowEffectCard colors={C} />

      <div style={{ marginBottom: 24 }}>
        <MaintenanceToggle />
      </div>

      <div className="ss-setgrid">
        <nav className="ss-setnav" aria-label="مجموعات الإعدادات">
          {groups.map((group) => {
            const list = shown(group.id);
            const pending = list.filter((s) => s.key_name in edits).length;
            return (
              <button
                key={group.id}
                type="button"
                aria-current={current.id === group.id}
                onClick={(e) => {
                  setActiveGroup(group.id);
                  // من منتصف مجموعةٍ طويلة: الجديدة تبدأ من أولها
                  const grid = e.currentTarget.closest('.ss-setgrid');
                  if (grid && grid.getBoundingClientRect().top < 0) grid.scrollIntoView({ block: 'start' });
                  e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
                }}
              >
                {group.icon}
                <span>
                  {group.name}
                  {pending > 0 && <i className="ss-setdot" aria-label="فيها تغييرات غير محفوظة" />}
                  {list.length > 0 && group.id !== 'authentication' && <small>{list.length} إعداد</small>}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="ss-setbody">
          {/* يبقى مُركَّباً: الانتقال إلى مجموعةٍ أخرى لا يمحو ما كُتب فيه ولم يُحفظ */}
          <div hidden={current.id !== 'authentication'}>
            <AuthenticationSettings saved={saved} onUpdate={applySaved} />
          </div>

          {current.id !== 'authentication' && (
            <>
              <h2 style={{ color: C.text, fontWeight: 800, fontSize: 18, margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
                {current.icon}
                {current.name}
              </h2>
              {current.description && <p style={{ color: C.muted, margin: 0, fontSize: 13.5 }}>{current.description}</p>}

              <div className="ss-setlist">
                {shown(current.id).map((setting) =>
                  setting.type === 'boolean' ? (
                    <div key={setting.key_name} className="ss-setrow is-switch">
                      <span id={`set-${setting.key_name}`}>{labelOf(setting)}</span>
                      <button
                        type="button"
                        role="switch"
                        className="ss-switch is-on-green"
                        aria-labelledby={`set-${setting.key_name}`}
                        aria-checked={(edits[setting.key_name] ?? asText(setting.value)) === 'true'}
                        onClick={() =>
                          edit(setting, (edits[setting.key_name] ?? asText(setting.value)) === 'true' ? 'false' : 'true')
                        }
                      />
                    </div>
                  ) : (
                    <div key={setting.key_name} className="ss-setrow">
                      <label htmlFor={`set-${setting.key_name}`}>{labelOf(setting)}</label>
                      {renderInput(setting)}
                      {problems[setting.key_name] && (
                        <small role="alert" style={{ color: C.red, fontSize: 12.5 }}>{problems[setting.key_name]}</small>
                      )}
                    </div>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {changedKeys.length > 0 && (
        <div className="ss-savebar" role="region" aria-label="تغييرات غير محفوظة">
          <span>{changedKeys.length === 1 ? 'تغيير واحد غير محفوظ' : `تغييرات غير محفوظة: ${changedKeys.length}`}</span>
          <Button variant="secondary" onClick={() => setEdits({})} disabled={saving}>تراجع</Button>
          <Button variant="primary" onClick={handleSave} loading={saving}>حفظ</Button>
        </div>
      )}
    </div>
  );
};

export default AdminPlatformSettings;

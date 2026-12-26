// backend/src/services/driverContacts.service.ts
//
// أرقام الدعم التي يراها السائق حين يضغط SOS. يُدخلها مدير المنصّة ويعدّلها
// من «إعدادات المنصة»، وأرقام الطوارئ الرسمية ورقم المحلّ تُضاف بعدها.

import prisma from './prisma';

export const DRIVER_CONTACTS_KEY = 'driver_support_contacts';
export const MAX_DRIVER_CONTACTS = 10;

export interface DriverContact {
  label: string;
  phone: string;
  whatsapp: string | null;
  hint: string;
}

/** الأرقام العربية والفارسية تُكتب من لوحة المفاتيح نفسها ولا يتّصل بها هاتف */
const latinDigits = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const text = (raw: unknown, max: number): string => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** `+963…` أو `09…` أو رقمٌ قصير مثل 112. ويُعاد `null` لما لا يُتّصل به */
const normalizePhone = (raw: unknown): string | null => {
  const compact = latinDigits(raw).replace(/[\s\-().\u200e\u200f\u202a-\u202e]/g, '');
  return /^\+?\d{3,15}$/.test(compact) ? compact : null;
};

/** ما يفتحه `wa.me`: دوليّ بلا `+` ولا `00` */
const normalizeWhatsapp = (raw: unknown): string | null => {
  const digits = normalizePhone(raw)?.replace(/^\+/, '').replace(/^00/, '').replace(/^0(9\d{8})$/, '963$1');
  return digits && digits.length >= 9 ? digits : null;
};

/** يعيد القائمة نظيفةً أو أوّل خطأ فيها بلغةٍ يفهمها المدير */
export const parseDriverContacts = (raw: unknown): { contacts: DriverContact[]; error?: string } => {
  if (!Array.isArray(raw)) return { contacts: [], error: 'أرسل قائمة الأرقام' };
  if (raw.length > MAX_DRIVER_CONTACTS) {
    return { contacts: [], error: `أقصى عدد ${MAX_DRIVER_CONTACTS} أرقام: القائمة الطويلة تؤخّر من يحتاج المساعدة` };
  }
  const contacts: DriverContact[] = [];
  for (const [index, row] of raw.entries()) {
    const where = `الرقم ${index + 1}`;
    const label = text(row?.label, 60);
    if (!label) return { contacts: [], error: `${where}: اكتب اسماً يعرفه السائق` };
    const phone = normalizePhone(row?.phone);
    if (!phone) return { contacts: [], error: `${where} (${label}): رقم الهاتف غير صالح` };
    const wantsWhatsapp = String(row?.whatsapp ?? '').trim() !== '';
    const whatsapp = wantsWhatsapp ? normalizeWhatsapp(row.whatsapp) : null;
    if (wantsWhatsapp && !whatsapp) return { contacts: [], error: `${where} (${label}): رقم واتساب غير صالح` };
    contacts.push({ label, phone, whatsapp, hint: text(row?.hint, 80) });
  }
  return { contacts };
};

/** قيمةٌ تالفة لا تُسقط زرّ الطوارئ: تُقرأ قائمةً فارغة */
export const readDriverContacts = async (): Promise<DriverContact[]> => {
  try {
    const row = await prisma.extendedPlatformSetting.findUnique({
      where: { keyName: DRIVER_CONTACTS_KEY },
      select: { value: true }
    });
    return row ? parseDriverContacts(JSON.parse(row.value)).contacts : [];
  } catch (error) {
    console.error('Error reading driver contacts:', error);
    return [];
  }
};

export const saveDriverContacts = async (contacts: DriverContact[], userId?: string): Promise<void> => {
  const value = JSON.stringify(contacts);
  await prisma.extendedPlatformSetting.upsert({
    where: { keyName: DRIVER_CONTACTS_KEY },
    update: { value, updatedBy: userId },
    create: {
      keyName: DRIVER_CONTACTS_KEY,
      value,
      type: 'json',
      settingGroup: 'delivery',
      description: 'أرقام الدعم في زرّ SOS عند السائقين',
      isPublic: false,
      createdBy: userId,
      updatedBy: userId
    }
  });
};

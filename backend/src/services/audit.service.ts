// backend/src/services/audit.service.ts
//
// سجلّ التدقيق: من غيّر ماذا ومتى، للعمليات التي يُسأل عنها بعد وقوعها.
//
// ## ما يُسجَّل ولماذا هذه بالذات
//
// - **إعدادات الدفع:** رقم محفظة شام كاش. حسابٌ مخترق يبدّله فتذهب حوالات
//   الزبائن إلى غير التاجر — وبلا سجلّ لا يُعرف متى ولا من أين.
// - **أسعار المنتجات والأصناف:** «السعر كان أقلّ حين طلبت» نزاعٌ لا يُحسم
//   بلا تاريخ.
// - **حالة الطلب:** من ألغى، ومن أغلق، ومتى.
// - **موافقة المشرف على ترقية باقة:** مالٌ قُبض يدوياً.
//
// المخزون له سجلّه الخاص (`InventoryMovement`) فلا يتكرّر هنا.
//
// ## القواعد
//
// - **لا يُسقط العملية أبداً:** الكتابة بلا انتظار، وفشلها يُسجَّل في
//   السجلات فقط. سجلٌّ يمنع التاجر من حفظ سعره أسوأ من لا سجلّ.
// - **الفرق لا اللقطة الكاملة:** الحقول التي تغيّرت فقط، قبلها وبعدها.
// - **بلا علاقات في المخطط:** السجلّ يبقى بعد حذف ما يصفه.

import prisma from './prisma';

export interface AuditEntry {
  actorId?: string | null;
  actorRole?: string | null;
  businessType?: 'store' | 'restaurant' | null;
  businessId?: string | null;
  /** مثل `order.status` أو `product.price` أو `payment_settings.update` */
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Record<string, { from: unknown; to: unknown }> | null;
  ip?: string | null;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a == b;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

/**
 * الحقول التي تغيّرت فعلاً من `fields` — أو null إن لم يتغيّر شيء، فلا
 * يُكتب سجلٌّ لحفظٍ لم يبدّل شيئاً.
 */
export const diffFields = (
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined,
  fields: string[]
): Record<string, { from: unknown; to: unknown }> | null => {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of fields) {
    const from = before?.[field] ?? null;
    const to = after?.[field] ?? null;
    if (!same(from, to)) out[field] = { from, to };
  }
  return Object.keys(out).length ? out : null;
};

const clip = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value ? value.slice(0, max) : null;

/** يكتب السجلّ بلا انتظار — لا يرمي ولا يؤخّر من استدعاه */
export const recordAudit = (entry: AuditEntry): void => {
  void prisma.auditLog
    .create({
      data: {
        actorId: clip(entry.actorId, 64),
        actorRole: clip(entry.actorRole, 32),
        businessType: clip(entry.businessType, 16),
        businessId: clip(entry.businessId, 64),
        action: entry.action.slice(0, 64),
        entityType: entry.entityType.slice(0, 32),
        entityId: clip(entry.entityId, 64),
        changes: (entry.changes ?? undefined) as any,
        ip: clip(entry.ip, 64)
      }
    })
    .catch((error: unknown) => console.error('تعذّر تسجيل التدقيق:', entry.action, error));
};

/** من فعل — من الطلب المصادَق */
export const actorOf = (req: { user?: { id?: string; role?: string } | null; ip?: string; headers?: any }) => ({
  actorId: req.user?.id ?? null,
  actorRole: req.user?.role ?? null,
  ip: (req.headers?.['cf-connecting-ip'] as string) || req.ip || null
});

/** يسجّل تغيّر حقولٍ محدّدة إن تغيّر شيء — الاستعمال الأكثر شيوعاً */
export const auditChanges = (
  req: Parameters<typeof actorOf>[0],
  base: Omit<AuditEntry, 'changes' | 'actorId' | 'actorRole' | 'ip'>,
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined,
  fields: string[]
): void => {
  const changes = diffFields(before, after, fields);
  if (!changes) return;
  recordAudit({ ...base, ...actorOf(req), changes });
};

export default { recordAudit, auditChanges, diffFields, actorOf };

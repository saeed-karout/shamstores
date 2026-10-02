// ============================================================
// ⚠️ كودٌ ميت ومُضلِّل — Cloudflare D1.
//
// **لماذا هو ميت:** لا شيء في التطبيق يستعمله. المستهلكان الوحيدان هما
// `services/index.ts` (يُصدّره في الحُزمة الموحّدة) و`scripts/test-d1.ts`
// (سكربت تجربة). ولا مسار ولا خدمة تنادي `d1Query`.
//
// **ولماذا هو مُضلِّل:** قاعدة البيانات الفعلية **MySQL عبر Prisma**
// (`prisma/schema.prisma`، ٦٧ نموذجاً). وD1 قاعدة **SQLite** مُدارة على
// حافة Cloudflare، ولا تشغّل مخطّط Prisma/MySQL إطلاقاً — فالانتقال إليها
// ليس تبديل متغيّر بيئة بل إعادة كتابة المخطّط والاستعلامات والترحيلات.
// ووجود هذا الملف يوحي بأن الطريق ممهَّد، وأنه ليس كذلك.
//
// **والحالة الصادقة للموضوع:** سقف `jawsdb:kitefin` المجاني هو **٥ ميغابايت**
// بلا نسخ احتياطية — وهو جدار حقيقي. لكن الحلّ ليس D1، بل خطة أكبر
// (`jawsdb:leopard`) أو MySQL مُدار خارجي. راجع
// `docs/deployment/heroku.md` قسم التكلفة.
//
// ولذلك صار التشغيل يتطلّب علَماً صريحاً (`CLOUDFLARE_D1_ENABLED=true`)
// فوق متغيّرات الاعتماد — فلا يُنشَأ اتصال بلا قرار واعٍ.
//
// ملاحظة تاريخية من رأسه: «D1 is not a MySQL-compatible endpoint —
// Sequelize cannot connect directly» — وهو صحيح، لكن المشروع لا يستعمل
// Sequelize أصلاً (Prisma)، فالملاحظة نفسها تدلّ على أن الملف لم يُحدَّث
// مع انتقال المشروع.
// ============================================================

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const dbId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

export async function d1Query(sql: string, namedParameters?: Record<string, unknown>) {
  if (process.env.CLOUDFLARE_D1_ENABLED !== 'true') {
    throw new Error(
      'Cloudflare D1 غير مُفعَّل عمداً — قاعدة المنصّة MySQL عبر Prisma. ' +
        'راجع تعليق أعلى d1Service.ts قبل تفعيله، واضبط CLOUDFLARE_D1_ENABLED=true إن كان قراراً واعياً.'
    );
  }

  if (!accountId || !dbId || !apiToken) throw new Error('Cloudflare D1 is not configured. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID and CLOUDFLARE_API_TOKEN.');

  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${dbId}/query`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ sql, params: namedParameters ? Object.values(namedParameters) : [] })
  });

  const json: any = await res.json();
  if (!res.ok) {
    const msg = (json && json.errors && json.errors[0] && json.errors[0].message) || `D1 query failed (${res.status} ${res.statusText})`;
    throw new Error(msg);
  }

  if (json && json.success === false) {
    const msg = (json.errors && json.errors[0] && json.errors[0].message) || 'D1 query failed';
    throw new Error(msg);
  }

  return json;
}

export async function d1SelectAll(table: string) {
  const r = await d1Query(`SELECT * FROM ${table}`);
  return r;
}

export default { d1Query, d1SelectAll };

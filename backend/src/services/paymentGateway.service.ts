// backend/src/services/paymentGateway.service.ts
//
// ============================================================
// تحصيل اشتراكات المنصّة — مُهايئ بوّابة الدفع.
//
// ## لماذا هذا الملف موجود، ولماذا لا بوّابة مربوطة اليوم
//
// بحثٌ موسّع (سبعة عشر مزوّداً، بالمصادر) انتهى إلى نتيجة واحدة قاطعة:
// **لا بوّابة دفع خارجية واحدة تفتح حساباً لتاجر مقيماً في سوريا بلا كيان
// قانوني، وحتى لو قبلت فلا قناة تسوية تُوصل المال إلى سوريا.** والحاجز ليس
// العقوبات (رُفعت: E.O. 14312 في ١ تموز ٢٠٢٥، وإزالة لائحة سوريا من CFR
// في ٢٦ آب ٢٠٢٥، وإلغاء قانون قيصر في ١٨ كانون الأول ٢٠٢٥، وإسقاط تصنيف
// الدولة الراعية للإرهاب في ٢٤ آب ٢٠٢٦) — بل **سياسات المزوّدين المتأخّرة
// عن القانون، وانعدام قنوات التسوية المصرفية**.
//
// والمزوّدون من نوع Merchant of Record يذكرون سوريا **بالاسم**:
//   • FastSpring  → «الدول والأقاليم المحظورة» تضمّ سوريا
//   • Creem       → «Unsupported Countries» تضمّ سوريا
//   • Paddle / Lemon Squeezy → محجوبان بـCloudflare من سوريا
//   • Polar       → تسوية عبر Stripe Connect، وStripe تشترط بنكاً في بلد النشاط
//   • Chargebee   → ليست معالجاً أصلاً، وتشترط بوابةً تملكها
//
// ## والمسار الذي يعمل فعلاً — على مرحلتين
//
// **المرحلة ١ (اليوم، بلا سجل تجاري): تحصيل يدوي بمطابقة.**
//   التاجر يحوّل إلى محفظة المنصّة (شام كاش) أو نقداً، ويكتب **مرجع التحويل**
//   (`SS-XXXXXXXX` من `planPricing.paymentReferenceFor`) في ملاحظة الحوالة.
//   والمشرف يؤكّد القبض فيمرّ `adminController.approveUpgrade` الذي يسجّل
//   المدّة والمبلغ المقبوض فعلاً. وهذا هو `ManualGateway` أدناه.
//
// **المرحلة ٢ (بعد تسجيل مؤسسة فردية): تحصيل آلي عبر Paymera eGate.**
//   Paymera/Bimera شبكة دفع سورية **مرخّصة من مصرف سورية المركزي**، ولها
//   واجهة تاجر موثّقة (eGate) بـWebhook وCheckout مستضاف وحفظ بطاقات.
//   وهي المزوّد الوحيد الذي وجدنا له API حقيقياً قابلاً للاستعمال من داخل
//   سوريا.
//
//   ⚠️ **وشرطها التنظيمي هو ما يجعل المرحلة ١ ضرورية:** قرارات المركزي
//   تشترط على المتاجر الإلكترونية **إبراز السجل التجاري الساري والبطاقة
//   الضريبية** لفتح حساب بنكي تجاري والتعاقد مع محوّل دفع مرخّص. أي أن
//   المسار المحلي والسجل التجاري ليسا خيارين متوازيين — أحدهما شرطٌ للآخر.
//
// ## ما لم يُتحقَّق منه (لا تبنِ عليه قبل سؤال كتابي)
//
//   1. هل تدعم Paymera **الدفع المتكرر المبدوء من التاجر** (MIT) للاشتراكات؟
//      حقل `savedCards` يلمّح إلى حفظ البطاقة، لا إلى خصمٍ دوري. اسأل كتابياً.
//   2. ما شروط تأهيل التاجر عندها بالتحديد (هل تشترط السجل التجاري نصّاً؟).
//   3. العقود والحدود والأسعار.
//
// ولذلك `PaymeraGateway` مكتوب **بلا اختبار حقيقي**، ومُطفأ افتراضياً،
// ويُرفض تشغيله في الإنتاج قبل ضبط متغيّراته صراحةً. من يفعّله فليقرأ
// التعليق على صنفه أوّلاً.
// ============================================================

import axios from 'axios';
import env from '../config/env';

export type GatewayKind = 'manual' | 'paymera';

export interface CheckoutRequest {
  /** المبلغ بالليرة — كما حسبه `planPricing.quotePlanForMonths` */
  amountSyp: number;
  /** مرجع التحويل الفريد — يُكتب في ملاحظة الحوالة ويُطابق الواصلة */
  reference: string;
  /** وصف يظهر للدافع */
  description: string;
  /** أين يعود المتصفّح بعد الدفع */
  callbackUrl?: string;
  /** أين يُنادى الخادم بالإشعار (خادم لخادم) */
  webhookUrl?: string;
}

export interface CheckoutResult {
  ok: boolean;
  /** لا وجود له في المسار اليدوي — يُعرض للمستخدم تعليمات التحويل بدلاً منه */
  redirectUrl?: string;
  /** معرّف الدفعة عند المزوّد، يُستعمل لسؤال الحالة */
  providerRef?: string;
  /** تعليمات جاهزة للعرض (المسار اليدوي) */
  instructions?: string;
  error?: string;
}

export type PaymentStatus = 'pending' | 'accepted' | 'failed' | 'canceled' | 'unknown';

export interface PaymentGateway {
  readonly kind: GatewayKind;
  /** هل المتغيّرات مضبوطة؟ غيابها يعني إطفاء البوّابة لا سقوط الخادم */
  isConfigured(): boolean;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  getStatus(providerRef: string): Promise<PaymentStatus>;
}

// ==================== المسار اليدوي ====================

/**
 * المسار الذي يعمل اليوم — بلا مزوّد وبلا سجل تجاري.
 *
 * ليس «حلاً مؤقتاً رخيصاً»: هو المسار الوحيد المشروع المتاح الآن. وقيمته
 * كلّها في **المرجع الفريد**: بلا كود يكتبه التاجر في ملاحظة الحوالة، تصل
 * عشرات التحويلات إلى محفظةٍ واحدة فلا يُعرف أيّها لأيّ تاجر — وهذا هو
 * السبب الحقيقي في فشل التحصيل اليدوي، لا اليدويّة نفسها.
 *
 * ⚠️ **ولا تتّخذ محفظة التحصيل مصدرَ حقيقة.** شام كاش سقطت كاملةً في
 * ٨ آذار ٢٠٢٦ (عطّلت Hostinger نطاقها)، وهي تجمّد حسابات، وتوصية SMEX
 * الصريحة عدم استخدامها. سجلّك أنت — صفّ `Subscription` — هو المرجع.
 */
class ManualGateway implements PaymentGateway {
  readonly kind: GatewayKind = 'manual';

  isConfigured(): boolean {
    return true;
  }

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    return {
      ok: true,
      instructions:
        `حوّل ${request.amountSyp.toLocaleString('en-US')} ل.س إلى محفظة المنصّة، ` +
        `واكتب المرجع «${request.reference}» في ملاحظة الحوالة. ` +
        'بلا المرجع لا نستطيع مطابقة حوالفك بحسابك.'
    };
  }

  async getStatus(): Promise<PaymentStatus> {
    // لا مزوّد يسأل: الحالة يحدّدها المشرف عند تأكيد القبض
    return 'pending';
  }
}

// ==================== Paymera eGate (سوريا) ====================

/**
 * ⚠️ **غير مُختبَر على بيئة حقيقية — لا تُفعّله في الإنتاج قبل:**
 *   1. حساب تاجر مؤكَّد عند Paymera/Bimera (وهو يشترط سجلاً تجارياً).
 *   2. جواب كتابي عن الدفع المتكرر المبدوء من التاجر (merchant-initiated).
 *   3. اختبار كامل على بيئة الاختبار `egate-t.paymera.cc` أوّلاً.
 *
 * والواجهة مبنيّة على توثيق حزمة Laravel الرسمية لـeGate:
 *   - مصادقة HTTP Basic من جهة الخادم (بيانات الاعتماد لا تُكشف للمتصفّح)
 *   - إنشاء دفعة: amount, callbackURL, triggerURL (webhook), terminalId, notes, savedCards
 *   - الاستعلام: getPaymentStatus → Pending | Accepted | Failed | Canceled, مع rrn
 *   - الإلغاء: cancelPayment
 *   - الواجهة تُعيد redirectUrl لإتمام الدفع على صفحة مستضافة
 *
 * **ولا يمرّ أي مبلغ عبر هذا الملف:** التسوية تحدث عند Paymera إلى حساب
 * المنصّة البنكي، وما نفعله هنا هو إنشاء الدفعة وسؤال حالتها ثم تفعيل
 * الاشتراك — تماماً كما يفعل المشرف يدوياً اليوم.
 */
class PaymeraGateway implements PaymentGateway {
  readonly kind: GatewayKind = 'paymera';

  private get baseUrl(): string {
    return process.env.PAYMERA_BASE_URL || 'https://egate-t.paymera.cc';
  }

  private get credentials(): { user: string; pass: string; terminalId: string } {
    return {
      user: process.env.PAYMERA_USERNAME || '',
      pass: process.env.PAYMERA_PASSWORD || '',
      terminalId: process.env.PAYMERA_TERMINAL_ID || ''
    };
  }

  isConfigured(): boolean {
    const c = this.credentials;
    return Boolean(c.user && c.pass && c.terminalId);
  }

  private authHeader(): string {
    const c = this.credentials;
    return `Basic ${Buffer.from(`${c.user}:${c.pass}`).toString('base64')}`;
  }

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    if (!this.isConfigured()) {
      return { ok: false, error: 'بوّابة Paymera غير مهيّأة' };
    }

    try {
      // axios لا fetch: متوفّر في تبعيات الخادم أصلاً، ولا يعتمد على
      // تعريفات عالمية قد تغيب من إعداد الأنواع.
      const { data } = await axios.post(
        `${this.baseUrl}/api/create-payment`,
        {
          amount: request.amountSyp,
          currency: 'SYP',
          terminalId: this.credentials.terminalId,
          // ملاحظة الحوالة = المرجع، فتصله كما وصلتنا في المسار اليدوي
          notes: request.reference,
          callbackURL: request.callbackUrl,
          // إشعار خادم-لخادم: به يُفعَّل الاشتراك بلا تدخّل بشر
          triggerURL: request.webhookUrl,
          // ⚠️ غير مؤكَّد أنه يعني خصماً دورياً — راجع التعليق أعلاه
          savedCards: 1
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: this.authHeader()
          },
          timeout: 20000
        }
      );

      return {
        ok: true,
        redirectUrl: data?.redirectUrl || data?.redirect_url,
        providerRef: String(data?.paymentId || data?.id || '')
      };
    } catch (error: any) {
      const status = error?.response?.status;
      console.error('[paymera] تعذّر إنشاء الدفعة:', status || error?.message);
      return {
        ok: false,
        error: status ? `Paymera أرجع ${status}` : 'تعذّر تجهيز الدفع'
      };
    }
  }

  async getStatus(providerRef: string): Promise<PaymentStatus> {
    if (!this.isConfigured() || !providerRef) return 'unknown';

    try {
      const { data } = await axios.get(`${this.baseUrl}/api/get-payment-status`, {
        params: { paymentId: providerRef },
        headers: { Authorization: this.authHeader() },
        timeout: 15000
      });

      const raw = String(data?.status || data?.paymentStatus || '').toLowerCase();

      if (raw.includes('accept')) return 'accepted';
      if (raw.includes('fail')) return 'failed';
      if (raw.includes('cancel')) return 'canceled';
      if (raw.includes('pending')) return 'pending';
      return 'unknown';
    } catch (error) {
      console.error('[paymera] تعذّر سؤال حالة الدفعة:', error);
      return 'unknown';
    }
  }
}

// ==================== الاختيار ====================

const manual = new ManualGateway();
const paymera = new PaymeraGateway();

/**
 * البوّابة الفعّالة.
 *
 * الافتراضي `manual` **مقصود**: لا شيء يتغيّر بلا قرار صريح. وطلبُ `paymera`
 * بلا متغيّراتها يسقط إلى `manual` مع تحذير — لا يرمي، ولا يُوقف التحصيل.
 * و`isProduction` يُذكر لأن تشغيل Paymera بلا اختبار على الإنتاج قرارٌ
 * يجب أن يكون واعياً لا ضمنياً.
 */
export const getPaymentGateway = (): PaymentGateway => {
  const requested = String(process.env.PAYMENT_GATEWAY || 'manual').toLowerCase();

  if (requested !== 'paymera') return manual;

  if (!paymera.isConfigured()) {
    console.warn(
      '⚠️ [payment] PAYMENT_GATEWAY=paymera لكن متغيّرات PAYMERA_* ناقصة — أُعيد المسار اليدوي.'
    );
    return manual;
  }

  if (env.NODE_ENV === 'production' && process.env.PAYMERA_ALLOW_PRODUCTION !== 'true') {
    console.warn(
      '⚠️ [payment] Paymera مضبوطة وفي الإنتاج — لكن PAYMERA_ALLOW_PRODUCTION ليست true. ' +
        'البوّابة غير مُختبَرة على بيئة حقيقية بعد (راجع التعليق على PaymeraGateway). ' +
        'أُعيد المسار اليدوي حتى تقرّر ذلك صراحةً.'
    );
    return manual;
  }

  return paymera;
};

export const isGatewayLive = (): boolean => getPaymentGateway().kind !== 'manual';

export default { getPaymentGateway, isGatewayLive };

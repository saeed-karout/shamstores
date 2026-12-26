// backend/src/services/productOptions.service.ts
//
// خيارات المنتج — لون، مقاس، إضافات… المرجع الوحيد لشكلها وتحقّقها.
//
// **العطل الذي تسدّه:** الواجهة كانت تعرض `sizes` و`addons` لأصناف المطعم،
// وهما حقلان **لا وجود لهما في المخطط** — فلوح الخيارات يفتح دائماً فارغاً.
// والمنتجات لم يكن لها خيارات أصلاً: زبون يطلب قميصاً بلا مقاس ولا لون،
// فيتصل به التاجر ليسأل — وهو ما تُفترض المنصة أن تُغنيه عنه.
//
// **السعر يُحسب هنا لا في المتصفح.** الواجهة ترسل ما اختاره الزبون، لا كم
// يجب أن يدفع: زيادة المقاس الكبير قابلة للتزوير في الطلب لو صدّقناها.

export type OptionType = 'single' | 'multi';

export interface OptionValue {
  label: string;
  labelEn?: string;
  hex?: string;
  colorId?: string;
  /** يُضاف إلى سعر الوحدة. */
  priceDelta: number;
  /**
   * صورة تمثّل القيمة — للألوان خاصةً.
   *
   * «أزرق» كلمة؛ والأزرق الحقيقي درجات. الزبون الذي يرى الاسم وحده يطلب
   * ثم يفاجأ، والمفاجأة تعني إرجاعاً. الصورة تحسم قبل الطلب لا بعده.
   */
  image?: string | null;
}

export interface SelectedOption {
  name: string;
  nameEn?: string;
  value: string;
  valueEn?: string;
  priceDelta: number;
  colorId?: string;
  hex?: string;
}

export interface OptionGroup {
  name: string;
  nameEn?: string;
  type: OptionType;
  required: boolean;
  values: OptionValue[];
}

/** حدود تحمي الواجهة من قائمة لا تُقرأ ولا تُمرَّر */
export const MAX_GROUPS = 6;
export const MAX_VALUES = 30;

const text = (value: unknown, max: number): string =>
  String(value ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max);

export const hasValidOptionPriceDeltas = (raw: unknown): boolean => {
  let input = raw;
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      return true;
    }
  }
  if (!Array.isArray(input)) return true;

  return input.every((group) => {
    if (!group || typeof group !== 'object' || !Array.isArray((group as any).values)) return true;
    return (group as any).values.every((value: unknown) => {
      if (!value || typeof value !== 'object' || (value as any).priceDelta === undefined ||
        (value as any).priceDelta === null || (value as any).priceDelta === '') return true;
      const delta = (value as any).priceDelta;
      return typeof delta === 'number' && Number.isFinite(delta);
    });
  });
};

/**
 * يطبّع ما يرسله التاجر إلى شكل صالح للتخزين.
 *
 * يتجاهل الفاسد بدل رفض الحفظ كلّه: مجموعة بلا قيم أو قيمة بلا اسم خطأٌ
 * في الإدخال لا سبب لإسقاط تعديل المنتج بأكمله عنده.
 */
export const normalizeOptions = (raw: unknown): OptionGroup[] => {
  let input = raw;
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(input)) return [];

  const groups: OptionGroup[] = [];

  for (const item of input.slice(0, MAX_GROUPS)) {
    if (!item || typeof item !== 'object') continue;

    const name = text((item as any).name, 40);
    if (!name) continue;
    const nameEn = text((item as any).nameEn, 40);

    const rawValues = Array.isArray((item as any).values) ? (item as any).values : [];
    const seen = new Set<string>();
    const values: OptionValue[] = [];

    for (const value of rawValues.slice(0, MAX_VALUES)) {
      const label = text(value && typeof value === 'object' ? (value as any).label : value, 40);
      // التكرار يربك الزبون ويجعل الاختيار غامضاً عند الطلب
      if (!label || seen.has(label)) continue;
      seen.add(label);

      const delta = Number(
        value && typeof value === 'object' ? (value as any).priceDelta ?? 0 : 0
      );
      // الصورة رابط أو لا شيء — قيمة غير صالحة تُهمَل ولا تُسقط الحفظ
      const rawImage =
        value && typeof value === 'object' ? String((value as any).image ?? '').trim() : '';
      const image = /^https?:\/\//i.test(rawImage) || rawImage.startsWith('/') ? rawImage.slice(0, 500) : null;
      const labelEn = text(value && typeof value === 'object' ? (value as any).labelEn : '', 40);
      const rawHex = text(value && typeof value === 'object' ? (value as any).hex : '', 7);
      const hex = /^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(rawHex) ? rawHex.toUpperCase() : undefined;
      const colorId = text(value && typeof value === 'object' ? (value as any).colorId : '', 191);

      values.push({
        label,
        priceDelta: Number.isFinite(delta) ? delta : 0,
        image,
        ...(labelEn ? { labelEn } : {}),
        ...(hex ? { hex } : {}),
        ...(colorId ? { colorId } : {})
      });
    }

    if (values.length === 0) continue;

    groups.push({
      name,
      ...(nameEn ? { nameEn } : {}),
      type: (item as any).type === 'multi' ? 'multi' : 'single',
      required: (item as any).required === true,
      values
    });
  }

  return groups;
};

/** يقرأ الخيارات المخزّنة (قد تصل كنص JSON حسب مسار الحفظ) */
export const parseOptions = (stored: unknown): OptionGroup[] => normalizeOptions(stored);

export interface SelectionResult {
  ok: boolean;
  error?: string;
  /** أول مجموعة مفردة — تُخزَّن في OrderItem.size الموجود أصلاً */
  size?: string | null;
  /** بقية الاختيارات بصيغة «المجموعة: القيمة» */
  addons?: string[];
  /** ما يُضاف إلى سعر الوحدة */
  priceDelta: number;
  selectedOptions: SelectedOption[];
}

/**
 * يتحقّق من اختيار الزبون ويحسب فرق السعر.
 *
 * الاختيار يصل بصيغة `{ "اللون": "أحمر", "إضافات": ["تغليف هدية"] }`.
 */
export const validateSelection = (
  stored: unknown,
  rawSelection: unknown
): SelectionResult => {
  const groups = parseOptions(stored);
  if (groups.length === 0) return { ok: true, priceDelta: 0, size: null, addons: [], selectedOptions: [] };

  const legacyNoSelection = rawSelection === undefined || rawSelection === null;
  const selection: Record<string, unknown> = {};
  if (Array.isArray(rawSelection)) {
    for (const option of rawSelection) {
      if (!option || typeof option.name !== 'string' || typeof option.value !== 'string' ||
        !option.name.trim() || !option.value.trim()) {
        return { ok: false, error: 'الخيارات المحددة غير صالحة', priceDelta: 0, selectedOptions: [] };
      }
      const current = selection[option.name];
      selection[option.name] = current === undefined
        ? option.value
        : Array.isArray(current)
          ? [...current, option.value]
          : [current, option.value];
    }
  } else if (rawSelection && typeof rawSelection === 'object') {
    Object.assign(selection, rawSelection);
  } else if (!legacyNoSelection) {
    return { ok: false, error: 'الخيارات المحددة غير صالحة', priceDelta: 0, selectedOptions: [] };
  }

  let priceDelta = 0;
  let size: string | null = null;
  const addons: string[] = [];
  const selectedOptions: SelectedOption[] = [];
  let singleSeen = false;

  const knownNames = new Set(groups.map((group) => group.name));
  if (Object.keys(selection).some((name) => !knownNames.has(name))) {
    return { ok: false, error: 'خيار غير متاح', priceDelta: 0, selectedOptions: [] };
  }

  for (const group of groups) {
    const picked = selection[group.name];
    const labels = (Array.isArray(picked) ? picked : picked === undefined || picked === null ? [] : [picked])
      .map((value) => String(value).trim())
      .filter(Boolean);

    if (labels.length === 0) {
      if (group.required && !legacyNoSelection) {
        return { ok: false, error: `اختر «${group.name}» قبل إتمام الطلب`, priceDelta: 0, selectedOptions: [] };
      }
      continue;
    }

    // مجموعة مفردة باختيارين ليست خطأ إدخال بل محاولة تجاوز — تُرفض
    if (group.type === 'single' && labels.length > 1) {
      return { ok: false, error: `«${group.name}» يقبل خياراً واحداً`, priceDelta: 0, selectedOptions: [] };
    }
    if (new Set(labels).size !== labels.length) {
      return { ok: false, error: `الخيار مكرر في «${group.name}»`, priceDelta: 0, selectedOptions: [] };
    }

    for (const label of labels) {
      const value = group.values.find((v) => v.label === label);
      if (!value) {
        return { ok: false, error: `خيار غير متاح في «${group.name}»`, priceDelta: 0, selectedOptions: [] };
      }
      priceDelta += value.priceDelta;
      selectedOptions.push({
        name: group.name,
        ...(group.nameEn ? { nameEn: group.nameEn } : {}),
        value: label,
        ...(value.labelEn ? { valueEn: value.labelEn } : {}),
        priceDelta: value.priceDelta,
        ...(value.colorId ? { colorId: value.colorId } : {}),
        ...(value.hex ? { hex: value.hex } : {})
      });

      if (group.type === 'single' && !singleSeen) {
        // أول مجموعة مفردة تملأ عمود size القائم؛ الباقي يذهب إلى addons
        size = label;
        singleSeen = true;
      } else {
        addons.push(`${group.name}: ${label}`);
      }
    }
  }

  return { ok: true, priceDelta, size, addons, selectedOptions };
};

export default { normalizeOptions, parseOptions, validateSelection, hasValidOptionPriceDeltas, MAX_GROUPS, MAX_VALUES };

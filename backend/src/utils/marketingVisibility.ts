export const POPUP_SECTION = 'popup';

interface Section {
  sectionType: string;
  couponCode?: string | null;
  startAt?: Date | null;
  endAt?: Date | null;
}

interface PopupCoupon {
  code: string;
  startDate: Date;
  endDate: Date | null;
  usageLimit: number | null;
  usageCount: number;
}

/**
 * ما يظهر للزائر الآن من أقسامٍ محفوظة في الذاكرة.
 *
 * المواعيد تُطبَّق هنا لا في الاستعلام: القسم الذي يبدأ بعد ساعة يجب أن يظهر
 * بعد ساعة ولو لم تُقرأ القاعدة من جديد.
 *
 * والنافذة بكوبونٍ انتهى أو عُطّل أو استُنفد لا تُعرض: وعدٌ لا يُطبَّق أسوأ من
 * لا شيء. ويُرفق بها نوع الخصم وقيمته لتكتبهما الواجهة.
 */
export const visibleSections = <S extends Section, C extends PopupCoupon>(sections: S[], coupons: C[], now: Date) => {
  const live = (from?: Date | null, to?: Date | null) => (!from || from <= now) && (!to || to >= now);
  const usable = new Map(
    coupons
      .filter((c) => live(c.startDate, c.endDate) && (c.usageLimit == null || c.usageCount < c.usageLimit))
      .map((c) => [c.code, c])
  );

  return sections.flatMap((section) => {
    if (!live(section.startAt, section.endAt)) return [];
    if (section.sectionType !== POPUP_SECTION || !section.couponCode) return [section];
    const found = usable.get(section.couponCode);
    if (!found) return [];
    const { usageLimit, usageCount, startDate, ...coupon } = found;
    return [{ ...section, coupon }];
  });
};

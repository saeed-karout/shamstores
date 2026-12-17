// frontend/src/hooks/useOrderAttemptKey.ts
//
// مفتاح «محاولة الطلب» يمنع تكرار الطلب حين يضيع الردّ.
//
// زبونٌ يضغط «اطلب» والشبكة ضعيفة: الطلب يصل الخادم ويُسجَّل، لكن الردّ لا
// يصل، فيظهر خطأ ويضغط ثانية. بالمفتاح نفسه يعيد الخادم الطلب الأول بدل
// إنشاء ثانٍ (backend/src/services/orderPlacement.service.ts).
//
// المفتاح ثابتٌ ما دامت السلّة كما هي، ويتجدّد حين تتغيّر: سلّةٌ مختلفة
// طلبٌ مختلف، ولا يجوز أن يعيد لها الخادم طلباً قديماً.

import { useCallback, useEffect, useMemo, useRef } from 'react';

const newKey = (): string => {
  const c: any = typeof crypto !== 'undefined' ? crypto : null;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

export const useOrderAttemptKey = (cart: Array<{ id?: string; quantity?: number }>) => {
  const keyRef = useRef<string | null>(null);
  const signature = useMemo(
    () => cart.map((item) => `${item.id}:${item.quantity}`).join('|'),
    [cart]
  );

  useEffect(() => {
    keyRef.current = null;
  }, [signature]);

  /** المفتاح الحالي — يُنشأ عند أول محاولة ويبقى للمحاولات التالية */
  const current = useCallback(() => {
    if (!keyRef.current) keyRef.current = newKey();
    return keyRef.current;
  }, []);

  /** بعد نجاح الطلب: الطلب التالي يأخذ مفتاحاً جديداً */
  const reset = useCallback(() => {
    keyRef.current = null;
  }, []);

  return { current, reset };
};

export default useOrderAttemptKey;

// frontend/src/hooks/useRememberedView.ts
//
// العودة إلى المتجر حيث تركه الزبون: الموضع والقسم والترتيب والبحث.
//
// من نزل أربعين منتجاً وفتح واحداً ثم عاد فوجد نفسه في أوّل الصفحة لا يبحث
// عن مكانه مرّةً ثانية — يغادر. والمتصفّح وحده لا يكفي: يستعيد الموضع قبل
// أن تُرسم القائمة فيقع على صفحةٍ قصيرة.
//
// المفتاح `location.key`: لكلّ خطوةٍ في السجلّ ذاكرتها، فزيارةٌ جديدة للمتجر
// نفسه تبدأ من أعلاه.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

interface View {
  y?: number;
  ui?: unknown;
}

const MAX_VIEWS = 30;
const views = new Map<string, View>();

const jump = (y: number) => window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });

/** اختيارات الزبون عند آخر مغادرة لهذه الخطوة — أو لا شيء لزيارةٍ جديدة */
export const useRememberedUi = <T,>(): T | undefined => {
  const { key } = useLocation();
  const type = useNavigationType();
  const [ui] = useState(() => (type === 'POP' ? (views.get(key)?.ui as T | undefined) : undefined));
  return ui;
};

/** يحفظ الموضع والاختيارات عند المغادرة، ويعيد الموضع حين تجهز الصفحة */
export const useRememberedView = (ready: boolean, ui?: unknown) => {
  const { key } = useLocation();
  const type = useNavigationType();
  const keyRef = useRef(key);
  const uiRef = useRef(ui);
  const lastY = useRef<number | null>(null);
  const restored = useRef(false);
  keyRef.current = key;
  uiRef.current = ui;

  useEffect(() => {
    const onScroll = () => {
      lastY.current = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(
    () => () => {
      const previous = views.get(keyRef.current);
      views.delete(keyRef.current);
      views.set(keyRef.current, { y: lastY.current ?? previous?.y, ui: uiRef.current });
      if (views.size > MAX_VIEWS) views.delete(views.keys().next().value as string);
    },
    []
  );

  useLayoutEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const saved = type === 'POP' ? views.get(key)?.y : undefined;
    if (saved !== undefined) {
      jump(saved);
      // المتصفّح يستعيد موضعه هو بعد حدث الرجوع — فنعيد موضعنا في الإطار التالي
      window.requestAnimationFrame(() => jump(saved));
    } else if (key !== 'default') {
      // أوّل تحميلٍ للصفحة يبقى للمتصفّح (إعادة التحميل في منتصف القائمة)
      jump(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
};

export default useRememberedView;

// frontend/src/components/effects/snow/SnowLayer.tsx
//
// يشغّل الثلج فوق الصفحة التي يُركَّب فيها. لا يرسم شيئاً في شجرة React:
// المحرّك يملك لوحتيه ويزيلهما عند المغادرة.
//
// **يُحمَّل بعد أن تفرغ الصفحة** (`requestIdleCallback` ثمّ استيرادٌ كسول):
// زينةٌ لا يجوز أن تؤخّر ظهور المنتجات ولا زرّ الطلب.

import { useEffect } from 'react';
import { useSaveData } from '@/utils/saveData';
import { snowAvailable, useSnowOff } from './preference';

interface Props {
  /** محدِّد CSS للعناصر التي يستقرّ عليها الثلج — نصٌّ ثابت */
  surfaces: string;
  /** عناوين يستقرّ الثلج على حروفها */
  texts?: string;
  maxDepth?: number;
}

const whenIdle = (fn: () => void): (() => void) => {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: 2500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 900);
  return () => window.clearTimeout(id);
};

const SnowLayer = ({ surfaces, texts, maxDepth }: Props): null => {
  const off = useSnowOff();
  // «وضع توفير البيانات» يعد الزبون بواجهةٍ بلا حركة
  const saveData = useSaveData();

  useEffect(() => {
    if (off || saveData || !snowAvailable()) return undefined;
    let engine: { start(): void; stop(): void } | null = null;
    let alive = true;
    const cancel = whenIdle(() => {
      import('./engine')
        .then(({ SnowEngine }) => {
          if (!alive) return;
          engine = new SnowEngine({ surfaces, texts, maxDepth });
          engine.start();
        })
        // تعذّر تحميل الزينة لا يعني الزائر
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      cancel();
      engine?.stop();
    };
  }, [off, saveData, surfaces, texts, maxDepth]);

  return null;
};

export default SnowLayer;

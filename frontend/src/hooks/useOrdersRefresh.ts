import { MutableRefObject, useEffect } from 'react';
import type { Socket } from 'socket.io-client';

const TICK_MS = 30_000;
const CONNECTED_MS = 5 * 60_000;

/**
 * تحديث قوائم الطلبات في الخلفية.
 *
 * الطلب الجديد يصل عبر الاتصال الفوري، فإعادة تحميل القائمة كلها كل نصف
 * دقيقة تكرارٌ يستهلك حصة القاعدة من كل شاشةٍ مفتوحة. السؤال الدوريّ احتياطٌ
 * فقط: كل نصف دقيقة إن انقطع الاتصال، وكل خمس دقائق وهو قائم. وإن انقطع
 * وعاد بين سؤالين (معرّفه يتغيّر) نحدّث فوراً، فقد فاتنا ما وصل بينهما.
 */
export const useOrdersRefresh = (
  refresh: () => unknown,
  socket: MutableRefObject<Socket | null>
): void => {
  useEffect(() => {
    let last = Date.now();
    let seenId: string | undefined;
    const run = () => {
      last = Date.now();
      void refresh();
    };
    run();
    const timer = window.setInterval(() => {
      const current = socket.current?.connected ? socket.current.id : undefined;
      const steady = current !== undefined && (seenId === undefined || current === seenId);
      const missed = !steady;
      seenId = current ?? 'disconnected';
      if (missed || Date.now() - last >= CONNECTED_MS) run();
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [refresh, socket]);
};

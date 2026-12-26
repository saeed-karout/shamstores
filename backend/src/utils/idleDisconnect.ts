// backend/src/utils/idleDisconnect.ts
//
// TiDB تحاسب على مهامّها الداخلية ما دام اتصالٌ مفتوحاً: نحو ١٨ وحدة في
// الثانية بلا استعلامٍ واحد، أي ٤٧ مليوناً في الشهر من حصّةٍ قدرها ٥٠. فإذا
// سكن الموقع أغلقنا الاتصالات لتنام القاعدة، وأول استعلامٍ يفتحها من جديد
// (Prisma يعيد الاتصال وحده).

interface IdleOptions {
  idleMs: number;
  disconnect: () => Promise<unknown>;
}

export const createIdleDisconnect = ({ idleMs, disconnect }: IdleOptions) => {
  let running = 0;
  let timer: NodeJS.Timeout | null = null;
  let closing: Promise<void> | null = null;

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (running > 0) return;
      closing = disconnect()
        .then(() => undefined)
        .catch((error) => console.error('تعذّر إغلاق اتصالات القاعدة الخاملة:', error))
        .finally(() => {
          closing = null;
        });
    }, idleMs);
    timer.unref();
  };

  /**
   * يلفّ كل استعلام: لا إغلاق وفي الطريق استعلامٌ لم ينتهِ، ولا استعلام
   * يبدأ أثناء الإغلاق — محرّك Prisma يتعطّل نهائياً إن التقيا.
   */
  return async <T>(run: () => Promise<T>): Promise<T> => {
    while (closing) await closing;
    running += 1;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try {
      return await run();
    } finally {
      running -= 1;
      if (running === 0) schedule();
    }
  };
};

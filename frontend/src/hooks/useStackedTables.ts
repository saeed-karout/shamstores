// الجداول على الهاتف: كل صفٍّ بطاقة، وكل خليّةٍ باسم عمودها.
//
// اللوحة فيها أكثر من عشرين جدولاً، وعلى شاشة 375 كانت تُقصّ فلا يظهر منها إلا
// عمودان. هنا يُنسخ عنوان العمود إلى خلاياه مرّةً واحدة، والشكل في dashboard.css.

import { useEffect, type RefObject } from 'react';

const label = (root: HTMLElement) => {
  root.querySelectorAll('table').forEach((table) => {
    const heads = Array.from(table.tHead?.rows[0]?.cells || []);
    if (heads.length < 3) return;
    const names = heads.flatMap((th) => Array(th.colSpan || 1).fill((th.textContent || '').trim()) as string[]);
    table.classList.add('ss-stack');
    Array.from(table.tBodies).forEach((body) =>
      Array.from(body.rows).forEach((row) => {
        let column = 0;
        Array.from(row.cells).forEach((cell) => {
          const name = cell.colSpan > 1 ? '' : names[column] || '';
          if (cell.getAttribute('data-label') !== name) cell.setAttribute('data-label', name);
          column += cell.colSpan || 1;
        });
      })
    );
  });
};

export const useStackedTables = (ref: RefObject<HTMLElement>) => {
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof MutationObserver === 'undefined') return;
    let frame = 0;
    const run = () => {
      frame = 0;
      label(root);
    };
    // المراقبة على إضافة العناصر وحدها: وضع السمات هنا لا يعيد إطلاقها
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(run);
    });
    observer.observe(root, { childList: true, subtree: true });
    run();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref]);
};

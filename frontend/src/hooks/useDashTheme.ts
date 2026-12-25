// وضع لوحة التحكّم: نهاريّ أو ليليّ أو «حسب الجهاز».
//
// الاختيار محفوظٌ على الجهاز لا في الحساب: صاحب المحلّ قد يريد الليليّ على
// هاتفه والنهاريّ على حاسوب الكاشير.

import { useLayoutEffect, useSyncExternalStore } from 'react';

export type DashThemeChoice = 'light' | 'dark' | 'auto';

const KEY = 'ss-dash-theme';
const listeners = new Set<() => void>();
const deviceDark = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const read = (): DashThemeChoice => {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch {
    return 'auto';
  }
};

let choice = read();
const notify = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void) => {
  if (!listeners.size) {
    deviceDark?.addEventListener?.('change', notify);
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    deviceDark?.removeEventListener?.('change', notify);
    window.removeEventListener('storage', onStorage);
  };
};

// تبويبان مفتوحان على اللوحة نفسها يبقيان على وضعٍ واحد
function onStorage(event: StorageEvent) {
  if (event.key !== KEY && event.key !== null) return;
  choice = read();
  notify();
}

export const setDashTheme = (next: DashThemeChoice) => {
  choice = next;
  try {
    if (next === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    /* تخزينٌ محجوب: يبقى الاختيار حتى إغلاق التبويب */
  }
  notify();
};

export const useDashTheme = () => {
  const current = useSyncExternalStore(subscribe, () => choice, () => choice);
  const mode = useSyncExternalStore(
    subscribe,
    () => (choice === 'auto' ? (deviceDark?.matches ? 'dark' : 'light') : choice),
    () => 'light' as const
  );
  return { choice: current, mode };
};

/** يلوّن الشاشة الحاليّة بوضع اللوحة ما دامت مفتوحة */
export const useDashThemeAttribute = (enabled = true) => {
  const { mode } = useDashTheme();

  // السمة على <html> لا على عنصر اللوحة: النوافذ والقوائم تُرسم خارج شجرته أحياناً.
  // وتُرفع عند مغادرة اللوحة — واجهات المتاجر لها ألوانها.
  useLayoutEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previous = themeColor?.content;
    root.dataset.dashTheme = mode;
    if (themeColor) themeColor.content = mode === 'dark' ? '#0d1713' : '#f4f7f4';
    return () => {
      delete root.dataset.dashTheme;
      if (themeColor && previous !== undefined) themeColor.content = previous;
    };
  }, [mode, enabled]);
};

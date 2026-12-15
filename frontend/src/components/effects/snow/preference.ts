// frontend/src/components/effects/snow/preference.ts
//
// متى يهطل الثلج؟ في الشتاء وحده، ولمن لم يوقفه.
//
// **الموسم تلقائي** (كانون الأول – شباط): ثلجٌ في تموز خطأٌ لا زينة، ولا
// ينبغي أن يحتاج إطفاؤه نشراً جديداً. و`?snow=1` يُظهره للمعاينة خارج موسمه.

import { useSyncExternalStore } from 'react';
import { isSlowNetwork } from '@/utils/saveData';

const KEY = 'ss-snow-off';
const WINTER_MONTHS = [11, 0, 1];

const listeners = new Set<() => void>();
let off: boolean | null = null;

const isOff = (): boolean => {
  if (off === null) {
    try {
      off = localStorage.getItem(KEY) === '1';
    } catch {
      off = false;
    }
  }
  return off;
};

export const setSnowOff = (value: boolean): void => {
  off = value;
  try {
    if (value) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // تصفّحٌ خاصّ: يسري الاختيار حتى إغلاق الصفحة
  }
  listeners.forEach((fn) => fn());
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useSnowOff = (): boolean => useSyncExternalStore(subscribe, isOff, () => true);

/** هل الثلج ممكنٌ أصلاً لهذا الزائر الآن؟ — بصرف النظر عن اختياره */
export const snowAvailable = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (isSlowNetwork()) return false;
  if (new URLSearchParams(window.location.search).get('snow') === '1') return true;
  return WINTER_MONTHS.includes(new Date().getMonth());
};

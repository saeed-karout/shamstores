// src/main.tsx

import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './styles/dash-theme.css';
import App from './App';
import { SettingsProvider } from './hooks/SettingsContext';
import { ThemeProvider } from './context/ThemeContext';
import { registerAppServiceWorker } from './services/webPush';
// **الاستيراد وحده هو الغرض:** الوحدة تُسجّل مستمع `beforeinstallprompt`
// عند تنفيذها. وكروم يطلقه قبل أن يُركّب React شجرته، فمستمعٌ داخل
// `useEffect` يصل بعد فوات الحدث — وهو لا يُعاد إطلاقه إلا بإعادة تحميل.
import './utils/installPrompt';

/**
 * تعافٍ من أجزاء JS قديمة بعد نشر جديد.
 *
 * الأجزاء مُبصمة بالتجزئة، والنشر يحذف القديمة. تبويب مفتوح منذ ما قبل
 * النشر يطلب جزءاً لم يعد موجوداً حين ينتقل المستخدم إلى صفحة كسولة،
 * فتنكسر الصفحة بشاشة بيضاء ورسالة عن نوع MIME تبدو عطلاً في الكود.
 *
 * إعادة تحميل واحدة تجلب index.html الجديد بأسماء الأجزاء الصحيحة.
 *
 * الحارس ضروري: لو كان الفشل حقيقياً (جزء مفقود فعلاً من النشر) لدارت
 * الصفحة في حلقة إعادة تحميل لا تنتهي. مرة واحدة كل دقيقة، ثم يُترك
 * الخطأ ظاهراً ليُشخَّص.
 */
const RELOAD_KEY = 'chunk-reload-at';
const RELOAD_COOLDOWN_MS = 60_000;

/** رابط الجزء الفاشل من نصّ الخطأ — يُجلب متجاوزاً المخزن قبل إعادة التحميل */
const failedChunkUrl = (error: unknown): string | undefined =>
  /https?:\/\/\S+\/assets\/[\w.-]+/.exec(String((error as Error)?.message || error || ''))?.[0];

const reloadOnceForStaleChunk = async (error?: unknown) => {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // وضع التصفّح الخاص قد يمنع التخزين — إعادة تحميل بلا حارس أسوأ
    return;
  }
  const url = failedChunkUrl(error);
  if (url) await fetch(url, { cache: 'reload' }).catch(() => undefined);
  window.location.reload();
};

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void reloadOnceForStaleChunk((event as any).payload);
});

// React.lazy لا يمرّ دائماً بـ vite:preloadError — نلتقط الرفض مباشرةً
window.addEventListener('unhandledrejection', (event) => {
  const message = String(event.reason?.message || event.reason || '');
  if (/dynamically imported module|Importing a module script failed|MIME type/i.test(message)) {
    void reloadOnceForStaleChunk(event.reason);
  }
});

// عامل الخدمة يُسجَّل عند الإقلاع لا عند تفعيل الإشعارات.
//
// كروم لا يعرض «تثبيت التطبيق» إلا لموقعٍ عامل خدمته فعّال، وiPhone لا
// يمنح الإشعارات إلا لموقعٍ مثبَّت. فالتسجيل المتأخّر كان يقفل الحلقة:
// لا تثبيت بلا إشعارات، ولا إشعارات بلا تثبيت.
//
// بعد `render` لا قبله: التسجيل عملية شبكة، وتأخيرُ أوّل رسمةٍ لأجلها
// يُبطئ ما يراه الزبون مقابل ميزةٍ لا يحتاجها في الثانية الأولى.
void registerAppServiceWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SettingsProvider>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </SettingsProvider>
  </React.StrictMode>
);
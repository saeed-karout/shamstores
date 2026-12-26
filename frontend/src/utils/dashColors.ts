// ألوان لوحة التحكّم — مصدرٌ واحد للوضعين النهاريّ والليليّ.
//
// القيم نفسها في `styles/dash-theme.css` كقنوات RGB («8, 72, 53»)، فيبقى
// تخفيف اللون ممكناً في كل متصفّح دون `color-mix`.

const CHANNEL = /^rgb\(var\((--c-[\w-]+)\)\)$/;

/**
 * اللون بشفافية: `tint(C.accent, '20')` بديل `${C.accent}20`.
 * يقبل لون اللوحة ولون hex العاديّ معاً (شارات تأتي ألوانها من البيانات).
 */
export const tint = (color: string | undefined, hexAlpha: string): string => {
  if (!color) return 'transparent';
  const channel = CHANNEL.exec(color);
  if (channel) return `rgba(var(${channel[1]}), ${Math.round((parseInt(hexAlpha, 16) / 255) * 100) / 100})`;
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${hexAlpha}` : color;
};

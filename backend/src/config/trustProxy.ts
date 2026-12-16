// backend/src/config/trustProxy.ts
//
// من هو الزائر فعلاً؟ — أساس كل حدود المعدّل.
//
// الطلب يمرّ بمحطّتين: Cloudflare ثم موجّه Heroku. فتصل الترويسة هكذا:
// `X-Forwarded-For: <الزائر>, <حافّة Cloudflare>`. والثقة بمحطّة واحدة كانت
// تجعل `req.ip` عنوانَ **Cloudflare**: كلّ زوّار المدينة يتقاسمون حدّاً واحداً،
// فثمانية تسجيلاتٍ في ساعة تُقفل التسجيل على الجميع.
//
// **لماذا لا «محطّتان» ببساطة:** نطاق herokuapp.com مفتوح مباشرةً. من يطلبه
// بلا Cloudflare يكتب الترويسة بنفسه فيختار عنوانه، ويتجاوز كلّ حدّ. لذلك
// تُجتاز المحطّة الثانية فقط إن كانت من نطاقات Cloudflare المعلنة، ولا تُجتاز
// ثالثة أبداً.

import { BlockList, isIP } from 'net';

// https://www.cloudflare.com/ips/
const CLOUDFLARE_V4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
  '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22'
];
const CLOUDFLARE_V6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
  '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32'
];

const cloudflare = new BlockList();
const add = (cidr: string, family: 'ipv4' | 'ipv6') => {
  const [net, bits] = cidr.split('/');
  cloudflare.addSubnet(net, Number(bits), family);
};
CLOUDFLARE_V4.forEach((cidr) => add(cidr, 'ipv4'));
CLOUDFLARE_V6.forEach((cidr) => add(cidr, 'ipv6'));

export const isCloudflareAddress = (address: string): boolean => {
  const bare = address.replace(/^::ffff:/i, '');
  const family = isIP(bare);
  if (!family) return false;
  return cloudflare.check(bare, family === 4 ? 'ipv4' : 'ipv6');
};

/**
 * المحطّة ٠ موجّه Heroku، والمحطّة ١ حافّة Cloudflare إن كانت هي فعلاً.
 * وما بعدهما هو الزائر — ولو كان عنوانه من Cloudflare نفسها (تطبيق WARP).
 */
export const trustHerokuAndCloudflare = (address: string, hop: number): boolean =>
  hop === 0 || (hop === 1 && isCloudflareAddress(address));

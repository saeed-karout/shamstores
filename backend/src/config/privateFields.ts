// src/config/privateFields.ts
//
// حقولٌ لا تخرج من الخادم في أيّ ردّ، مهما نسي الاستعلام أن يستثنيها.
//
// **لماذا حاجزٌ عامّ فوق `select`:** سطرٌ واحد `include: { creator: true }`
// كان يُرسل إلى التاجر مع كل طلبٍ سجلّ حساب الزبون كاملاً — كلمة مروره
// المشفّرة ورمز جهازه ورمز ربط تيليجرام. و`select` يُصلح ذلك السطر، وهذا
// يمنع السطر التالي.

import type { Application } from 'express';

const PRIVATE_KEYS = new Set(['fcmToken', 'telegramLinkCode', 'telegramChatId']);

/** بصمة bcrypt — `password` كاسم حقلٍ في رسالة خطأٍ يبقى كما هو */
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$/;

export const dropPrivateFields = (key: string, value: unknown): unknown => {
  if (PRIVATE_KEYS.has(key)) return undefined;
  if (typeof value === 'string' && BCRYPT_HASH.test(value)) return undefined;
  return value;
};

/** يسري على كل `res.json` في التطبيق */
export const protectJsonResponses = (app: Application): void => {
  app.set('json replacer', dropPrivateFields);
};

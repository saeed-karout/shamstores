// backend/src/services/prisma.ts
// ⚠️ يجب أن يبقى استيراد config/env أولاً: هو من يضبط DATABASE_URL
// من متغيرات إضافات Heroku قبل إنشاء عميل Prisma.
import '../config/env';
import { PrismaClient } from '@prisma/client';
import { withStableOrder } from '../utils/stableOrder';

const prismaClientSingleton = (): PrismaClient => {
  const list = ({ model, args, query }: any) => query(withStableOrder(model, args, true));
  const single = ({ model, args, query }: any) => query(withStableOrder(model, args, false));
  // النوع يبقى `PrismaClient`: الإضافة تغيّر الترتيب وحده لا شكل النتائج
  return new PrismaClient().$extends({
    query: {
      $allModels: {
        findMany: list,
        findFirst: list,
        findFirstOrThrow: list,
        findUnique: single,
        findUniqueOrThrow: single
      }
    }
  }) as unknown as PrismaClient;
};

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined;
};

export const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
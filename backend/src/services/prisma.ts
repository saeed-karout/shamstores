// backend/src/services/prisma.ts
// ⚠️ يجب أن يبقى استيراد config/env أولاً: هو من يضبط DATABASE_URL
// من متغيرات إضافات Heroku قبل إنشاء عميل Prisma.
import { usesTidb } from '../config/env';
import { PrismaClient } from '@prisma/client';
import { withStableOrder } from '../utils/stableOrder';
import { createIdleDisconnect } from '../utils/idleDisconnect';
import { noteTransaction, noteWrite } from '../utils/dataCache';

// عدّاد ما قد يعيد منتجاً إلى التوفّر: مسح «أعلمني» يسأله قبل أن يوقظ القاعدة
const READS = /^(find|count|aggregate|groupBy|\$queryRaw)/;
let stockWrites = 0;
export const stockWriteCount = (): number => stockWrites;

const prismaClientSingleton = (): PrismaClient => {
  const list = ({ model, args, query }: any) => query(withStableOrder(model, args, true));
  const single = ({ model, args, query }: any) => query(withStableOrder(model, args, false));
  // النوع يبقى `PrismaClient`: الإضافة تغيّر الترتيب وحده لا شكل النتائج
  const client = new PrismaClient().$extends({
    query: {
      $allOperations: async ({ model, operation, args, query }: any) => {
        const result = await query(args);
        if (!READS.test(operation)) {
          noteWrite(model, operation);
          if (!model || model === 'Product' || model === 'StockAlert') stockWrites += 1;
        }
        return result;
      },
      $allModels: {
        findMany: list,
        findFirst: list,
        findFirstOrThrow: list,
        findUnique: single,
        findUniqueOrThrow: single
      }
    }
  });

  const idleMs = Number(process.env.DB_IDLE_DISCONNECT_MS ?? (usesTidb ? 45_000 : 0));
  const track = idleMs > 0
    ? createIdleDisconnect({ idleMs, disconnect: () => client.$disconnect() })
    : <T>(run: () => Promise<T>) => run();
  const tracked = client.$extends({
    query: { $allOperations: ({ args, query }: any) => track(() => query(args)) }
  }) as unknown as PrismaClient;

  // المعاملة تفتح اتصالها قبل أول استعلامٍ فيها، فتُحسب كلّها لا استعلاماتها
  return new Proxy(tracked, {
    get: (target, property) =>
      property === '$transaction'
        ? (...args: any[]) => noteTransaction(() => track(() => (target.$transaction as any)(...args)))
        : Reflect.get(target, property, target)
  });
};

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined;
};

export const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
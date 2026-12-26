// backend/src/utils/stableOrder.ts
//
// ترتيبٌ واحد للنتائج في كل مرّة.
//
// حين يتساوى صفّان فيما نرتّب به (أو لا نرتّب أصلاً) كانت MySQL تُرجعهما بترتيب
// المعرّف مصادفةً، وTiDB لا تضمن شيئاً: فتتبدّل مواضع المنتجات بين تحديثٍ وآخر،
// وقد يتكرّر منتجٌ في صفحتين ويغيب آخر. نضيف المعرّف فاصلاً أخيراً، هنا لا في
// كل استعلام — فالاستعلام التالي سيُكتب بلا أن يتذكّر أحد.

import { Prisma } from '@prisma/client';

type Args = Record<string, any>;

const models = new Map(
  Prisma.dmmf.datamodel.models.map((model) => [
    model.name,
    {
      idField: model.fields.find((field) => field.isId)?.name,
      relations: new Map(
        model.fields
          .filter((field) => field.kind === 'object')
          .map((field) => [field.name, { model: field.type, isList: field.isList }])
      )
    }
  ])
);

const orderWithId = (orderBy: any, idField: string): any[] => {
  const list = orderBy === undefined ? [] : Array.isArray(orderBy) ? orderBy : [orderBy];
  return list.some((entry) => entry && idField in entry) ? list : [...list, { [idField]: 'asc' }];
};

/** يعيد وسائط جديدة ولا يعدّل الأصل: بعضها ثوابت مشتركة بين الاستعلامات */
export const withStableOrder = (modelName: string, args: Args | undefined, isList: boolean): Args => {
  const model = models.get(modelName);
  const result: Args = { ...(args || {}) };
  if (!model) return result;

  // مع `distinct` يحدّد الترتيبُ أيَّ صفٍّ يبقى — ذاك قرار الاستعلام نفسه
  if (isList && model.idField && !result.distinct) {
    result.orderBy = orderWithId(result.orderBy, model.idField);
  }

  for (const key of ['include', 'select'] as const) {
    if (!result[key]) continue;
    const nested: Args = { ...result[key] };
    for (const [name, value] of Object.entries(nested)) {
      const relation = model.relations.get(name);
      if (!relation || !value) continue;
      if (value === true && !relation.isList) continue;
      nested[name] = withStableOrder(relation.model, value === true ? {} : (value as Args), relation.isList);
    }
    result[key] = nested;
  }
  return result;
};

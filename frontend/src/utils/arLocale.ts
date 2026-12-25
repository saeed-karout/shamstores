import { ar as arabic } from 'date-fns/locale';

const MONTHS = [
  'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'
];

/** أسماء الشهور كما تُقال في سوريا، وكما يكتبها `toLocaleDateString('ar-SY')` في بقية الشاشات */
export const ar: typeof arabic = {
  ...arabic,
  localize: { ...arabic.localize, month: (index: number) => MONTHS[index] } as typeof arabic.localize
};

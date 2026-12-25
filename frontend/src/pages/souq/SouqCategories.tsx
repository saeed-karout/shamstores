// frontend/src/pages/souq/SouqCategories.tsx
//
// صفحة «الأقسام» في السوق — تُفتح من الشريط السفلي (`/souq?view=cats`).
//
// ليست قائمة أسماء: كل قسمٍ بلاطةٌ بلونه، وفيها صورٌ حقيقية من منتجاته
// مروحيّة الشكل، فيرى المتسوّق ما في القسم قبل أن يدخله. القسم الأكبر
// يتصدّر بلاطةً عريضة، والبقية شبكة «بينتو» بإيقاعٍ عريضٍ/ضيّق. الأقسام
// الفارغة لا تُعرض — قسمٌ يفتح على «لا منتجات» يُفقد الثقة بالسوق.

import React, { useEffect, useMemo, useState } from 'react';
import {
  IoSearch, IoArrowBack, IoLocationOutline, IoRestaurantOutline, IoCafeOutline, IoShirtOutline,
  IoPhonePortraitOutline, IoSparklesOutline, IoBasketOutline, IoBedOutline, IoHappyOutline,
  IoMedkitOutline, IoBarbellOutline, IoBookOutline, IoGiftOutline, IoEllipsisHorizontal,
  IoGridOutline, IoStorefrontOutline
} from 'react-icons/io5';
import api from '@/services/api';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';

interface Category { code: string; name: string }
interface Governorate { code: string; name: string }

interface Props {
  categories: Category[];
  governorates: Governorate[];
  gov: string;
  govName: string;
  /** عدد المتاجر والمطاعم لكل محافظة — من ردّ قائمة المتاجر */
  govCounts: Record<string, number>;
  /** عدد الأنشطة في كل قسم — «مطاعم» تُعدّ أنشطةً لا منتجات */
  businessCounts: Record<string, number>;
  businessTotal: number;
  onPick: (code: string) => void;
  onRestaurants: () => void;
  onStores: () => void;
  onGov: (code: string) => void;
  onSearch: (q: string) => void;
}

interface Card { id: string; image: string | null; category?: string | null }

/** لون كل قسم: خلفيةٌ فاتحة ولونٌ عميق للأيقونة والعدد */
const LOOK: Record<string, { tint: string; ink: string; Icon: React.ComponentType<any> }> = {
  restaurants: { tint: '#FFE9DD', ink: '#B4410F', Icon: IoRestaurantOutline },
  cafes: { tint: '#F4E9DE', ink: '#7A4520', Icon: IoCafeOutline },
  fashion: { tint: '#FCE6F1', ink: '#B0175A', Icon: IoShirtOutline },
  electronics: { tint: '#E3EBFF', ink: '#1E46C8', Icon: IoPhonePortraitOutline },
  beauty: { tint: '#F3E6FF', ink: '#7A22C2', Icon: IoSparklesOutline },
  grocery: { tint: '#E6F5D8', ink: '#3B7419', Icon: IoBasketOutline },
  home: { tint: '#FFF1D2', ink: '#9A5B05', Icon: IoBedOutline },
  kids: { tint: '#FFE3E6', ink: '#D61F45', Icon: IoHappyOutline },
  health: { tint: '#DCF7E8', ink: '#05775A', Icon: IoMedkitOutline },
  sports: { tint: '#DFF1FD', ink: '#03679C', Icon: IoBarbellOutline },
  books: { tint: '#ECE8FE', ink: '#5520B0', Icon: IoBookOutline },
  gifts: { tint: '#FFE3EC', ink: '#B5123B', Icon: IoGiftOutline },
  other: { tint: '#ECF1EE', ink: '#3F5550', Icon: IoEllipsisHorizontal }
};
const lookOf = (code: string) => LOOK[code] || { tint: '#ECF1EE', ink: '#3F5550', Icon: IoGridOutline };

const thumb = (url: string) => getImageUrl(sizedImage(url, 'sm'));
const arabicCount = (n: number) => n.toLocaleString('ar-SY-u-nu-latn');

/** العدد مع المعدود بقواعده: منتجٌ واحد، منتجان، ٣–١٠ منتجات، ١١+ منتجاً */
const counted = (n: number, [one, two, few, many]: [string, string, string, string]) =>
  n === 1 ? one : n === 2 ? two : `${arabicCount(n)} ${n >= 3 && n <= 10 ? few : many}`;
const PRODUCTS: [string, string, string, string] = ['منتج واحد', 'منتجان', 'منتجات', 'منتجاً'];
const SECTIONS: [string, string, string, string] = ['قسم واحد', 'قسمان', 'أقسام', 'قسماً'];
const BUSINESSES: [string, string, string, string] = ['متجر واحد', 'متجران', 'متاجر ومطاعم', 'متجراً ومطعماً'];
const RESTAURANTS: [string, string, string, string] = ['مطعم واحد', 'مطعمان', 'مطاعم', 'مطعماً'];

/**
 * أيّ البلاطات عريضة: في كل مجموعةٍ من خمس، أربعٌ ضيّقة في صفّين ثم عريضة.
 * والمجموعة الأخيرة إن بقيت فيها ضيّقةٌ وحيدة صارت عريضة — وإلا تركت
 * فراغاً بجانبها في الصفّ.
 */
const isWide = (i: number, total: number) => {
  const pos = i % 5;
  if (pos === 4) return true;
  const last = i === total - 1;
  return last && pos % 2 === 0;
};

/** صورٌ مروحيّة — ثلاث على الأكثر، تميل يميناً ويساراً */
const Fan: React.FC<{ images: string[]; big?: boolean }> = ({ images, big }) =>
  images.length ? (
    <div className={`sc-fan${big ? ' is-big' : ''}`} aria-hidden>
      {images.slice(0, 3).map((src, i) => (
        <img key={src} src={thumb(src)} alt="" loading="lazy" decoding="async" style={{ ['--i' as any]: i }} />
      ))}
    </div>
  ) : null;

const SouqCategories: React.FC<Props> = ({
  categories, governorates, gov, govName, govCounts, businessCounts, businessTotal,
  onPick, onRestaurants, onStores, onGov, onSearch
}) => {
  const [cards, setCards] = useState<Card[]>([]);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [draft, setDraft] = useState('');

  // صفحةٌ واحدة من الأكثر طلباً تكفي: منها العدّادات وصور كل قسم
  useEffect(() => {
    let cancelled = false;
    api
      .get<any>('/souq/products', { gov: gov || undefined, limit: 60 })
      .then((data) => {
        if (cancelled) return;
        setCards(data.items || []);
        setCounts(data.facets?.categories || {});
      })
      .catch(() => !cancelled && setCounts({}));
    return () => {
      cancelled = true;
    };
  }, [gov]);

  const imagesOf = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const c of cards) {
      if (!c.image || !c.category) continue;
      (map[c.category] ||= []).length < 3 && map[c.category].push(c.image);
    }
    return map;
  }, [cards]);

  const tiles = useMemo(
    () =>
      categories
        .filter((c) => c.code !== 'restaurants' && (counts?.[c.code] ?? 0) > 0)
        .sort((a, b) => (counts?.[b.code] ?? 0) - (counts?.[a.code] ?? 0)),
    [categories, counts]
  );
  const productTotal = tiles.reduce((sum, c) => sum + (counts?.[c.code] ?? 0), 0);
  const restaurants = businessCounts.restaurants ?? 0;
  const [lead, ...rest] = tiles;
  // بلاطة المطاعم أوّل البلاطات الضيّقة إن وُجدت
  const offset = restaurants > 0 ? 1 : 0;
  const narrowTotal = rest.length + offset;
  const govList = governorates.filter((g) => (govCounts[g.code] ?? 0) > 0);

  return (
    <div className="sc">
      <header className="sc-head">
        <div className="ss-container">
          <h1>الأقسام</h1>
          <p>
            {counts
              ? `${counted(tiles.length, SECTIONS)} · ${counted(productTotal, PRODUCTS)} · ${counted(businessTotal, BUSINESSES)}${govName ? ` في ${govName}` : ''}`
              : 'نجهّز الأقسام…'}
          </p>
          <form
            className="sc-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) onSearch(draft.trim().slice(0, 80));
            }}
          >
            <IoSearch aria-hidden />
            <input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="عمّ تبحث اليوم؟"
              aria-label="ابحث في السوق"
              maxLength={80}
            />
          </form>
        </div>
      </header>

      <div className="ss-container sc-body">
        {govList.length > 0 && (
          <section className="sc-govs" aria-label="تسوّق من محافظتك">
            <button type="button" className="sc-gov" aria-pressed={!gov} onClick={() => onGov('')}>
              كل سوريا
            </button>
            {govList.map((g) => (
              <button key={g.code} type="button" className="sc-gov" aria-pressed={gov === g.code} onClick={() => onGov(g.code)}>
                <IoLocationOutline aria-hidden /> {g.name} <small>{arabicCount(govCounts[g.code])}</small>
              </button>
            ))}
          </section>
        )}

        {!counts ? (
          <div className="sc-grid">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className={`sc-skel${i === 0 ? ' is-lead' : ''}`} aria-hidden />)}
          </div>
        ) : (
          <div className="sc-grid">
            {lead && (() => {
              const { tint, ink, Icon } = lookOf(lead.code);
              return (
                <button
                  type="button"
                  className="sc-tile is-lead"
                  style={{ ['--tint' as any]: tint, ['--ink' as any]: ink, ['--n' as any]: 0 }}
                  onClick={() => onPick(lead.code)}
                >
                  <Icon className="sc-water" aria-hidden />
                  <span className="sc-kicker">الأكثر تنوّعاً</span>
                  <span className="sc-name">{lead.name}</span>
                  <span className="sc-count">{counted(counts[lead.code], PRODUCTS)}</span>
                  <span className="sc-go">تسوّق الآن <IoArrowBack aria-hidden /></span>
                  <Fan images={imagesOf[lead.code] || []} big />
                </button>
              );
            })()}

            {restaurants > 0 && (
              <button
                type="button"
                className={`sc-tile is-dark${isWide(0, narrowTotal) ? ' is-wide' : ''}`}
                style={{ ['--n' as any]: 1 }}
                onClick={onRestaurants}
              >
                <IoRestaurantOutline className="sc-water" aria-hidden />
                <span className="sc-badge"><IoRestaurantOutline aria-hidden /></span>
                <span className="sc-name">مطاعم</span>
                <span className="sc-count">{counted(restaurants, RESTAURANTS)} · اطلب أطباقك</span>
              </button>
            )}

            {rest.map((c, i) => {
              const { tint, ink, Icon } = lookOf(c.code);
              const wide = isWide(i + offset, narrowTotal);
              return (
                <button
                  key={c.code}
                  type="button"
                  className={`sc-tile${wide ? ' is-wide' : ''}`}
                  style={{ ['--tint' as any]: tint, ['--ink' as any]: ink, ['--n' as any]: i + 2 }}
                  onClick={() => onPick(c.code)}
                >
                  <Icon className="sc-water" aria-hidden />
                  <span className="sc-badge"><Icon aria-hidden /></span>
                  <span className="sc-name">{c.name}</span>
                  <span className="sc-count">{counted(counts[c.code], PRODUCTS)}</span>
                  <Fan images={imagesOf[c.code] || []} />
                </button>
              );
            })}
          </div>
        )}

        <section className="sc-kinds" aria-label="تصفّح حسب النشاط">
          <button type="button" className="sc-kind" onClick={onStores}>
            <IoStorefrontOutline aria-hidden />
            <span><strong>كل المتاجر</strong><small>تصفّح واجهات التجّار</small></span>
            <IoArrowBack aria-hidden />
          </button>
          <button type="button" className="sc-kind is-lime" onClick={onRestaurants}>
            <IoRestaurantOutline aria-hidden />
            <span><strong>كل المطاعم</strong><small>قوائم الطعام والطلب</small></span>
            <IoArrowBack aria-hidden />
          </button>
        </section>
      </div>
    </div>
  );
};

export default SouqCategories;

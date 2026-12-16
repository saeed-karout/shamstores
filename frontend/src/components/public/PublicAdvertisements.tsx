// frontend/src/components/public/PublicAdvertisements.tsx

import React, { useLayoutEffect, useState } from 'react';
import { getImageUrl } from '@/utils/imageHelpers';
import BannerCarousel from '@/components/storefront/BannerCarousel';
import { readThenRefresh } from '@/services/storefrontData';
import { PRO_TIER_PLANS } from '@/utils/planLabels';
import { SkeletonScope, SkeletonBlock } from '../common/Skeleton';

export interface Advertisement {
  id: string;
  title: string;
  titleEn?: string;
  description?: string;
  descriptionEn?: string;
  imageUrl: string;
  linkUrl?: string;
  position: number;
  isActive: boolean;
  startAt?: string;
  endAt?: string;
  price?: number;
  paid?: boolean;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
}

interface PublicAdvertisementsProps {
  businessId?: string;
  businessType?: 'restaurant' | 'store';
  currentPlan?: {
    name?: string;
    hasCustomDomain?: boolean;
    hasOnlineOrders?: boolean;
  };
  className?: string;
  limit?: number;
  position?: 'top' | 'bottom';
}

const PublicAdvertisements: React.FC<PublicAdvertisementsProps> = ({
  businessId,
  businessType,
  currentPlan,
  className = '',
  limit = 10,
  position = 'bottom'
}) => {
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ✅ التحقق مما إذا كان يجب إخفاء الإعلانات
  const shouldHideAds = () => {
    // إذا كانت الخطة مدفوعة (Pro أو Enterprise)، يمكن إخفاء الإعلانات
    const isPaidPlan = PRO_TIER_PLANS.has(currentPlan?.name || '') ||
                       currentPlan?.hasCustomDomain === true;
    
    console.log('📢 shouldHideAds - isPaidPlan:', isPaidPlan, 'plan:', currentPlan?.name);
    return isPaidPlan;
  };

  // محفوظةٌ دقيقة: العودة من صفحة منتجٍ ترسم البانر فوراً فلا تقفز القائمة تحته
  useLayoutEffect(
    () =>
      readThenRefresh('/advertisements/public', {
        freshFor: 60_000,
        onData: (ads) => {
          setAdvertisements(Array.isArray(ads) ? ads.slice(0, limit) : []);
          setLoading(false);
        },
        onError: (err) => {
          console.error('Error fetching advertisements:', err);
          setLoading(false);
        }
      }),
    [limit]
  );

  // ✅ إذا كان يجب إخفاء الإعلانات، لا نعرض شيئاً
  if (shouldHideAds()) {
    console.log('📢 Ads hidden due to paid plan');
    return null;
  }

  if (loading) {
    return (
      // ظلّ اللافتة بمقاسها التقريبيّ — لا قفزة حين تظهر الإعلانات
      <SkeletonScope className={className} style={{ padding: '8px 0' }}>
        <SkeletonBlock h={0} r={16} style={{ height: 'auto', aspectRatio: '16 / 6' }} />
      </SkeletonScope>
    );
  }

  if (error || advertisements.length === 0) {
    console.log('📢 No advertisements to display, error:', error, 'count:', advertisements.length);
    return null;
  }

  // بانر بعرض كامل بدل بطاقات مكدّسة: الإعلان الثاني في قائمة عمودية لا
  // يراه أحد على الجوال، والكاروسيل يمنح كل إعلان نفس الفرصة.
  return (
    <BannerCarousel
      className={className}
      slides={advertisements.map((ad) => ({
        id: ad.id,
        imageUrl: getImageUrl(ad.imageUrl),
        title: ad.title,
        subtitle: ad.description,
        linkUrl: ad.linkUrl || null
      }))}
    />
  );
};

export default PublicAdvertisements;
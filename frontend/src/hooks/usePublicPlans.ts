// frontend/src/hooks/usePublicPlans.ts
//
// الخطط الحيّة من `GET /api/plans` — تعرضها الرئيسية وصفحات الهبوط، فالسعر
// لا يُكتب في أيّ نصّ ثابت.

import { useEffect, useState } from 'react';
import api from '@/services/api';
import type { PublicPlan } from '@/components/marketing/PricingSection';

export const usePublicPlans = () => {
  const [plans, setPlans] = useState<PublicPlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api
      .get('/plans')
      .then((res: any) => {
        const list: PublicPlan[] = Array.isArray(res) ? res : res?.data || [];
        if (!cancelled) setPlans(list.filter(Boolean));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);
  return { plans, failed };
};

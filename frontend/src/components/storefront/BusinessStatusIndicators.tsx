import React, { useEffect, useState } from 'react';
import { getBusinessStatus, type BusinessStatusInput } from '@/utils/businessStatus';
import { useT } from '@/i18n/storefront';

interface Props extends BusinessStatusInput {
  compact?: boolean;
}

const BusinessStatusIndicators: React.FC<Props> = ({ compact = false, ...business }) => {
  const { t } = useT();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { isOpen, acceptingDelivery } = getBusinessStatus(business, now);
  const chip = (active: boolean): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    minHeight: compact ? 25 : 30,
    padding: compact ? '0 9px' : '0 11px',
    borderRadius: 999,
    background: active ? 'rgba(22, 163, 74, 0.12)' : 'rgba(220, 38, 38, 0.1)',
    color: active ? '#15803D' : '#B91C1C',
    fontSize: compact ? 11 : 12,
    fontWeight: 700,
    whiteSpace: 'nowrap'
  });

  return (
    <div role="status" aria-live="polite" style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
      <span style={chip(isOpen)}>
        <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />
        {isOpen ? t('مفتوح الآن') : t('مغلق الآن')}
      </span>
      <span style={chip(acceptingDelivery)}>
        <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: 'currentColor' }} />
        {acceptingDelivery ? t('يقبل طلبات التوصيل') : t('التوصيل متوقف')}
      </span>
    </div>
  );
};

export default BusinessStatusIndicators;

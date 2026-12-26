// frontend/src/components/drivers/LiveDriversPanel.tsx
//
// متابعة السائقين: من المتصل فعلاً، وأين هو، وماذا يحمل الآن.
// لوحةٌ واحدة للمتجر والمطعم ومدير المنصّة؛ الخادم يحدّد من يُعرض.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IoAlertCircle, IoCall, IoClose, IoLogoWhatsapp, IoNavigate, IoRefresh } from 'react-icons/io5';
import { activeTrip, DriverTrip, LiveDriver, LiveDrivers } from '@/hooks/useLiveDrivers';
import { calculateDistance } from '@/utils/distance';
import { formatPrice } from '@/utils/currency';
import { waLink } from '@/utils/whatsapp';
import ConnectionBadge from './ConnectionBadge';
import DriversMap from './DriversMap';
import { connectionNote, duration, formatKm, since } from './connection';

type Filter = 'all' | 'online' | 'busy' | 'lost' | 'offline';

const FILTERS: { key: Filter; label: string; match: (d: LiveDriver) => boolean }[] = [
  { key: 'all', label: 'الكل', match: () => true },
  { key: 'online', label: 'متصل', match: (d) => d.state === 'online' },
  { key: 'busy', label: 'في رحلة', match: (d) => Boolean(activeTrip(d)) },
  { key: 'lost', label: 'انقطع', match: (d) => d.state === 'lost' },
  { key: 'offline', label: 'غير متصل', match: (d) => d.state === 'offline' }
];

const STAGE = {
  assigned: 'عُيّن له ولم يقبله بعد',
  to_pickup: 'في الطريق إلى المحل',
  to_customer: 'في الطريق إلى الزبون'
} as const;

/** يحمل طلباً ولا نعرف أين هو — أول ما يجب أن يراه المدير */
const needsAttention = (d: LiveDriver): boolean => Boolean(activeTrip(d)) && (d.state !== 'online' || d.locationStale);
const rank = (d: LiveDriver): number =>
  needsAttention(d) ? 0 : activeTrip(d) ? 1 : { online: 2, lost: 3, offline: 4 }[d.state];

const targetOf = (trip: DriverTrip) => (trip.stage === 'to_customer' ? trip.dropoff : trip.pickup);

const remaining = (driver: LiveDriver, trip: DriverTrip): string | null => {
  const to = targetOf(trip);
  if (!driver.location || to.lat == null || to.lng == null) return null;
  return formatKm(calculateDistance(driver.location.lat, driver.location.lng, to.lat, to.lng));
};

const TripDetails: React.FC<{ driver: LiveDriver; trip: DriverTrip; now: number }> = ({ driver, trip, now }) => {
  const left = trip.stage === 'assigned' ? null : remaining(driver, trip);
  const elapsed = trip.acceptedAt ? now - new Date(trip.acceptedAt).getTime() : null;
  const late = elapsed !== null && trip.estimatedMinutes ? elapsed > trip.estimatedMinutes * 60_000 : false;
  const cash = !trip.isPaid && (trip.paymentMethod === 'cash' || trip.paymentMethod === 'sham_cash');
  return (
    <div className="ss-trip">
      <div className="ss-trip-head">
        <b>طلب <bdi>#{trip.orderNumber}</bdi></b>
        <span>{STAGE[trip.stage]}</span>
      </div>
      {trip.stage !== 'assigned' && (
        <ol className="ss-trip-steps">
          <li className="is-done">
            <b>قبل الطلب</b>
            <span>{since(trip.acceptedAt, now) ?? 'وقت غير مسجّل'}</span>
          </li>
          <li className={trip.stage === 'to_customer' ? 'is-done' : 'is-now'}>
            <b>استلمه من {trip.pickup.name || 'المحل'}</b>
            <span>{trip.pickedUpAt ? since(trip.pickedUpAt, now) : 'لم يسجّل الاستلام بعد'}</span>
          </li>
          <li className={trip.stage === 'to_customer' ? 'is-now' : ''}>
            <b>يسلّمه إلى {trip.dropoff.name || 'الزبون'}</b>
            <span>{trip.dropoff.address || 'بلا عنوان مكتوب'}</span>
          </li>
        </ol>
      )}
      <dl>
        {elapsed !== null && (
          <div className={late ? 'is-late' : ''}>
            <dt>مدة الرحلة</dt>
            <dd>{duration(elapsed)}{late ? ' — تجاوز الوقت المتوقع' : ''}</dd>
          </div>
        )}
        {left && (
          <div>
            <dt>{trip.stage === 'to_customer' ? 'بينه وبين الزبون' : 'بينه وبين المحل'}</dt>
            <dd>{left} بخط مستقيم</dd>
          </div>
        )}
        <div>
          <dt>{cash ? 'يقبض من الزبون' : 'قيمة الطلب'}</dt>
          <dd>{formatPrice(trip.total)}{trip.isPaid ? ' — مدفوع' : ''}</dd>
        </div>
      </dl>
      {trip.customerPhone && (
        <a className="ss-live-btn" href={`tel:${trip.customerPhone}`}><IoCall /> اتصل بالزبون</a>
      )}
    </div>
  );
};

const LiveDriversPanel: React.FC<{ live: LiveDrivers; selectedId: string | null; onSelect: (id: string | null) => void }> = ({
  live,
  selectedId,
  onSelect
}) => {
  const { drivers, loading, failed, now, refresh } = live;
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const panel = useRef<HTMLElement>(null);

  const sorted = useMemo(
    () => [...drivers].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ar')),
    [drivers]
  );
  const active = FILTERS.find((f) => f.key === filter)!;
  const listed = sorted.filter(active.match);
  const selected = drivers.find((d) => d.id === selectedId) ?? null;
  const troubled = drivers.filter(needsAttention);

  useEffect(() => {
    if (selectedId) panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selectedId]);

  if (!loading && !failed && drivers.length === 0) return null;

  const reload = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <section className="ss-live" ref={panel} aria-label="متابعة السائقين">
      <header>
        <h2>أين السائقون الآن</h2>
        <button type="button" onClick={reload} disabled={refreshing} aria-label="تحديث المواقع"><IoRefresh /></button>
      </header>

      {failed && (
        <p className="ss-live-alert"><IoAlertCircle /> <span>تعذّر تحديث المواقع. ما تراه قد يكون قديماً، ونعيد المحاولة تلقائياً.</span></p>
      )}
      {troubled.map((d) => (
        <button type="button" key={d.id} className="ss-live-alert" onClick={() => onSelect(d.id)}>
          <IoAlertCircle />
          <span>{d.name} يحمل الطلب <bdi>#{activeTrip(d)!.orderNumber}</bdi>، {connectionNote(d, now)}</span>
        </button>
      ))}

      <div className="ss-live-filters" role="group" aria-label="تصفية السائقين">
        {FILTERS.map((f) => (
          <button type="button" key={f.key} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label} <b>{drivers.filter(f.match).length}</b>
          </button>
        ))}
      </div>

      <div className="ss-live-body">
        <DriversMap drivers={selected && !listed.includes(selected) ? [...listed, selected] : listed} selectedId={selectedId} onSelect={onSelect} />

        <div className="ss-live-side">
          {selected ? (
            <div className="ss-live-card">
              <div className="ss-live-card-head">
                <div>
                  <h3>{selected.name}</h3>
                  <ConnectionBadge state={selected.state} />
                </div>
                <button type="button" onClick={() => onSelect(null)} aria-label="العودة إلى كل السائقين"><IoClose /></button>
              </div>
              <p>
                {connectionNote(selected, now)}
                {selected.isPlatform ? '، سائق المنصة' : selected.businessName ? `، ${selected.businessName}` : ''}
              </p>
              <div className="ss-live-actions">
                {selected.phone && (
                  <>
                    <a className="ss-live-btn is-main" href={`tel:${selected.phone}`}><IoCall /> اتصل به</a>
                    <a className="ss-live-btn" href={waLink(selected.phone, '')} target="_blank" rel="noreferrer"><IoLogoWhatsapp /> واتساب</a>
                  </>
                )}
                {selected.location && (
                  <a
                    className="ss-live-btn"
                    href={`https://www.google.com/maps?q=${selected.location.lat},${selected.location.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <IoNavigate /> الخرائط
                  </a>
                )}
              </div>
              {selected.trips.length === 0 ? (
                <p>لا يحمل طلباً الآن.</p>
              ) : (
                selected.trips.map((t) => <TripDetails key={t.id} driver={selected} trip={t} now={now} />)
              )}
            </div>
          ) : loading ? (
            <p className="ss-live-empty">نحمّل مواقع السائقين…</p>
          ) : listed.length === 0 ? (
            <p className="ss-live-empty">لا سائق بهذه الحالة الآن.</p>
          ) : (
            <ul>
              {listed.map((d) => {
                const trip = activeTrip(d);
                const left = trip && remaining(d, trip);
                return (
                  <li key={d.id}>
                    <button type="button" onClick={() => onSelect(d.id)}>
                      <span className="ss-live-row">
                        <b>{d.name}</b>
                        <ConnectionBadge state={d.state} />
                      </span>
                      <span>{connectionNote(d, now)}{d.businessName ? `، ${d.businessName}` : ''}</span>
                      {trip && (
                        <span className="ss-live-trip">
                          {STAGE[trip.stage]}{left ? `، بقي ${left}` : ''}، طلب <bdi>#{trip.orderNumber}</bdi>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};

export default LiveDriversPanel;

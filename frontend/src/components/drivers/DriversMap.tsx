// frontend/src/components/drivers/DriversMap.tsx
//
// خريطة السائقين. Leaflet يُحمَّل عند فتح الصفحة لا في الحزمة الأولى.
// الأسماء تُكتب كنصّ (`textContent`) لا كـHTML: الاسم يكتبه الناس.

import React, { useEffect, useRef, useState } from 'react';
import { activeTrip, LiveDriver, TripPlace } from '@/hooks/useLiveDrivers';
import { CONNECTION } from './connection';

const DAMASCUS: [number, number] = [33.5138, 36.2765];

interface Props {
  drivers: LiveDriver[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const located = (place: TripPlace): [number, number] | null =>
  place.lat != null && place.lng != null ? [place.lat, place.lng] : null;

const text = (value: string): HTMLElement => {
  const node = document.createElement('span');
  node.textContent = value;
  return node;
};

const driverPin = (driver: LiveDriver, selected: boolean): HTMLElement => {
  const node = document.createElement('div');
  node.className = `ss-pin${selected ? ' is-selected' : ''}${activeTrip(driver) ? ' is-busy' : ''}`;
  node.style.background = CONNECTION[driver.state].pin;
  node.textContent = driver.name.trim().charAt(0) || '؟';
  return node;
};

const placePin = (kind: 'pickup' | 'dropoff'): HTMLElement => {
  const node = document.createElement('div');
  node.className = `ss-place is-${kind}`;
  node.textContent = kind === 'pickup' ? 'المحل' : 'الزبون';
  return node;
};

const DriversMap: React.FC<Props> = ({ drivers, selectedId, onSelect }) => {
  const box = useRef<HTMLDivElement>(null);
  const leaflet = useRef<any>(null);
  const map = useRef<any>(null);
  const markers = useRef(new Map<string, any>());
  const trip = useRef<any>(null);
  const framed = useRef<string | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    (async () => {
      try {
        const L = (await import('leaflet')).default;
        await import('leaflet/dist/leaflet.css');
        if (cancelled || !box.current) return;
        leaflet.current = L;
        // العجلة والإصبع الواحد للصفحة لا للخريطة، وإلا علق التمرير فوقها:
        // على اللمس يحرّكها ويقرّبها إصبعان
        map.current = L.map(box.current, {
          center: DAMASCUS,
          zoom: 12,
          scrollWheelZoom: false,
          dragging: !window.matchMedia('(pointer: coarse)').matches
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© OpenStreetMap'
        }).addTo(map.current);
        trip.current = L.layerGroup().addTo(map.current);
        observer = new ResizeObserver(() => map.current?.invalidateSize());
        observer.observe(box.current);
        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
      markers.current.clear();
      framed.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const L = leaflet.current;
    const shown = new Set<string>();

    for (const driver of drivers) {
      if (!driver.location) continue;
      shown.add(driver.id);
      const at: [number, number] = [driver.location.lat, driver.location.lng];
      const icon = L.divIcon({
        className: '',
        html: driverPin(driver, driver.id === selectedId),
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });
      let marker = markers.current.get(driver.id);
      if (marker) marker.setLatLng(at).setIcon(icon);
      else {
        marker = L.marker(at, { icon, title: driver.name }).addTo(map.current);
        marker.bindTooltip(text(driver.name), { direction: 'top', offset: [0, -18] });
        marker.on('click', () => select.current(driver.id));
        markers.current.set(driver.id, marker);
      }
      marker.setZIndexOffset(driver.id === selectedId ? 1000 : driver.state === 'online' ? 100 : 0);
    }
    for (const [id, marker] of markers.current) {
      if (shown.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
    }

    trip.current.clearLayers();
    const selected = drivers.find((d) => d.id === selectedId);
    const here: [number, number] | null = selected?.location ? [selected.location.lat, selected.location.lng] : null;
    const current = selected && activeTrip(selected);
    const points: [number, number][] = here ? [here] : [];
    if (selected && current) {
      const pickup = located(current.pickup);
      const dropoff = located(current.dropoff);
      const mark = (at: [number, number] | null, kind: 'pickup' | 'dropoff') => {
        if (!at) return;
        points.push(at);
        L.marker(at, {
          icon: L.divIcon({ className: '', html: placePin(kind), iconSize: [56, 24], iconAnchor: [28, 12] }),
          interactive: false
        }).addTo(trip.current);
      };
      mark(pickup, 'pickup');
      mark(dropoff, 'dropoff');
      if (selected.trail.length > 1) {
        L.polyline(selected.trail, { color: '#2563eb', weight: 5, opacity: 0.8 }).addTo(trip.current);
      }
      const target = current.stage === 'to_pickup' ? pickup : dropoff;
      if (here && target) {
        L.polyline([here, target], { color: '#475569', weight: 2, dashArray: '6 8' }).addTo(trip.current);
      }
    }

    // تُضبط الخريطة مرّةً لكل اختيار: إعادتها مع كل نقطة تخطفها من يد من يحرّكها
    const frame = selected ? `${selected.id}:${current?.id ?? ''}:${current?.stage ?? ''}` : 'all';
    if (framed.current !== frame) {
      const all: [number, number][] = selected
        ? points
        : drivers.flatMap((d) => (d.location ? [[d.location.lat, d.location.lng] as [number, number]] : []));
      if (all.length) {
        framed.current = frame;
        map.current.fitBounds(all, { padding: [48, 48], maxZoom: 15 });
      }
    } else if (here && selected?.state === 'online' && !map.current.getBounds().contains(here)) {
      map.current.panTo(here);
    }
  }, [ready, drivers, selectedId]);

  return (
    <div className="ss-drivers-map">
      <div ref={box} dir="ltr" />
      {failed && <p>تعذّر تحميل الخريطة. حدّث الصفحة وحاول ثانيةً.</p>}
    </div>
  );
};

export default DriversMap;

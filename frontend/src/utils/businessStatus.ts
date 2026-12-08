export interface DayOpeningHours {
  open?: string;
  close?: string;
  closed?: boolean;
}

export type OpeningHours = Partial<Record<
  'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday',
  DayOpeningHours
>>;

export interface BusinessStatusInput {
  openingHours?: OpeningHours | string | null;
  deliverySettings?: { enableDelivery?: boolean } | string | null;
  timezone?: string | null;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const DAY_BY_SHORT_NAME: Record<string, (typeof DAYS)[number]> = {
  Sun: 'sunday',
  Mon: 'monday',
  Tue: 'tuesday',
  Wed: 'wednesday',
  Thu: 'thursday',
  Fri: 'friday',
  Sat: 'saturday'
};

const parseObject = <T,>(value: T | string | null | undefined): T | null => {
  if (!value) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
};

const timeInMinutes = (value?: string): number | null => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
};

const localParts = (now: Date, timezone?: string | null): { day: (typeof DAYS)[number]; minute: number } => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || undefined,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now);
    const get = (type: string) => parts.find((part) => part.type === type)?.value;
    const day = DAY_BY_SHORT_NAME[get('weekday') || ''];
    const hour = Number(get('hour'));
    const minute = Number(get('minute'));
    if (day && Number.isFinite(hour) && Number.isFinite(minute)) {
      return { day, minute: hour * 60 + minute };
    }
  } catch {
    // Invalid/unavailable time zones use the browser's local clock.
  }

  return {
    day: DAYS[now.getDay()],
    minute: now.getHours() * 60 + now.getMinutes()
  };
};

const isOpenAt = (hours: OpeningHours | null, day: (typeof DAYS)[number], minute: number): boolean => {
  if (!hours) return true;
  const today = hours[day];
  if (!today) return true;

  if (!today.closed) {
    const start = timeInMinutes(today.open);
    const end = timeInMinutes(today.close);
    if (start === null || end === null || start === end) return true;
    if (end > start && minute >= start && minute < end) return true;
    if (end < start && (minute >= start || minute < end)) return true;
  }

  const previousDay = DAYS[(DAYS.indexOf(day) + DAYS.length - 1) % DAYS.length];
  const previous = hours[previousDay];
  if (!previous || previous.closed) return false;
  const previousStart = timeInMinutes(previous.open);
  const previousEnd = timeInMinutes(previous.close);
  return previousStart !== null && previousEnd !== null &&
    previousEnd < previousStart && minute < previousEnd;
};

export const getBusinessStatus = (business: BusinessStatusInput, now = new Date()) => {
  const openingHours = parseObject<OpeningHours>(business.openingHours);
  const deliverySettings = parseObject<{ enableDelivery?: boolean }>(business.deliverySettings);
  const { day, minute } = localParts(now, business.timezone);

  return {
    isOpen: isOpenAt(openingHours, day, minute),
    acceptingDelivery: deliverySettings?.enableDelivery !== false
  };
};

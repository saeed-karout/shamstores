import prisma from './prisma';

const DEFAULT_MAX_DELIVERY_DISTANCE_KM = 50;

export const getPlatformMaxPickupDistance = async (): Promise<number> => {
  try {
    const setting = await prisma.extendedPlatformSetting.findUnique({
      where: { keyName: 'max_delivery_distance' },
      select: { value: true }
    });
    const value = Number(setting?.value);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_DELIVERY_DISTANCE_KM;
  } catch (error) {
    console.error('Error reading platform delivery distance:', error);
    return DEFAULT_MAX_DELIVERY_DISTANCE_KM;
  }
};

export const getPlatformMaxDeliveryDistance = getPlatformMaxPickupDistance;

export const calculateDeliveryDistance = (
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number => {
  const radians = (degrees: number) => degrees * (Math.PI / 180);
  const earthRadiusKm = 6371;
  const dLat = radians(toLat - fromLat);
  const dLng = radians(toLng - fromLng);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(fromLat)) * Math.cos(radians(toLat)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const DEFAULT_PLATFORM_MAX_DELIVERY_DISTANCE_KM = DEFAULT_MAX_DELIVERY_DISTANCE_KM;

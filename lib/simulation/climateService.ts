/**
 * Konum, Tarih ve Gece/Gündüz Döngüsüne Göre Dış Ortam Sıcaklığı ve Akvaryum Isı Simülatörü
 */

export interface GeoLocation {
  city: string;
  lat: number;
  lon: number;
}

export type TimeOfDay = 'day' | 'night';

const CITY_COORDINATES: Record<string, { lat: number; lon: number }> = {
  istanbul: { lat: 41.0082, lon: 28.9784 },
  ankara: { lat: 39.9334, lon: 32.8597 },
  izmir: { lat: 38.4237, lon: 27.1428 },
  antalya: { lat: 36.8969, lon: 30.7133 },
  hatay: { lat: 36.2021, lon: 36.1604 },
  trabzon: { lat: 41.0027, lon: 39.7168 },
  diyarbakir: { lat: 37.9144, lon: 40.2306 },
  erzurum: { lat: 39.9055, lon: 41.2658 },
};

const liveWeatherCache = new Map<
  string,
  { dayTemp: number; nightTemp: number; isDay: boolean; fetchedAt: number }
>();

/**
 * Şehir isminden koordinat çözer (Geocoding)
 */
export function resolveLocation(cityName: string): GeoLocation {
  const norm = cityName.trim().toLowerCase();
  const coords = CITY_COORDINATES[norm] || { lat: 39.0, lon: 35.0 };
  return {
    city: cityName,
    lat: coords.lat,
    lon: coords.lon,
  };
}

/**
 * Gerçek zamanlı hava durumu verisini çeker (Open-Meteo API)
 */
export async function fetchRealTimeWeather(
  city: string
): Promise<{ temp: number; dayTemp: number; nightTemp: number; timeOfDay: TimeOfDay } | null> {
  const norm = city.trim().toLowerCase();
  const { lat, lon } = resolveLocation(norm);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,is_day&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    const currentTemp = Number(data?.current?.temperature_2m);
    if (!Number.isFinite(currentTemp)) return null;
    const isDay = Boolean(data?.current?.is_day ?? 1);
    const maxDaily = Number(data?.daily?.temperature_2m_max?.[0]);
    const minDaily = Number(data?.daily?.temperature_2m_min?.[0]);
    const dayTemp = Number(
      (isDay ? currentTemp : Number.isFinite(maxDaily) ? maxDaily : currentTemp + 4).toFixed(1)
    );
    const nightTemp = Number(
      (!isDay ? currentTemp : Number.isFinite(minDaily) ? minDaily : currentTemp - 5).toFixed(1)
    );
    liveWeatherCache.set(norm, {
      dayTemp,
      nightTemp,
      isDay,
      fetchedAt: Date.now(),
    });
    return {
      temp: Number(currentTemp.toFixed(1)),
      dayTemp,
      nightTemp,
      timeOfDay: isDay ? 'day' : 'night',
    };
  } catch {
    return null;
  }
}

/**
 * Gerçek zamanlı önbellekten Gündüz/Gece Dış Ortam Sıcaklığını (°C) döndürür
 */
export function calculateOutdoorTemperature(
  city: string,
  _date: Date = new Date(),
  timeOfDay: TimeOfDay = 'day',
  _monthOverride?: number | null
): number {
  const norm = city.trim().toLowerCase();
  const cached = liveWeatherCache.get(norm);
  if (cached) {
    return timeOfDay === 'night' ? cached.nightTemp : cached.dayTemp;
  }
  return timeOfDay === 'day' ? 20.0 : 15.0;
}

/**
 * Dış ortam sıcaklığı ve akvaryumdaki ısıtıcılara göre suyun dengeleneceği sıcaklığı hesaplar
 * @param outdoorTemp Dış ortam sıcaklığı
 * @param heaterWattage Tanktaki toplam ısıtıcı gücü (W)
 * @param tankVolume Tank hacmi (Litre)
 * @param targetHeaterTemp Isıtıcının ayarlandığı hedef sıcaklık (varsayılan 25°C)
 */
export function calculateWaterTemperature(
  outdoorTemp: number,
  heaterWattage: number = 0,
  tankVolume: number = 100,
  targetHeaterTemp: number = 25.0
): number {
  // Isıtıcı yoksa ev içi ortam sıcaklığına (outdoorTemp + 10°C ev içi yalıtım payı) yakınsar
  const roomTemp = outdoorTemp + 10.0;

  if (heaterWattage <= 0) {
    return Number(Math.max(4, Math.min(38, roomTemp)).toFixed(1));
  }

  // Isıtıcı kapasitesi: 1 Watt/Litre genelde +5°C ile +8°C kaldırabilir
  const heatingPowerRatio = heaterWattage / Math.max(20, tankVolume);
  const maxHeatingLift = heatingPowerRatio * 6.5; // örn: 100W/100L = +6.5°C fark yapabilir

  if (roomTemp >= targetHeaterTemp) {
    // Oda zaten hedeften sıcaksa ısıtıcı devreye girmez
    return Number(Math.max(4, Math.min(38, roomTemp)).toFixed(1));
  }

  // Isıtıcı gücü yetiyorsa hedef sıcaklığa kilitlenir, yetmiyorsa yükselebildiği kadar yükselir
  const achievedTemp = Math.min(targetHeaterTemp, roomTemp + maxHeatingLift);
  return Number(Math.max(4, Math.min(38, achievedTemp)).toFixed(1));
}

import { OFFLINE_GEO_CITIES } from './geo-data'

const EARTH_RADIUS_KM = 6371
const MAX_CITY_MATCH_KM = 150
const DEG_TO_RAD = Math.PI / 180

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD
  const dLon = (lon2 - lon1) * DEG_TO_RAD
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const a =
    sinLat * sinLat +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * sinLon * sinLon
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return EARTH_RADIUS_KM * c
}

/**
 * Resolves GPS coordinates offline against `OFFLINE_GEO_CITIES` within 150 km,
 * falling back to formatted DMS-style decimal coordinates when far from listed cities.
 */
export function resolveOfflineLocation(
  lat: number,
  lon: number,
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): string {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return ''
  }

  let bestCity: (typeof OFFLINE_GEO_CITIES)[number] | null = null
  let bestDistKm = Infinity

  for (const city of OFFLINE_GEO_CITIES) {
    const dist = haversineKm(lat, lon, city[0], city[1])
    if (dist < bestDistKm) {
      bestDistKm = dist
      bestCity = city
    }
  }

  if (bestCity && bestDistKm <= MAX_CITY_MATCH_KM) {
    return locale === 'en-US'
      ? `${bestCity[2]} · ${bestCity[3]}`
      : `${bestCity[4]} · ${bestCity[5]}`
  }

  const latDir = lat >= 0 ? 'N' : 'S'
  const lonDir = lon >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`
}

import { resolveOfflineLocation } from '@silverfix/core'
import type { Locale } from '../../types/studio'

/**
 * Lazy-loaded offline GPS reverse geocoder backed by @silverfix/core's bundled city index.
 * Kept in its own dynamic module so Vite splits the offline city coordinate table out of the initial bundle.
 */
export function resolveLocationFromGps(
  latitude: number,
  longitude: number,
  locale: Locale = 'zh-CN',
): string {
  return resolveOfflineLocation(latitude, longitude, locale)
}

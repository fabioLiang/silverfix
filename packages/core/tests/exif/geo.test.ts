import { describe, expect, it } from 'vitest'
import { OFFLINE_GEO_CITIES, resolveOfflineLocation } from '../../src/exif'

describe('Offline GPS reverse-geocoding', () => {
  it('provides at least 240 global and Chinese photography cities in OFFLINE_GEO_CITIES', () => {
    expect(OFFLINE_GEO_CITIES.length).toBeGreaterThanOrEqual(240)
  })

  it('resolves major Chinese and global cities in zh-CN and en-US locales', () => {
    expect(resolveOfflineLocation(30.27, 120.15, 'zh-CN')).toBe('杭州 · 中国')
    expect(resolveOfflineLocation(30.27, 120.15, 'en-US')).toBe('Hangzhou · China')

    expect(resolveOfflineLocation(-33.87, 151.21, 'zh-CN')).toBe('悉尼 · 澳大利亚')
    expect(resolveOfflineLocation(-33.87, 151.21, 'en-US')).toBe('Sydney · Australia')

    expect(resolveOfflineLocation(35.68, 139.77, 'zh-CN')).toBe('东京 · 日本')
    expect(resolveOfflineLocation(35.68, 139.77, 'en-US')).toBe('Tokyo · Japan')

    expect(resolveOfflineLocation(48.86, 2.35, 'zh-CN')).toBe('巴黎 · 法国')
    expect(resolveOfflineLocation(48.86, 2.35, 'en-US')).toBe('Paris · France')
  })

  it('falls back to formatted coordinates when outside the 150 km match radius', () => {
    expect(resolveOfflineLocation(0, 0, 'zh-CN')).toBe('0.00°N, 0.00°E')
    expect(resolveOfflineLocation(0, 0, 'en-US')).toBe('0.00°N, 0.00°E')
    expect(resolveOfflineLocation(-45.123, -123.456, 'en-US')).toBe('45.12°S, 123.46°W')
  })

  it('guards NaN and out-of-range coordinates gracefully', () => {
    expect(resolveOfflineLocation(Number.NaN, 120)).toBe('')
    expect(resolveOfflineLocation(30, Number.POSITIVE_INFINITY)).toBe('')
    expect(resolveOfflineLocation(95, 10)).toBe('')
    expect(resolveOfflineLocation(30, -185)).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import type { ExifData } from '../../src/types'
import {
  BRAND_REGISTRY,
  BUILTIN_EXIF_FIELDS,
  createDefaultFieldOverrides,
  extractTemplateTokens,
  formatExifDate,
  formatShutterSpeed,
  normalizeExif,
  resolveBrandInfo,
  toRoman,
} from '../../src/exif'

describe('BUILTIN_EXIF_FIELDS & template field helpers', () => {
  it('defines all 16 built-in EXIF fields in canonical order', () => {
    expect(BUILTIN_EXIF_FIELDS).toHaveLength(16)
    expect(BUILTIN_EXIF_FIELDS.map((f) => f.key)).toEqual([
      'PersonalSign',
      'Make',
      'Model',
      'LensMake',
      'LensModel',
      'ExposureTime',
      'FNumber',
      'ISO',
      'FocalLength',
      'FocalLengthIn35mmFormat',
      'ExposureProgram',
      'DateTimeOriginal',
      'ExposureCompensation',
      'MeteringMode',
      'WhiteBalance',
      'Location',
    ])
    for (const field of BUILTIN_EXIF_FIELDS) {
      expect(field.labelZh.length).toBeGreaterThan(0)
      expect(field.labelEn.length).toBeGreaterThan(0)
      expect(field.defaultValue).toBe('')
    }
  })

  it('creates default field overrides for all 16 fields', () => {
    const overrides = createDefaultFieldOverrides()
    expect(Object.keys(overrides)).toHaveLength(16)
    for (const field of BUILTIN_EXIF_FIELDS) {
      expect(overrides[field.key]).toMatchObject({
        key: field.key,
        visible: true,
        enabled: false,
        forceOverride: false,
        type: 'text',
        value: '',
      })
    }
  })

  it('extracts deduplicated template tokens supporting ASCII and Chinese keys', () => {
    const tokens = extractTemplateTokens(
      '{Make} {Model} · {FocalLength}mm f/{FNumber} {Make} {个性签名} {Custom_1}',
    )
    expect(tokens).toEqual([
      { raw: '{Make}', key: 'Make' },
      { raw: '{Model}', key: 'Model' },
      { raw: '{FocalLength}', key: 'FocalLength' },
      { raw: '{FNumber}', key: 'FNumber' },
      { raw: '{个性签名}', key: '个性签名' },
      { raw: '{Custom_1}', key: 'Custom_1' },
    ])
    expect(extractTemplateTokens('')).toEqual([])
    expect(extractTemplateTokens('No tokens here')).toEqual([])
  })
})

describe('BRAND_REGISTRY & resolveBrandInfo', () => {
  const EXPECTED_BRANDS = [
    'canon',
    'sony',
    'nikon',
    'fujifilm',
    'leica',
    'hasselblad',
    'dji',
    'panasonic',
    'olympus',
    'pentax',
    'ricoh',
    'sigma',
    'apple',
    'xiaomi',
    'vivo',
    'oppo',
    'huawei',
    'insta360',
    'zeiss',
    'samsung',
    'gopro',
    'kodak',
  ]

  it('contains all 22 brands with subpath-safe relative logo paths', () => {
    expect(Object.keys(BRAND_REGISTRY)).toHaveLength(22)
    for (const key of EXPECTED_BRANDS) {
      const brand = BRAND_REGISTRY[key]
      expect(brand).toBeDefined()
      expect(brand.key).toBe(key)
      expect(brand.darkLogoPath).toBe(`logos/${key}-dark.svg`)
      expect(brand.lightLogoPath).toBe(`logos/${key}-light.svg`)
      expect(brand.darkLogoPath.startsWith('/')).toBe(false)
      expect(brand.lightLogoPath.startsWith('/')).toBe(false)
    }
  })

  it('resolves brands across make and model aliases case-insensitively', () => {
    expect(resolveBrandInfo('NIKON CORPORATION')?.key).toBe('nikon')
    expect(resolveBrandInfo('OM Digital Solutions')?.key).toBe('olympus')
    expect(resolveBrandInfo('OLYMPUS IMAGING CORP.')?.key).toBe('olympus')
    expect(resolveBrandInfo('LEICA CAMERA AG')?.key).toBe('leica')
    expect(resolveBrandInfo('RICOH IMAGING')?.key).toBe('ricoh')
    expect(resolveBrandInfo('RICOH IMAGING COMPANY, LTD.', 'PENTAX K-1')?.key).toBe('pentax')
    expect(resolveBrandInfo(undefined, 'ILCE-7M4')?.key).toBe('sony')
    expect(resolveBrandInfo(undefined, 'EOS R5')?.key).toBe('canon')
    expect(resolveBrandInfo('Hasselblad', 'X2D 100C')?.key).toBe('hasselblad')
    expect(resolveBrandInfo('Apple', 'iPhone 16 Pro')?.key).toBe('apple')
    expect(resolveBrandInfo('HUAWEI', 'Pura 70 Ultra')?.key).toBe('huawei')
    expect(resolveBrandInfo('XMAGE', 'Mate 60 Pro')?.key).toBe('huawei')
    expect(resolveBrandInfo('HONOR', 'Magic6 Pro')?.key).toBe('huawei')
    expect(resolveBrandInfo('Insta360', 'X4')?.key).toBe('insta360')
    expect(resolveBrandInfo('Arashi Vision', 'Insta360 Ace Pro')?.key).toBe('insta360')
    expect(resolveBrandInfo('ZEISS', 'ZX1')?.key).toBe('zeiss')
    expect(resolveBrandInfo('Carl Zeiss', 'ZX1')?.key).toBe('zeiss')
    expect(resolveBrandInfo('samsung', 'SM-S928B')?.key).toBe('samsung')
    expect(resolveBrandInfo(undefined, 'SM-S918B')?.key).toBe('samsung')
    expect(resolveBrandInfo(undefined, 'Galaxy S24 Ultra')?.key).toBe('samsung')
    expect(resolveBrandInfo('GoPro', 'HERO13 Black')?.key).toBe('gopro')
    expect(resolveBrandInfo(undefined, 'HERO12 Black')?.key).toBe('gopro')
    expect(resolveBrandInfo('EASTMAN KODAK COMPANY', 'KODAK PIXPRO AZ528')?.key).toBe('kodak')
    expect(resolveBrandInfo('Kodak', 'EASYSHARE Z990')?.key).toBe('kodak')
    expect(resolveBrandInfo('Unknown Maker', 'Mystery Cam')).toBeNull()
    expect(resolveBrandInfo(undefined, undefined)).toBeNull()
  })
})

describe('toRoman, formatShutterSpeed, formatExifDate', () => {
  it('converts numbers 1..10 to Roman numerals', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(toRoman)).toEqual([
      'I',
      'II',
      'III',
      'IV',
      'V',
      'VI',
      'VII',
      'VIII',
      'IX',
      'X',
    ])
    expect(toRoman(0)).toBe('')
    expect(toRoman(-2)).toBe('')
    expect(toRoman(Number.NaN)).toBe('')
  })

  it('formats shutter speed numbers and preserves valid fraction strings', () => {
    expect(formatShutterSpeed(0.0008)).toBe('1/1250')
    expect(formatShutterSpeed(0.0005)).toBe('1/2000')
    expect(formatShutterSpeed(0.5)).toBe('1/2')
    expect(formatShutterSpeed(1 / 3)).toBe('1/3')
    expect(formatShutterSpeed(4)).toBe('4')
    expect(formatShutterSpeed(4.0)).toBe('4')
    expect(formatShutterSpeed(1.5)).toBe('1.5')
    expect(formatShutterSpeed('1/1250')).toBe('1/1250')
    expect(formatShutterSpeed('0.0008')).toBe('1/1250')
    expect(formatShutterSpeed('4.000')).toBe('4')
    expect(formatShutterSpeed(undefined)).toBe('')
    expect(formatShutterSpeed(0)).toBe('')
  })

  it('formats EXIF dates from Date, EXIF string, ISO string, and timestamps', () => {
    expect(formatExifDate('2026:10:18 17:42:15')).toBe('2026/10/18 17:42:15')
    expect(formatExifDate('2026-09-05T16:18:09')).toBe('2026/09/05 16:18:09')
    expect(formatExifDate(new Date(2026, 10, 22, 22, 35, 40))).toBe('2026/11/22 22:35:40')

    const tsDate = new Date(2026, 0, 15, 8, 5, 9)
    expect(formatExifDate(tsDate.getTime())).toBe('2026/01/15 08:05:09')
    expect(formatExifDate(Math.floor(tsDate.getTime() / 1000))).toBe('2026/01/15 08:05:09')

    expect(formatExifDate(undefined)).toBe('')
    expect(formatExifDate('not-a-date')).toBe('')
  })
})

describe('normalizeExif', () => {
  it('deduplicates Canon model prefix by default and respects stripBrandFromModel=false', () => {
    const raw: ExifData = {
      Make: 'Canon Inc.',
      Model: 'Canon EOS R5',
      FNumber: '1.2',
      ExposureTime: '0.0005',
      ExposureProgram: '3',
    }
    const res = normalizeExif(raw)
    expect(res.brandKey).toBe('canon')
    expect(res.normalized.Make).toBe('Canon')
    expect(res.normalized.Model).toBe('EOS R5')
    expect(res.normalized.FNumber).toBe('1.2')
    expect(res.normalized.ExposureTime).toBe('1/2000')
    expect(res.normalized.ExposureProgram).toBe('A')

    const keepBrand = normalizeExif(raw, { stripBrandFromModel: false })
    expect(keepBrand.normalized.Model).toBe('Canon EOS R5')
  })

  it('stylizes Nikon Z and Roman numeral suffixes and respects stylizeNikonZ=false', () => {
    const raw: ExifData = {
      Make: 'NIKON CORPORATION',
      Model: 'NIKON Z 6_2',
      FNumber: '4.0',
      FocalLength: '24.0',
      FocalLengthIn35mmFormat: '24',
      ExposureTime: '4',
      ExposureProgram: '1',
      WhiteBalance: '0',
      MeteringMode: '5',
    }
    const res = normalizeExif(raw)
    expect(res.brandKey).toBe('nikon')
    expect(res.normalized.Make).toBe('NIKON')
    expect(res.normalized.Model).toBe('ℤ 6 II')
    expect(res.normalized.FNumber).toBe('4')
    expect(res.normalized.FocalLength).toBe('24')
    expect(res.normalized.FocalLengthIn35mmFormat).toBe('24')
    expect(res.normalized.ExposureTime).toBe('4')
    expect(res.normalized.ExposureProgram).toBe('M')
    expect(res.normalized.WhiteBalance).toBe('Auto')
    expect(res.normalized.MeteringMode).toBe('Pattern')

    const plainZ = normalizeExif(raw, { stylizeNikonZ: false })
    expect(plainZ.normalized.Model).toBe('Z 6 II')

    expect(normalizeExif({ Make: 'NIKON CORPORATION', Model: 'NIKON Z 6_3' }).normalized.Model).toBe(
      'ℤ 6 III',
    )
  })

  it('converts Sony ILCE- models to α prefix', () => {
    const res = normalizeExif({
      Make: 'SONY',
      Model: 'ILCE-7M4',
      ExposureProgram: '2',
      WhiteBalance: '1',
    })
    expect(res.brandKey).toBe('sony')
    expect(res.normalized.Model).toBe('α7M4')
    expect(res.normalized.ExposureProgram).toBe('P')
    expect(res.normalized.WhiteBalance).toBe('Manual')
  })

  it('strips corporate suffixes from Make and handles empty EXIF and Location cleanly', () => {
    expect(normalizeExif({ Make: 'LEICA CAMERA AG' }).normalized.Make).toBe('LEICA')
    expect(normalizeExif({ Make: 'RICOH IMAGING COMPANY, LTD.' }).normalized.Make).toBe('RICOH')
    expect(normalizeExif({ Make: 'OLYMPUS IMAGING CORP.' }).normalized.Make).toBe('OLYMPUS')
    expect(normalizeExif({ Location: '  杭州 · 中国\0 ' }).normalized.Location).toBe('杭州 · 中国')

    const empty = normalizeExif({})
    expect(empty.brandKey).toBeNull()
    expect(empty.normalized).toEqual({})
  })

  it('deduplicates leading brand prefixes for the 6 new brands without stripping model tokens', () => {
    expect(normalizeExif({ Make: 'HUAWEI', Model: 'HUAWEI Pura 70 Ultra' }).normalized.Model).toBe(
      'Pura 70 Ultra',
    )
    expect(
      normalizeExif({ Make: 'HUAWEI', Model: 'HUAWEI Pura 70 Ultra' }, { stripBrandFromModel: false })
        .normalized.Model,
    ).toBe('HUAWEI Pura 70 Ultra')
    expect(normalizeExif({ Make: 'HONOR', Model: 'Magic6 Pro' }).normalized.Model).toBe('Magic6 Pro')
    expect(
      normalizeExif({ Make: 'Arashi Vision', Model: 'Insta360 Ace Pro' }).normalized.Model,
    ).toBe('Ace Pro')
    expect(normalizeExif({ Make: 'Carl Zeiss', Model: 'Carl Zeiss ZX1' }).normalized.Model).toBe('ZX1')
    expect(normalizeExif({ Make: 'ZEISS', Model: 'ZX1' }).normalized.Model).toBe('ZX1')
    expect(normalizeExif({ Make: 'samsung', Model: 'SM-S928B' }).normalized.Model).toBe('SM-S928B')
    expect(normalizeExif({ Make: 'SAMSUNG', Model: 'SAMSUNG NX1' }).normalized.Model).toBe('NX1')
    expect(normalizeExif({ Make: 'GoPro', Model: 'GoPro HERO13 Black' }).normalized.Model).toBe(
      'HERO13 Black',
    )
    expect(normalizeExif({ Make: 'GoPro', Model: 'HERO12 Black' }).normalized.Model).toBe(
      'HERO12 Black',
    )
    const kodak = normalizeExif({
      Make: 'EASTMAN KODAK COMPANY',
      Model: 'KODAK PIXPRO AZ528',
    })
    expect(kodak.brandKey).toBe('kodak')
    expect(kodak.normalized.Make).toBe('EASTMAN KODAK')
    expect(kodak.normalized.Model).toBe('PIXPRO AZ528')
    expect(normalizeExif({ Make: 'HUAWEI', Model: 'HUAWEI' }).normalized.Model).toBe('HUAWEI')
  })
})

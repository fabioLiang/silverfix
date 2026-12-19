import type { ExifData } from '../types'
import { resolveBrandInfo } from './brand-registry'

const ROMAN_NUMERALS: Array<[number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
]

export function toRoman(num: number): string {
  if (!Number.isFinite(num)) {
    return ''
  }
  let n = Math.trunc(num)
  if (n <= 0 || n > 3999) {
    return ''
  }
  let result = ''
  for (const [value, symbol] of ROMAN_NUMERALS) {
    while (n >= value) {
      result += symbol
      n -= value
    }
  }
  return result
}

function cleanString(value: string | undefined): string {
  if (typeof value !== 'string') {
    return ''
  }
  return value.replace(/\0+/g, '').trim()
}

function formatCleanNumber(n: number, maxDecimals = 2): string {
  if (!Number.isFinite(n)) {
    return ''
  }
  const rounded = Number(n.toFixed(maxDecimals))
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function formatShutterSpeed(v: number | string | undefined): string {
  if (v === undefined || v === null) {
    return ''
  }

  if (typeof v === 'string') {
    const trimmed = cleanString(v)
    if (!trimmed) {
      return ''
    }

    const fractionMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*s?$/i)
    if (fractionMatch) {
      const numerator = Number(fractionMatch[1])
      const denominator = Number(fractionMatch[2])
      if (Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0 && numerator > 0) {
        if (numerator < denominator && Number.isInteger(numerator) && Number.isInteger(denominator)) {
          return `${numerator}/${denominator}`
        }
        return formatShutterSpeed(numerator / denominator)
      }
      return `${fractionMatch[1]}/${fractionMatch[2]}`
    }

    const numericCandidate = trimmed.replace(/\s*s(?:ec(?:onds?)?)?$/i, '').trim()
    const parsed = Number(numericCandidate)
    if (!Number.isFinite(parsed)) {
      return trimmed
    }
    return formatShutterSpeed(parsed)
  }

  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v <= 0) {
      return ''
    }
    if (v < 1) {
      const denom = Math.max(1, Math.round(1 / v))
      return `1/${denom}`
    }
    return formatCleanNumber(v, 2)
  }

  return ''
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDateParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): string {
  const y = String(year).padStart(4, '0')
  return `${y}/${pad2(month)}/${pad2(day)} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`
}

export function formatExifDate(v: Date | string | number | undefined): string {
  if (v === undefined || v === null || v === '') {
    return ''
  }

  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) {
      return ''
    }
    return formatDateParts(
      v.getFullYear(),
      v.getMonth() + 1,
      v.getDate(),
      v.getHours(),
      v.getMinutes(),
      v.getSeconds(),
    )
  }

  if (typeof v === 'number') {
    if (!Number.isFinite(v)) {
      return ''
    }
    const ms = Math.abs(v) < 1e11 ? v * 1000 : v
    const date = new Date(ms)
    return formatExifDate(date)
  }

  const trimmed = cleanString(String(v))
  if (!trimmed) {
    return ''
  }

  // Handle EXIF 'YYYY:MM:DD HH:MM:SS' and local date strings without timezone offsets
  const exifMatch = trimmed.match(
    /^(\d{4})[:/-](\d{1,2})[:/-](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2}):(\d{1,2})(?:\.\d+)?)?$/,
  )
  if (exifMatch) {
    const year = Number(exifMatch[1])
    const month = Number(exifMatch[2])
    const day = Number(exifMatch[3])
    const hour = exifMatch[4] ? Number(exifMatch[4]) : 0
    const minute = exifMatch[5] ? Number(exifMatch[5]) : 0
    const second = exifMatch[6] ? Number(exifMatch[6]) : 0
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59 &&
      second >= 0 &&
      second <= 59
    ) {
      return formatDateParts(year, month, day, hour, minute, second)
    }
    return ''
  }

  // Numeric timestamp passed as string
  if (/^-?\d{9,13}$/.test(trimmed)) {
    return formatExifDate(Number(trimmed))
  }

  // ISO strings with timezone offset (e.g. '2026-10-18T17:42:15Z') or RFC strings
  const parsed = new Date(trimmed)
  if (!Number.isNaN(parsed.getTime())) {
    return formatExifDate(parsed)
  }

  return ''
}

const CORPORATE_SUFFIX_PATTERNS: RegExp[] = [
  /\bCAMERA\s+AG\b/gi,
  /\bIMAGING\s+COMPANY\b/gi,
  /\bIMAGING\s+CORP(?:ORATION)?\.?/gi,
  /\bOPTICAL\s+CO\.?,?\s*LTD\.?/gi,
  /\bCO\.?,?\s*LTD\.?/gi,
  /\bCORPORATION\b/gi,
  /\bCORPORATE\b/gi,
  /\bIMAGING\b/gi,
  /\bCOMPANY\b/gi,
  /\bCORP\.?/gi,
  /\bINC\.?/gi,
  /\bLTD\.?/gi,
  /\bGMBH\b/gi,
  /\bAG\b/gi,
]

function normalizeMake(rawMake: string): string {
  const cleaned = cleanString(rawMake)
  if (!cleaned) {
    return ''
  }

  let result = cleaned
  for (const pattern of CORPORATE_SUFFIX_PATTERNS) {
    result = result.replace(pattern, ' ')
  }

  result = result
    .replace(/[\s,.-]+$/g, '')
    .replace(/^[\s,.-]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  return result || cleaned
}

function normalizeModel(
  rawModel: string,
  brandKey: string | null,
  options: { stripBrandFromModel: boolean; stylizeNikonZ: boolean },
): string {
  let model = cleanString(rawModel)
  if (!model) {
    return ''
  }

  const isCanon = brandKey === 'canon' || /^canon\b/i.test(model)
  const isNikon = brandKey === 'nikon' || /^nikon\b/i.test(model)
  const isSony = brandKey === 'sony' || /^sony\b/i.test(model) || /ilce-/i.test(model)

  if (isCanon) {
    if (options.stripBrandFromModel && /^canon\s+/i.test(model)) {
      model = model.replace(/^canon\s+/i, '').trim()
    }
    return model
  }

  if (isNikon) {
    if (options.stripBrandFromModel && /^nikon\s+/i.test(model)) {
      model = model.replace(/^nikon\s+/i, '').trim()
    }
    model = model.replace(/_([1-9]|10)\b/g, (_, d: string) => ` ${toRoman(Number(d))}`)
    if (options.stylizeNikonZ) {
      model = model.replace(/(^|\b)Z(?=\s|\d|f\b|fc\b|I|$)/g, '$1ℤ')
    }
    return model.replace(/\s+/g, ' ').trim()
  }

  if (isSony) {
    if (options.stripBrandFromModel && /^sony\s+/i.test(model)) {
      model = model.replace(/^sony\s+/i, '').trim()
    }
    model = model.replace(/ILCE-/gi, 'α')
    return model.replace(/\s+/g, ' ').trim()
  }

  if (options.stripBrandFromModel && brandKey) {
    const prefixPatterns: Record<string, RegExp> = {
      huawei: /^huawei\s+/i,
      insta360: /^insta360\s+/i,
      zeiss: /^(?:carl\s+)?zeiss\s+/i,
      samsung: /^samsung\s+/i,
      gopro: /^gopro\s+/i,
      kodak: /^(?:eastman\s+)?kodak\s+/i,
    }
    const prefix = prefixPatterns[brandKey]
    if (prefix) {
      const stripped = model.replace(prefix, '').trim()
      if (stripped) {
        model = stripped
      }
    }
  }

  return model
}

function normalizeFNumber(rawFNumber: string): string {
  const cleaned = cleanString(rawFNumber).replace(/^[fF]\s*\/\s*/, '')
  if (!cleaned) {
    return ''
  }
  const n = Number(cleaned)
  if (Number.isFinite(n) && n > 0) {
    return formatCleanNumber(n, 2)
  }
  return cleaned
}

function normalizePositiveIntegerField(rawValue: string, unitRegex?: RegExp): string {
  let cleaned = cleanString(rawValue)
  if (!cleaned) {
    return ''
  }
  if (unitRegex) {
    cleaned = cleaned.replace(unitRegex, '').trim()
  }
  const n = Number(cleaned)
  if (Number.isFinite(n) && n > 0) {
    return String(Math.round(n))
  }
  return cleaned
}

const EXPOSURE_PROGRAM_MAP: Record<string, string> = {
  '0': 'Auto',
  'not defined': 'Auto',
  auto: 'Auto',
  '1': 'M',
  manual: 'M',
  m: 'M',
  '2': 'P',
  'normal program': 'P',
  program: 'P',
  'program ae': 'P',
  p: 'P',
  '3': 'A',
  'aperture priority': 'A',
  'aperture-priority ae': 'A',
  'aperture priority ae': 'A',
  a: 'A',
  av: 'A',
  '4': 'S',
  'shutter priority': 'S',
  'shutter-priority ae': 'S',
  'shutter speed priority ae': 'S',
  s: 'S',
  tv: 'S',
  '5': 'Creative',
  'creative program': 'Creative',
  '6': 'Action',
  'action program': 'Action',
  '7': 'Portrait',
  'portrait mode': 'Portrait',
  '8': 'Landscape',
  'landscape mode': 'Landscape',
}

function normalizeExposureProgram(rawProgram: string): string {
  const cleaned = cleanString(rawProgram)
  if (!cleaned) {
    return ''
  }
  return EXPOSURE_PROGRAM_MAP[cleaned.toLowerCase()] ?? cleaned
}

const WHITE_BALANCE_MAP: Record<string, string> = {
  '0': 'Auto',
  auto: 'Auto',
  'auto white balance': 'Auto',
  awb: 'Auto',
  '1': 'Manual',
  manual: 'Manual',
  'manual white balance': 'Manual',
}

function normalizeWhiteBalance(rawWb: string): string {
  const cleaned = cleanString(rawWb)
  if (!cleaned) {
    return ''
  }
  return WHITE_BALANCE_MAP[cleaned.toLowerCase()] ?? cleaned
}

const METERING_MODE_MAP: Record<string, string> = {
  '0': 'Unknown',
  unknown: 'Unknown',
  '1': 'Average',
  average: 'Average',
  '2': 'Center-Weighted',
  centerweightedaverage: 'Center-Weighted',
  'center-weighted average': 'Center-Weighted',
  'center weighted average': 'Center-Weighted',
  'center-weighted': 'Center-Weighted',
  '3': 'Spot',
  spot: 'Spot',
  '4': 'Multi-Spot',
  multispot: 'Multi-Spot',
  'multi-spot': 'Multi-Spot',
  'multi spot': 'Multi-Spot',
  '5': 'Pattern',
  pattern: 'Pattern',
  'multi-segment': 'Pattern',
  matrix: 'Pattern',
  evaluative: 'Pattern',
  '6': 'Partial',
  partial: 'Partial',
  '255': 'Other',
  other: 'Other',
}

function normalizeMeteringMode(rawMetering: string): string {
  const cleaned = cleanString(rawMetering)
  if (!cleaned) {
    return ''
  }
  return METERING_MODE_MAP[cleaned.toLowerCase()] ?? cleaned
}

function normalizeExposureCompensation(rawBias: string): string {
  const cleaned = cleanString(rawBias).replace(/\s*ev$/i, '').trim()
  if (!cleaned) {
    return ''
  }
  const n = Number(cleaned)
  if (!Number.isFinite(n)) {
    return cleanString(rawBias)
  }
  const formatted = formatCleanNumber(n, 2)
  if (Number(formatted) > 0) {
    return `+${formatted}`
  }
  return formatted
}

const BUILTIN_KEY_SET = new Set([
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

export function normalizeExif(
  raw: ExifData,
  options?: { stripBrandFromModel?: boolean; stylizeNikonZ?: boolean },
): { normalized: ExifData; brandKey: string | null } {
  const stripBrandFromModel = options?.stripBrandFromModel !== false
  const stylizeNikonZ = options?.stylizeNikonZ !== false

  const rawMake = cleanString(raw.Make)
  const rawModel = cleanString(raw.Model)
  const brandInfo = resolveBrandInfo(rawMake || undefined, rawModel || undefined)
  const brandKey = brandInfo?.key ?? null

  const normalized: ExifData = {}

  const assignIfPresent = (key: string, value: string) => {
    if (value) {
      normalized[key] = value
    }
  }

  assignIfPresent('PersonalSign', cleanString(raw.PersonalSign))
  assignIfPresent('Make', normalizeMake(rawMake))
  assignIfPresent(
    'Model',
    normalizeModel(rawModel, brandKey, { stripBrandFromModel, stylizeNikonZ }),
  )
  assignIfPresent('LensMake', cleanString(raw.LensMake))
  assignIfPresent('LensModel', cleanString(raw.LensModel))
  assignIfPresent('ExposureTime', formatShutterSpeed(raw.ExposureTime))
  assignIfPresent('FNumber', normalizeFNumber(cleanString(raw.FNumber)))
  assignIfPresent('ISO', normalizePositiveIntegerField(cleanString(raw.ISO), /^iso\s*/i))
  assignIfPresent('FocalLength', normalizePositiveIntegerField(cleanString(raw.FocalLength), /\s*mm$/i))
  assignIfPresent(
    'FocalLengthIn35mmFormat',
    normalizePositiveIntegerField(cleanString(raw.FocalLengthIn35mmFormat), /\s*mm$/i),
  )
  assignIfPresent('ExposureProgram', normalizeExposureProgram(cleanString(raw.ExposureProgram)))
  assignIfPresent('DateTimeOriginal', formatExifDate(raw.DateTimeOriginal))
  assignIfPresent(
    'ExposureCompensation',
    normalizeExposureCompensation(cleanString(raw.ExposureCompensation)),
  )
  assignIfPresent('MeteringMode', normalizeMeteringMode(cleanString(raw.MeteringMode)))
  assignIfPresent('WhiteBalance', normalizeWhiteBalance(cleanString(raw.WhiteBalance)))
  assignIfPresent('Location', cleanString(raw.Location))

  for (const [key, value] of Object.entries(raw)) {
    if (!BUILTIN_KEY_SET.has(key) && typeof value === 'string') {
      const cleaned = cleanString(value)
      if (cleaned) {
        normalized[key] = cleaned
      }
    }
  }

  return { normalized, brandKey }
}

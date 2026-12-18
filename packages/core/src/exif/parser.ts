import exifr from 'exifr'
import type { ExifData, ParsedExifResult } from '../types'
import { normalizeExif } from './normalizer'

const MEANINGFUL_CAMERA_FIELDS: Array<keyof ExifData> = [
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
]

function emptyParsedResult(): ParsedExifResult {
  return {
    raw: {},
    normalized: {},
    brandKey: null,
    orientation: 1,
    hasExif: false,
    gps: null,
  }
}

function toOptionalString(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const converted = toOptionalString(item)
      if (converted !== undefined) {
        return converted
      }
    }
    return undefined
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/\0+/g, '').trim()
    return cleaned.length > 0 ? cleaned : undefined
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : undefined
  }
  return undefined
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function toRawDateString(value: unknown): string | undefined {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return undefined
    }
    const y = String(value.getFullYear()).padStart(4, '0')
    const m = pad2(value.getMonth() + 1)
    const d = pad2(value.getDate())
    const hh = pad2(value.getHours())
    const mm = pad2(value.getMinutes())
    const ss = pad2(value.getSeconds())
    return `${y}:${m}:${d} ${hh}:${mm}:${ss}`
  }
  return toOptionalString(value)
}

export async function parseExifFromBuffer(
  input: ArrayBuffer | Uint8Array | Blob,
): Promise<ParsedExifResult> {
  if (!input) {
    return emptyParsedResult()
  }

  try {
    let source: ArrayBuffer | Uint8Array | Blob = input
    if (typeof Blob !== 'undefined' && input instanceof Blob && typeof FileReader === 'undefined') {
      source = await input.arrayBuffer()
    }

    if (
      (source instanceof ArrayBuffer && source.byteLength === 0) ||
      (source instanceof Uint8Array && source.byteLength === 0)
    ) {
      return emptyParsedResult()
    }

    const parsed = (await exifr.parse(source, {
      tiff: true,
      exif: true,
      xmp: true,
      gps: true,
      translateValues: false,
    })) as Record<string, unknown> | undefined | null

    if (!parsed || typeof parsed !== 'object') {
      return emptyParsedResult()
    }

    const rawOrientation = Number(parsed.Orientation)
    const orientation =
      Number.isInteger(rawOrientation) && rawOrientation >= 1 && rawOrientation <= 8
        ? rawOrientation
        : 1

    const raw: ExifData = {}
    const assign = (key: keyof ExifData, value: string | undefined) => {
      if (value !== undefined) {
        raw[key] = value
      }
    }

    assign('PersonalSign', toOptionalString(parsed.PersonalSign))
    assign('Make', toOptionalString(parsed.Make))
    assign('Model', toOptionalString(parsed.Model))
    assign('LensMake', toOptionalString(parsed.LensMake))
    assign('LensModel', toOptionalString(parsed.LensModel ?? parsed.Lens))
    assign('ExposureTime', toOptionalString(parsed.ExposureTime))
    assign('FNumber', toOptionalString(parsed.FNumber))
    assign(
      'ISO',
      toOptionalString(parsed.ISO ?? parsed.ISOSpeedRatings ?? parsed.RecommendedExposureIndex),
    )
    assign('FocalLength', toOptionalString(parsed.FocalLength))
    assign('FocalLengthIn35mmFormat', toOptionalString(parsed.FocalLengthIn35mmFormat))
    assign('ExposureProgram', toOptionalString(parsed.ExposureProgram))
    assign('DateTimeOriginal', toRawDateString(parsed.DateTimeOriginal ?? parsed.CreateDate))
    assign(
      'ExposureCompensation',
      toOptionalString(parsed.ExposureCompensation ?? parsed.ExposureBiasValue),
    )
    assign('MeteringMode', toOptionalString(parsed.MeteringMode))
    assign('WhiteBalance', toOptionalString(parsed.WhiteBalance))

    const { normalized, brandKey } = normalizeExif(raw)
    const hasExif = MEANINGFUL_CAMERA_FIELDS.some((key) => {
      const val = normalized[key]
      return typeof val === 'string' && val.trim().length > 0
    })

    const gps =
      typeof parsed.latitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.longitude)
        ? { latitude: parsed.latitude, longitude: parsed.longitude }
        : null

    return {
      raw,
      normalized,
      brandKey,
      orientation,
      hasExif,
      gps,
    }
  } catch {
    return emptyParsedResult()
  }
}

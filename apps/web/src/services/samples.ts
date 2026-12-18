import { extractJpegMetadata, parseExifFromBuffer } from '@silverfix/core'
import type { Locale, PhotoItem } from '../types/studio'
import { decodeInputPhotoFile } from './decode/format-decoder'
import { resolvePublicUrl } from './logo-rasterizer'

const THUMB_MAX_WIDTH = 320
const THUMB_JPEG_QUALITY = 0.82

const BUILTIN_SAMPLES: ReadonlyArray<{ path: string; fileName: string }> = [
  { path: 'samples/sample-sunset-sony.jpg', fileName: 'sample-sunset-sony.jpg' },
  { path: 'samples/sample-portrait-canon.jpg', fileName: 'sample-portrait-canon.jpg' },
  { path: 'samples/sample-night-nikon.jpg', fileName: 'sample-night-nikon.jpg' },
]

function createPhotoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

async function readImageDimensionsAndThumb(
  blob: Blob,
): Promise<{ width: number; height: number; thumbnailUrl: string }> {
  const tempUrl = URL.createObjectURL(blob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Failed to decode image for thumbnail generation'))
      el.src = tempUrl
    })

    const width = img.naturalWidth || img.width || 0
    const height = img.naturalHeight || img.height || 0
    if (width <= 0 || height <= 0) {
      throw new Error('Decoded image has zero width or height')
    }

    const scale = width > THUMB_MAX_WIDTH ? THUMB_MAX_WIDTH / width : 1
    const thumbWidth = Math.max(1, Math.round(width * scale))
    const thumbHeight = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = thumbWidth
    canvas.height = thumbHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Failed to acquire 2D context for thumbnail generation')
    }

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, thumbWidth, thumbHeight)

    const thumbnailUrl = canvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY)
    return { width, height, thumbnailUrl }
  } finally {
    URL.revokeObjectURL(tempUrl)
  }
}

/**
 * Decodes RAW/HEIC/HDR/standard inputs, parses EXIF metadata from original bytes, lazily resolves
 * offline GPS locations, generates a 320px thumbnail, and constructs a ready-to-render PhotoItem.
 */
export async function createPhotoItemFromFile(
  file: File | Blob,
  fileName?: string,
  isSample = false,
  locale: Locale = 'zh-CN',
): Promise<PhotoItem> {
  const resolvedName =
    fileName || (typeof File !== 'undefined' && file instanceof File && file.name ? file.name : 'photo.jpg')

  const { renderBlob, rawBytes, sourceFormat, hasHdrGainMap } = await decodeInputPhotoFile(
    file,
    resolvedName,
  )

  let parsedExif = await parseExifFromBuffer(rawBytes)
  if (!parsedExif.hasExif && renderBlob !== file) {
    try {
      const fallbackExif = await parseExifFromBuffer(renderBlob)
      if (fallbackExif.hasExif || fallbackExif.gps) {
        parsedExif = fallbackExif
      }
    } catch {
      // Keep original parsedExif result
    }
  }

  if (parsedExif.gps && !parsedExif.normalized.Location) {
    try {
      const { resolveLocationFromGps } = await import('./decode/geo-resolver')
      const resolvedLocation = resolveLocationFromGps(
        parsedExif.gps.latitude,
        parsedExif.gps.longitude,
        locale,
      )
      if (resolvedLocation) {
        parsedExif.normalized.Location = resolvedLocation
        if (!parsedExif.raw.Location) {
          parsedExif.raw.Location = resolvedLocation
        }
      }
    } catch {
      // Offline GPS lookup failure should never block photo import
    }
  }

  let isWideGamut = false
  try {
    isWideGamut = extractJpegMetadata(rawBytes).isWideGamut
  } catch {
    isWideGamut = false
  }

  const { width, height, thumbnailUrl } = await readImageDimensionsAndThumb(renderBlob)
  const objectUrl = URL.createObjectURL(renderBlob)

  return {
    id: createPhotoId(),
    fileName: resolvedName,
    file: renderBlob,
    objectUrl,
    thumbnailUrl,
    width,
    height,
    parsedExif,
    exifOverrides: {},
    customBrandKey: null,
    customLogoUrl: null,
    configOverride: null,
    overridePresetId: null,
    extractedPalette: undefined,
    paletteOverride: null,
    isWideGamut,
    hasHdrGainMap,
    sourceFormat,
    status: 'idle',
    progress: 0,
    isSample,
  }
}

/**
 * Fetches and initializes the 3 built-in sample photographs using BASE_URL-safe paths.
 */
export async function loadBuiltinSamples(
  baseUrl: string = import.meta.env.BASE_URL || '/',
  locale: Locale = 'zh-CN',
): Promise<PhotoItem[]> {
  return Promise.all(
    BUILTIN_SAMPLES.map(async (sample) => {
      const url = resolvePublicUrl(baseUrl, sample.path)
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} loading sample ${sample.path}`)
      }
      const blob = await response.blob()
      return createPhotoItemFromFile(blob, sample.fileName, true, locale)
    }),
  )
}

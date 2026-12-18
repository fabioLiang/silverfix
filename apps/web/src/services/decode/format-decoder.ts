import {
  detectUltraHdrGainMap,
  extractRawEmbeddedPreview,
  isRawCameraFileName,
  type Canvas2DContextLike,
  type CanvasLike,
} from '@silverfix/core'
import { isZipFile } from '../import/zip-reader'

const HEIC_EXT_PATTERN = /\.(heic|heif)$/i
const HEIC_MIME_PATTERN = /^image\/hei[cf](-sequence)?$/i
const STANDARD_IMAGE_EXT_PATTERN = /\.(jpe?g|png|webp)$/i
const STANDARD_IMAGE_MIME_SET = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])

export interface DecodedInputPhoto {
  renderBlob: Blob
  rawBytes: Uint8Array
  sourceFormat: 'standard' | 'raw' | 'heic' | 'hdr'
  hasHdrGainMap: boolean
}

function toBlobSafeBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy
}

function isHeicByNameOrType(fileName: string, mimeType: string): boolean {
  const name = (fileName || '').trim()
  const mime = (mimeType || '').trim().toLowerCase()
  return HEIC_EXT_PATTERN.test(name) || HEIC_MIME_PATTERN.test(mime)
}

function looksLikeIsobmffContainer(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[4] === 0x66 && // 'f'
    bytes[5] === 0x74 && // 't'
    bytes[6] === 0x79 && // 'y'
    bytes[7] === 0x70 // 'p'
  )
}

function createDecodeCanvas(width: number, height: number): CanvasLike | null {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h)
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    return canvas
  }
  return null
}

async function encodeCanvasToBlob(canvas: CanvasLike): Promise<Blob | null> {
  const tryEncode = async (type: 'image/jpeg' | 'image/png', quality?: number): Promise<Blob | null> => {
    if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
      try {
        return await canvas.convertToBlob({ type, quality })
      } catch {
        return null
      }
    }
    if ('toBlob' in canvas && typeof canvas.toBlob === 'function') {
      return await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob), type, quality)
        } catch {
          resolve(null)
        }
      })
    }
    return null
  }

  return (await tryEncode('image/jpeg', 0.95)) ?? (await tryEncode('image/png'))
}

async function tryDecodeHeicNatively(file: File | Blob): Promise<Blob | null> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null
    try {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      } catch {
        bitmap = await createImageBitmap(file)
      }

      if (bitmap.width > 0 && bitmap.height > 0) {
        const canvas = createDecodeCanvas(bitmap.width, bitmap.height)
        const ctx = canvas?.getContext('2d') as Canvas2DContextLike | null
        if (canvas && ctx) {
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height)
          const blob = await encodeCanvasToBlob(canvas)
          if (blob && blob.size > 0) {
            return blob
          }
        }
      }
    } catch {
      // Native createImageBitmap cannot decode HEIC in this browser
    } finally {
      if (bitmap) {
        try {
          bitmap.close()
        } catch {
          // Ignore already-closed bitmap
        }
      }
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
    const objectUrl = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Native HTMLImageElement HEIC decode failed'))
        el.src = objectUrl
      })
      const w = img.naturalWidth || img.width || 0
      const h = img.naturalHeight || img.height || 0
      if (w > 0 && h > 0) {
        const canvas = createDecodeCanvas(w, h)
        const ctx = canvas?.getContext('2d') as Canvas2DContextLike | null
        if (canvas && ctx) {
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(img, 0, 0, w, h)
          const blob = await encodeCanvasToBlob(canvas)
          if (blob && blob.size > 0) {
            return blob
          }
        }
      }
    } catch {
      // Ignore native HTMLImageElement fallback failure
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }

  return null
}

/**
 * Checks whether a File represents an HEIC / HEIF container by extension or MIME type.
 */
export function isHeicFile(file: File): boolean {
  if (!file) {
    return false
  }
  return isHeicByNameOrType(file.name || '', file.type || '')
}

/**
 * Checks whether a File represents a supported camera RAW format (.arw, .cr2, .cr3, .nef, .dng, .raf, etc.).
 */
export function isRawFile(file: File): boolean {
  if (!file) {
    return false
  }
  return isRawCameraFileName(file.name || '')
}

/**
 * Checks whether a File is supported by SilverFix's import pipeline:
 * JPEG/PNG/WebP, PKZIP archives, HEIC/HEIF, and camera RAW files.
 */
export function isSupportedImportFile(file: File): boolean {
  if (!file) {
    return false
  }
  const mime = (file.type || '').trim().toLowerCase()
  const name = (file.name || '').trim()
  if (STANDARD_IMAGE_MIME_SET.has(mime) || STANDARD_IMAGE_EXT_PATTERN.test(name)) {
    return true
  }
  return isZipFile(file) || isHeicFile(file) || isRawFile(file)
}

/**
 * Decodes an input photo file into a browser-renderable Blob while preserving its original raw bytes
 * for full EXIF extraction, ICC inspection, and Ultra HDR Gain Map detection.
 */
export async function decodeInputPhotoFile(
  file: File | Blob,
  fileName: string,
): Promise<DecodedInputPhoto> {
  const rawBytes = new Uint8Array(await file.arrayBuffer())

  // 1. Camera RAW: extract embedded full-res/preview JPEG without WASM
  if (isRawCameraFileName(fileName)) {
    const preview = extractRawEmbeddedPreview(rawBytes, fileName)
    if (!preview || preview.byteLength === 0) {
      throw new Error('RAW_PREVIEW_NOT_FOUND')
    }
    return {
      renderBlob: new Blob([toBlobSafeBytes(preview)], { type: 'image/jpeg' }),
      rawBytes,
      sourceFormat: 'raw',
      hasHdrGainMap: false,
    }
  }

  // 2. HEIC / HEIF: native browser decode first, then ISOBMFF embedded JPEG fallback (zero LGPL deps)
  if (isHeicByNameOrType(fileName, file.type || '')) {
    const nativeDecoded = await tryDecodeHeicNatively(file)
    if (nativeDecoded) {
      return {
        renderBlob: nativeDecoded,
        rawBytes,
        sourceFormat: 'heic',
        hasHdrGainMap: false,
      }
    }

    const embeddedPreview =
      extractRawEmbeddedPreview(rawBytes, fileName) ??
      (looksLikeIsobmffContainer(rawBytes)
        ? extractRawEmbeddedPreview(rawBytes, 'isobmff-preview.cr3')
        : null)

    if (embeddedPreview && embeddedPreview.byteLength > 0) {
      return {
        renderBlob: new Blob([toBlobSafeBytes(embeddedPreview)], { type: 'image/jpeg' }),
        rawBytes,
        sourceFormat: 'heic',
        hasHdrGainMap: false,
      }
    }

    throw new Error('HEIC_UNSUPPORTED_BROWSER')
  }

  // 3. Standard JPEG / PNG / WebP (plus fast JPEG-only Ultra HDR Gain Map detection)
  let hasHdrGainMap = false
  if (rawBytes.length >= 4 && rawBytes[0] === 0xff && rawBytes[1] === 0xd8) {
    try {
      hasHdrGainMap = Boolean(detectUltraHdrGainMap(rawBytes))
    } catch {
      hasHdrGainMap = false
    }
  }

  return {
    renderBlob: file,
    rawBytes,
    sourceFormat: hasHdrGainMap ? 'hdr' : 'standard',
    hasHdrGainMap,
  }
}

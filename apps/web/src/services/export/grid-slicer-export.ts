import {
  computeGridSlices,
  type Canvas2DContextLike,
  type CanvasLike,
  type ImageDrawable,
  type ResolvedColorSpace,
} from '@silverfix/core'
import type {
  ExportFormat,
  ExportPipelineOptions,
  FrameConfig,
  PhotoItem,
  WorkerCustomFontPayload,
} from '../../types/studio'
import { renderFullResolution } from '../render-bridge'
import { triggerBlobDownload } from './single-export'
import { createZipBlob } from './zip-writer'

const FORMAT_EXTENSION: Record<ExportFormat, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export interface GridSliceExportOptions {
  cols: number
  rows: number
  offsetX?: number
  offsetY?: number
  tileAspectRatio?: number
  format: ExportFormat
  quality: number
  customFonts?: WorkerCustomFontPayload[]
  exportOpts?: Partial<ExportPipelineOptions>
}

function getFileNameStem(originalName: string): string {
  const cleaned = (originalName || '').trim()
  const leaf = cleaned.split(/[\\/]/).pop() || 'photo'
  return leaf.replace(/\.[^.]+$/, '') || 'photo'
}

function createSliceCanvas(width: number, height: number): CanvasLike {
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
  throw new Error('Canvas API is unavailable for grid slicing')
}

function acquireSliceContext(
  canvas: CanvasLike,
  colorSpace?: ResolvedColorSpace,
): Canvas2DContextLike {
  if (colorSpace === 'display-p3') {
    try {
      const p3Ctx = (
        canvas.getContext as (
          id: '2d',
          opts?: { colorSpace?: 'display-p3' | 'srgb' },
        ) => Canvas2DContextLike | null
      )('2d', { colorSpace: 'display-p3' })
      if (p3Ctx) {
        return p3Ctx
      }
    } catch {
      // Fall back to default sRGB 2D context
    }
  }

  const ctx = canvas.getContext('2d') as Canvas2DContextLike | null
  if (!ctx) {
    throw new Error('Failed to acquire 2D context for grid tile slicing')
  }
  return ctx
}

async function encodeSliceCanvas(
  canvas: CanvasLike,
  format: ExportFormat,
  qualityPercent: number,
): Promise<Blob> {
  const q = Math.max(0.01, Math.min(1, qualityPercent / 100))
  const qualityArg = format === 'image/png' ? undefined : q

  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    return await canvas.convertToBlob({
      type: format,
      quality: qualityArg,
    })
  }

  if ('toBlob' in canvas && typeof canvas.toBlob === 'function') {
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob)
          } else {
            reject(new Error(`Failed to encode grid tile as ${format}`))
          }
        },
        format,
        qualityArg,
      )
    })
  }

  throw new Error('Canvas does not support convertToBlob or toBlob')
}

async function decodeRenderedBlob(
  blob: Blob,
): Promise<{ drawable: ImageDrawable; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob)
      return {
        drawable: bitmap,
        close: () => {
          try {
            bitmap.close()
          } catch {
            // Ignore already-closed bitmap
          }
        },
      }
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const objectUrl = URL.createObjectURL(blob)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Failed to decode rendered photo for grid slicing'))
        el.src = objectUrl
      })
      return {
        drawable: img,
        close: () => {
          URL.revokeObjectURL(objectUrl)
        },
      }
    } catch (err) {
      URL.revokeObjectURL(objectUrl)
      throw err
    }
  }

  throw new Error('No image decoder available for grid slicing')
}

/**
 * Renders a photo at full native resolution, slices it into an integer N×M carousel/grid,
 * packages all tiles into a PKZIP archive (`<stem>_grid_<cols>x<rows>.zip`), and triggers download.
 */
export async function exportGridSlicedZip(
  photo: PhotoItem,
  config: FrameConfig,
  options: GridSliceExportOptions,
): Promise<{ tileCount: number; fileName: string }> {
  const safeCols = Math.min(6, Math.max(1, Math.round(Number.isFinite(options.cols) ? options.cols : 1)))
  const safeRows = Math.min(6, Math.max(1, Math.round(Number.isFinite(options.rows) ? options.rows : 1)))

  const result = await renderFullResolution(photo, config, {
    format: options.format,
    quality: options.quality,
    customFonts: options.customFonts,
    colorSpace: options.exportOpts?.colorSpace,
    preserveExif: false,
    stripGps: options.exportOpts?.stripGps,
    preserveIccProfile: options.exportOpts?.preserveIccProfile,
    preserveGainMap: false,
  })

  const decoded = await decodeRenderedBlob(result.blob)
  const stem = getFileNameStem(photo.fileName)
  const ext = FORMAT_EXTENSION[options.format] || 'jpg'
  const zipFileName = `${stem}_grid_${safeCols}x${safeRows}.zip`

  try {
    const slices = computeGridSlices(result.width, result.height, safeCols, safeRows, {
      offsetX: options.offsetX,
      offsetY: options.offsetY,
      aspectRatio: options.tileAspectRatio,
    })

    const entries: Array<{ name: string; data: Uint8Array }> = []

    for (const slice of slices) {
      const tileCanvas = createSliceCanvas(slice.sw, slice.sh)
      const tileCtx = acquireSliceContext(tileCanvas, result.colorSpace)
      tileCtx.imageSmoothingEnabled = true
      tileCtx.imageSmoothingQuality = 'high'
      tileCtx.drawImage(
        decoded.drawable,
        slice.sx,
        slice.sy,
        slice.sw,
        slice.sh,
        0,
        0,
        slice.sw,
        slice.sh,
      )

      const tileBlob = await encodeSliceCanvas(tileCanvas, options.format, options.quality)
      const buf = await tileBlob.arrayBuffer()
      entries.push({
        name: `${stem}${slice.suffix}.${ext}`,
        data: new Uint8Array(buf),
      })
    }

    const zipBlob = createZipBlob(entries)
    triggerBlobDownload(zipBlob, zipFileName)

    return {
      tileCount: entries.length,
      fileName: zipFileName,
    }
  } finally {
    decoded.close()
  }
}

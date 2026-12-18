import {
  assembleUltraHdrJpeg,
  computeNeutralGainMapLevel,
  detectUltraHdrGainMap,
  type Canvas2DContextLike,
  type CanvasLike,
  type ImageDrawable,
  type RenderResult,
} from '@silverfix/core'

function toBlobSafeBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy
}

function traceRoundedRectPath(
  ctx: Canvas2DContextLike,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  ctx.beginPath()
  if (r <= 0) {
    ctx.rect(x, y, width, height)
    return
  }
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function createGainMapCanvas(width: number, height: number): CanvasLike | null {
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

async function encodeJpegCanvas(canvas: CanvasLike, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    return await canvas.convertToBlob({
      type: 'image/jpeg',
      quality,
    })
  }
  if ('toBlob' in canvas && typeof canvas.toBlob === 'function') {
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality)
    })
  }
  return null
}

async function decodeGainMapDrawable(
  blob: Blob,
): Promise<{ drawable: ImageDrawable; close: () => void } | null> {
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
      // Fall through to HTMLImageElement fallback on main thread
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const url = URL.createObjectURL(blob)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Failed to decode gain map via HTMLImageElement'))
        el.src = url
      })
      return {
        drawable: img,
        close: () => {
          URL.revokeObjectURL(url)
        },
      }
    } catch {
      URL.revokeObjectURL(url)
      return null
    }
  }

  return null
}

/**
 * Lazy-loaded Ultra HDR / ISO 21496-1 Gain Map framing pipeline.
 * Builds a neutral SDR-bordered Gain Map aligned strictly with `renderResult.mainRect`
 * so the watermark frame remains neutral luminance while the primary photo retains full HDR highlights.
 */
export async function preserveUltraHdrOnExport(
  framedPrimaryBlob: Blob,
  sourceBytes: Uint8Array,
  renderResult: RenderResult,
  quality: number,
): Promise<Blob> {
  let decodedGainMap: { drawable: ImageDrawable; close: () => void } | null = null

  try {
    const hdrInfo = detectUltraHdrGainMap(sourceBytes)
    if (!hdrInfo || !renderResult.mainRect) {
      return framedPrimaryBlob
    }

    const outWidth = Math.max(1, Math.round(renderResult.width))
    const outHeight = Math.max(1, Math.round(renderResult.height))
    const { x, y, width, height, radiusPx } = renderResult.mainRect

    if (width <= 0 || height <= 0) {
      return framedPrimaryBlob
    }

    const gainMapSourceBlob = new Blob([toBlobSafeBytes(hdrInfo.gainMapJpegBytes)], {
      type: 'image/jpeg',
    })
    decodedGainMap = await decodeGainMapDrawable(gainMapSourceBlob)
    if (!decodedGainMap) {
      return framedPrimaryBlob
    }

    const gainMapCanvas = createGainMapCanvas(outWidth, outHeight)
    if (!gainMapCanvas) {
      return framedPrimaryBlob
    }

    const ctx = gainMapCanvas.getContext('2d') as Canvas2DContextLike | null
    if (!ctx) {
      return framedPrimaryBlob
    }

    // Fill entire framed canvas with SDR-neutral gain level so borders/text stay strictly SDR
    const neutral = Math.max(
      0,
      Math.min(255, Math.round(computeNeutralGainMapLevel(hdrInfo.metadata))),
    )
    ctx.fillStyle = `rgb(${neutral}, ${neutral}, ${neutral})`
    ctx.fillRect(0, 0, outWidth, outHeight)

    ctx.save()
    traceRoundedRectPath(ctx, x, y, width, height, radiusPx)
    ctx.clip()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(decodedGainMap.drawable, x, y, width, height)
    ctx.restore()

    const gainMapQuality = Math.max(0.75, Math.min(0.95, quality / 100))
    const framedGainMapBlob = await encodeJpegCanvas(gainMapCanvas, gainMapQuality)
    if (!framedGainMapBlob) {
      return framedPrimaryBlob
    }

    const [primaryBuf, gainMapBuf] = await Promise.all([
      framedPrimaryBlob.arrayBuffer(),
      framedGainMapBlob.arrayBuffer(),
    ])

    const assembled = assembleUltraHdrJpeg(
      new Uint8Array(primaryBuf),
      new Uint8Array(gainMapBuf),
      hdrInfo,
    )

    return new Blob([toBlobSafeBytes(assembled)], { type: 'image/jpeg' })
  } catch {
    return framedPrimaryBlob
  } finally {
    if (decodedGainMap) {
      decodedGainMap.close()
    }
  }
}

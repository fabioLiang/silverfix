import type {
  Canvas2DContextLike,
  CanvasFactory,
  ImageDrawable,
  ResolvedColorSpace,
} from '../types'
import { acquire2DContext } from './color-space'
import { getDrawableSize } from './text-renderer'

const MAX_USM_PIXELS = 8_000_000
const USM_AMOUNT = 0.16
const USM_THRESHOLD = 4

function applySubtleUnsharpMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount = USM_AMOUNT,
  threshold = USM_THRESHOLD,
): void {
  if (width < 3 || height < 3) {
    return
  }

  const expected = width * height * 4
  if (data.length < expected) {
    return
  }

  const copy = new Uint8ClampedArray(data.subarray(0, expected))
  const stride = width * 4

  for (let y = 1; y < height - 1; y++) {
    const row = y * stride
    const prevRow = row - stride
    const nextRow = row + stride

    for (let x = 1; x < width - 1; x++) {
      const idx = row + x * 4
      const left = idx - 4
      const right = idx + 4
      const up = prevRow + x * 4
      const down = nextRow + x * 4
      const ul = up - 4
      const ur = up + 4
      const dl = down - 4
      const dr = down + 4

      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c]
        const blur =
          (4 * center +
            2 * (copy[left + c] + copy[right + c] + copy[up + c] + copy[down + c]) +
            (copy[ul + c] + copy[ur + c] + copy[dl + c] + copy[dr + c]) +
            8) >>
          4

        const diff = center - blur
        if (diff >= threshold || diff <= -threshold) {
          data[idx + c] = center + Math.round(diff * amount)
        }
      }
    }
  }
}

/**
 * Draws an ImageDrawable onto a 2D context with optional progressive 0.5x half-stepping downsampling
 * and subtle 3x3 unsharp mask sharpening (guarded to <= 8MP) to preserve crisp micro-contrast.
 */
export function drawHighQualityImage(
  ctx: Canvas2DContextLike,
  source: ImageDrawable,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
  enabled = false,
): void {
  if (dw <= 0 || dh <= 0) {
    return
  }

  const srcSize = getDrawableSize(source)
  if (srcSize.width <= 0 || srcSize.height <= 0) {
    return
  }

  const targetW = Math.max(1, Math.round(dw))
  const targetH = Math.max(1, Math.round(dh))

  // Fast direct draw when disabled or downscale ratio is mild (>= 0.65x)
  if (!enabled || (dw >= srcSize.width * 0.65 && dh >= srcSize.height * 0.65)) {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, dx, dy, dw, dh)
    return
  }

  // Iterative 0.5x half-stepping until within 2x of the destination dimensions
  let current: ImageDrawable = source
  let curW = srcSize.width
  let curH = srcSize.height

  while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5))
    const nextH = Math.max(targetH, Math.round(curH * 0.5))
    if (nextW >= curW && nextH >= curH) {
      break
    }

    const stepCanvas = canvasFactory(nextW, nextH)
    const { ctx: stepCtx } = acquire2DContext(stepCanvas, colorSpace)
    stepCtx.imageSmoothingEnabled = true
    stepCtx.imageSmoothingQuality = 'high'
    stepCtx.drawImage(current, 0, 0, nextW, nextH)
    current = stepCanvas
    curW = nextW
    curH = nextH
  }

  // Subtle 3x3 unsharp mask when destination pixel budget <= 8MP
  if (targetW * targetH <= MAX_USM_PIXELS && targetW >= 3 && targetH >= 3) {
    const sharpCanvas = canvasFactory(targetW, targetH)
    const { ctx: sharpCtx } = acquire2DContext(sharpCanvas, colorSpace)
    sharpCtx.imageSmoothingEnabled = true
    sharpCtx.imageSmoothingQuality = 'high'
    sharpCtx.drawImage(current, 0, 0, targetW, targetH)

    if (typeof sharpCtx.getImageData === 'function' && typeof sharpCtx.putImageData === 'function') {
      try {
        const imgData = sharpCtx.getImageData(0, 0, targetW, targetH)
        applySubtleUnsharpMask(imgData.data, targetW, targetH, USM_AMOUNT, USM_THRESHOLD)
        sharpCtx.putImageData(imgData, 0, 0)
      } catch {
        // Ignore security/tainted canvas errors and fall through to unsharpened high-quality step
      }
    }

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sharpCanvas, dx, dy, dw, dh)
    return
  }

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(current, dx, dy, dw, dh)
}

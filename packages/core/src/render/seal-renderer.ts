import type {
  AssetLoader,
  Canvas2DContextLike,
  MainPhotoRect,
  SealStampOptions,
  SealStyle,
} from '../types'
import { getDrawableSize } from './text-renderer'

const SEAL_VERMILION = '#B82924'
const SEAL_CARVED_WHITE = '#F8F4EC'
const SEAL_ZHUWEN_FILL = 'rgba(248, 244, 236, 0.08)'
const SEAL_FONT_STACK = '"Noto Serif SC", "Songti SC", "STSong", "PingFang SC", "IBM Plex Sans", serif'

export interface DrawSealStampOptions {
  text: string
  style: SealStyle
  opacity?: number
}

function clamp(value: number, min: number, max: number): number {
  if (value <= min) return min
  if (value >= max) return max
  return value
}

function traceRoundedSealRect(
  ctx: Canvas2DContextLike,
  x: number,
  y: number,
  size: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, size / 2))
  ctx.beginPath()
  if (r <= 0) {
    ctx.rect(x, y, size, size)
    return
  }
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + size - r, y)
  ctx.quadraticCurveTo(x + size, y, x + size, y + r)
  ctx.lineTo(x + size, y + size - r)
  ctx.quadraticCurveTo(x + size, y + size, x + size - r, y + size)
  ctx.lineTo(x + r, y + size)
  ctx.quadraticCurveTo(x, y + size, x, y + size - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/**
 * Renders a traditional Chinese square vermilion seal / chop stamp (`zhuwen` 朱文 or `baiwen` 白文)
 * with classic vertical right-to-left character arrangement for 1–4 characters.
 * `(x, y)` specifies the top-left corner of the `sizePx × sizePx` seal bounding box.
 */
export function drawSealStamp(
  ctx: Canvas2DContextLike,
  x: number,
  y: number,
  sizePx: number,
  options: DrawSealStampOptions,
): void {
  if (!Number.isFinite(sizePx) || sizePx <= 0) {
    return
  }
  const chars = Array.from((options.text ?? '').trim()).slice(0, 4)
  if (chars.length === 0) {
    return
  }

  const opacity = clamp(
    options.opacity !== undefined && Number.isFinite(options.opacity) ? options.opacity : 1,
    0,
    1,
  )
  if (opacity <= 0) {
    return
  }

  const style: SealStyle = options.style === 'baiwen' ? 'baiwen' : 'zhuwen'
  const cornerRadius = sizePx * 0.08
  const borderWidth = Math.max(1.5, sizePx * 0.068)
  const inset = style === 'zhuwen' ? borderWidth * 1.15 : sizePx * 0.085
  const innerSize = Math.max(1, sizePx - inset * 2)
  const innerX = x + inset
  const innerY = y + inset
  const centerX = x + sizePx / 2
  const centerY = y + sizePx / 2

  ctx.save()
  const prevAlpha = typeof ctx.globalAlpha === 'number' && Number.isFinite(ctx.globalAlpha)
    ? ctx.globalAlpha
    : 1
  ctx.globalAlpha = prevAlpha * opacity

  if (style === 'baiwen') {
    // Solid vermilion carved seal with crisp warm-white characters
    traceRoundedSealRect(ctx, x, y, sizePx, cornerRadius)
    ctx.fillStyle = SEAL_VERMILION
    ctx.fill()
    ctx.fillStyle = SEAL_CARVED_WHITE
  } else {
    // Zhuwen: soft paper backing + crisp vermilion frame + vermilion characters
    const halfBorder = borderWidth / 2
    traceRoundedSealRect(
      ctx,
      x + halfBorder,
      y + halfBorder,
      Math.max(1, sizePx - borderWidth),
      Math.max(0, cornerRadius - halfBorder * 0.5),
    )
    ctx.fillStyle = SEAL_ZHUWEN_FILL
    ctx.fill()
    ctx.strokeStyle = SEAL_VERMILION
    ctx.lineWidth = borderWidth
    if (typeof ctx.stroke === 'function') {
      ctx.stroke()
    }
    ctx.fillStyle = SEAL_VERMILION
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const colLeftX = innerX + innerSize * 0.27
  const colRightX = innerX + innerSize * 0.73
  const rowTopY = innerY + innerSize * 0.27
  const rowBottomY = innerY + innerSize * 0.73

  if (chars.length === 1) {
    const fontPx = Math.max(6, Math.round(innerSize * 0.68))
    ctx.font = `700 ${fontPx}px ${SEAL_FONT_STACK}`
    ctx.fillText(chars[0], centerX, centerY)
  } else if (chars.length === 2) {
    const fontPx = Math.max(6, Math.round(innerSize * 0.42))
    ctx.font = `700 ${fontPx}px ${SEAL_FONT_STACK}`
    ctx.fillText(chars[0], centerX, rowTopY)
    ctx.fillText(chars[1], centerX, rowBottomY)
  } else if (chars.length === 3) {
    // Traditional 3-char layout: right column top/bottom, left column centered
    const fontPx = Math.max(6, Math.round(innerSize * 0.36))
    ctx.font = `700 ${fontPx}px ${SEAL_FONT_STACK}`
    ctx.fillText(chars[0], colRightX, rowTopY)
    ctx.fillText(chars[1], colRightX, rowBottomY)
    ctx.fillText(chars[2], colLeftX, centerY)
  } else {
    // Traditional 2x2 right-to-left: [0] TR, [1] BR, [2] TL, [3] BL
    const fontPx = Math.max(6, Math.round(innerSize * 0.36))
    ctx.font = `700 ${fontPx}px ${SEAL_FONT_STACK}`
    ctx.fillText(chars[0], colRightX, rowTopY)
    ctx.fillText(chars[1], colRightX, rowBottomY)
    ctx.fillText(chars[2], colLeftX, rowTopY)
    ctx.fillText(chars[3], colLeftX, rowBottomY)
  }

  ctx.restore()
}

export interface SealOverlayParams {
  ctx: Canvas2DContextLike
  seal: SealStampOptions | undefined
  targetRect: Pick<MainPhotoRect, 'x' | 'y' | 'width' | 'height'>
  canvasWidth: number
  canvasHeight: number
  assetLoader: AssetLoader
}

/**
 * Renders the global corner seal stamp overlay when `config.seal?.enabled` is true.
 * Uses `seal.imageUrl` if provided and loadable, otherwise draws the procedural vermilion chop.
 */
export async function drawSealOverlay(params: SealOverlayParams): Promise<boolean> {
  const { ctx, seal, targetRect, canvasWidth, canvasHeight, assetLoader } = params
  if (!seal?.enabled) {
    return false
  }

  const hasText = Boolean(seal.text && seal.text.trim())
  const hasImage = Boolean(seal.imageUrl && seal.imageUrl.trim())
  if (!hasText && !hasImage) {
    return false
  }

  const opacity = clamp(
    Number.isFinite(seal.opacity) ? seal.opacity : 0.92,
    0,
    1,
  )
  if (opacity <= 0) {
    return false
  }

  const refRect =
    targetRect.width > 0 && targetRect.height > 0
      ? targetRect
      : { x: 0, y: 0, width: canvasWidth, height: canvasHeight }
  const shortEdge = Math.min(refRect.width, refRect.height)
  const sizePct = clamp(Number.isFinite(seal.sizePercent) ? seal.sizePercent : 6, 1, 40)
  const sizePx = Math.max(16, Math.round(shortEdge * (sizePct / 100)))
  const marginPx = Math.max(12, Math.round(shortEdge * 0.035))

  const isRight = seal.position === 'bottom-right' || seal.position === 'top-right'
  const isBottom = seal.position === 'bottom-right' || seal.position === 'bottom-left'

  const x = isRight
    ? refRect.x + refRect.width - marginPx - sizePx
    : refRect.x + marginPx
  const y = isBottom
    ? refRect.y + refRect.height - marginPx - sizePx
    : refRect.y + marginPx

  if (hasImage && seal.imageUrl) {
    const img = await assetLoader(seal.imageUrl.trim())
    if (img) {
      const nat = getDrawableSize(img)
      if (nat.width > 0 && nat.height > 0) {
        const fit = Math.min(sizePx / nat.width, sizePx / nat.height)
        const dw = Math.max(1, nat.width * fit)
        const dh = Math.max(1, nat.height * fit)
        const dx = x + (sizePx - dw) / 2
        const dy = y + (sizePx - dh) / 2
        ctx.save()
        const prevAlpha = typeof ctx.globalAlpha === 'number' && Number.isFinite(ctx.globalAlpha)
          ? ctx.globalAlpha
          : 1
        ctx.globalAlpha = prevAlpha * opacity
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, dx, dy, dw, dh)
        ctx.restore()
        return true
      }
    }
  }

  if (hasText) {
    drawSealStamp(ctx, x, y, sizePx, {
      text: seal.text,
      style: seal.style,
      opacity,
    })
    return true
  }

  return false
}

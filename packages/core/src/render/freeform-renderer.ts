import type {
  AssetLoader,
  BrandInfo,
  Canvas2DContextLike,
  ExifData,
  FontStyle,
  FrameConfig,
  FreeformLayer,
  FreeformOptions,
  ImageDrawable,
  PaletteSwatch,
} from '../types'
import { resolveAutoContrastColor, getDrawableSize } from './text-renderer'
import { renderSlotTextLine } from './editorial-renderers'
import { drawSealStamp } from './seal-renderer'

export const DEFAULT_FREEFORM_OPTIONS: FreeformOptions = {
  backgroundPaddingPercent: 8,
  layers: [],
}

export interface FreeformLayersParams {
  ctx: Canvas2DContextLike
  canvasWidth: number
  canvasHeight: number
  layers: FreeformLayer[]
  exif: ExifData
  config: FrameConfig
  isDarkBg: boolean
  brandInfo: BrandInfo | null
  swatches: PaletteSwatch[]
  assetLoader: AssetLoader
}

function clamp(value: number, min: number, max: number): number {
  if (value <= min) return min
  if (value >= max) return max
  return value
}

async function resolveFreeformBrandLogo(
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
  assetLoader: AssetLoader,
): Promise<{ drawable: ImageDrawable; natWidth: number; natHeight: number } | null> {
  const makeOverride = config.fieldOverrides?.Make
  let logoPath = ''
  if (makeOverride?.visible === false) {
    logoPath = ''
  } else if (makeOverride?.enabled && makeOverride.type === 'image') {
    logoPath = (
      !isDarkBg
        ? makeOverride.darkImageUrl || makeOverride.lightImageUrl || makeOverride.value
        : makeOverride.lightImageUrl || makeOverride.darkImageUrl || makeOverride.value
    ).trim()
  } else if (brandInfo) {
    logoPath = !isDarkBg ? brandInfo.darkLogoPath : brandInfo.lightLogoPath
  }

  if (!logoPath) {
    return null
  }

  const loaded = await assetLoader(logoPath)
  if (!loaded) {
    return null
  }

  const nat = getDrawableSize(loaded)
  if (nat.width <= 0 || nat.height <= 0) {
    return null
  }

  return { drawable: loaded, natWidth: nat.width, natHeight: nat.height }
}

function drawPaletteStrip(
  ctx: Canvas2DContextLike,
  swatches: PaletteSwatch[],
  width: number,
  height: number,
  isDarkBg: boolean,
): boolean {
  if (swatches.length === 0 || width <= 0 || height <= 0) {
    return false
  }
  const x0 = -width / 2
  const y0 = -height / 2
  const segW = width / swatches.length

  for (let i = 0; i < swatches.length; i++) {
    ctx.fillStyle = swatches[i].hex
    const sx = x0 + i * segW
    const sw = i === swatches.length - 1 ? width - i * segW : segW + 0.5
    ctx.fillRect(sx, y0, sw, height)
  }

  // Subtle hairline frame for separation against matching backdrops
  if (typeof ctx.strokeRect === 'function') {
    ctx.strokeStyle = isDarkBg ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.16)'
    ctx.lineWidth = Math.max(1, height * 0.06)
    ctx.strokeRect(x0, y0, width, height)
  }

  return true
}

/**
 * Renders Freeform Canvas layers positioned by `(xPercent, yPercent)` relative to final
 * `canvasWidth × canvasHeight` and scaled proportionally to `Math.min(canvasWidth, canvasHeight)`
 * so preview (`<=1600px`) and 50MP exports align pixel-for-pixel.
 */
export async function renderFreeformLayers(params: FreeformLayersParams): Promise<number> {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    layers,
    exif,
    config,
    isDarkBg,
    brandInfo,
    swatches,
    assetLoader,
  } = params

  if (!Array.isArray(layers) || layers.length === 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return 0
  }

  const refEdge = Math.min(canvasWidth, canvasHeight)
  let renderedCount = 0

  for (const layer of layers) {
    const scale = clamp(Number.isFinite(layer.scale) ? layer.scale : 1, 0.2, 3.0)
    const opacity = clamp(Number.isFinite(layer.opacity) ? layer.opacity : 1, 0, 1)
    if (opacity <= 0) {
      continue
    }

    const cx = (clamp(Number.isFinite(layer.xPercent) ? layer.xPercent : 50, 0, 100) / 100) * canvasWidth
    const cy = (clamp(Number.isFinite(layer.yPercent) ? layer.yPercent : 50, 0, 100) / 100) * canvasHeight
    const rotationDeg = layer.rotationDeg && Number.isFinite(layer.rotationDeg) ? layer.rotationDeg : 0
    const canTransform =
      typeof ctx.translate === 'function' && typeof ctx.rotate === 'function'

    ctx.save()
    const prevAlpha = typeof ctx.globalAlpha === 'number' && Number.isFinite(ctx.globalAlpha)
      ? ctx.globalAlpha
      : 1
    ctx.globalAlpha = prevAlpha * opacity

    if (canTransform) {
      ctx.translate(cx, cy)
      if (rotationDeg !== 0) {
        ctx.rotate((rotationDeg * Math.PI) / 180)
      }
    }

    const localX = canTransform ? 0 : cx
    const localY = canTransform ? 0 : cy
    let didDraw = false

    if (layer.kind === 'text') {
      const tpl = (layer.template ?? '').trim()
      if (tpl) {
        const defaultColor = isDarkBg ? '#f4f4f5' : '#18181b'
        const rawColor = layer.font?.color ?? defaultColor
        const resolvedColor =
          layer.font?.color && layer.font.color.trim().toLowerCase() !== 'auto'
            ? layer.font.color
            : resolveAutoContrastColor(rawColor, config.backgroundMode, isDarkBg)

        const fontStyle: FontStyle = {
          fontFamily: layer.font?.fontFamily || config.defaultFont || 'sans-serif',
          cjkFontFamily: layer.font?.cjkFontFamily ?? config.defaultCjkFont,
          sizePercent: layer.font?.sizePercent ?? 2.8,
          bold: layer.font?.bold ?? false,
          italic: layer.font?.italic ?? false,
          color: resolvedColor,
          caseTransform: layer.font?.caseTransform ?? 'default',
        }

        const sizeRatio = clamp(fontStyle.sizePercent, 0.5, 20) / 100
        const fontSizePx = Math.max(8, refEdge * sizeRatio * scale)
        const maxW = canvasWidth * 0.9

        const res = await renderSlotTextLine(
          ctx,
          tpl,
          fontStyle,
          localX,
          localY,
          maxW,
          'center',
          exif,
          config,
          isDarkBg,
          brandInfo,
          assetLoader,
          fontSizePx,
        )
        didDraw = res.drawn
      }
    } else if (layer.kind === 'brand-logo') {
      const logo = await resolveFreeformBrandLogo(config, isDarkBg, brandInfo, assetLoader)
      if (logo) {
        const aspect = logo.natWidth / logo.natHeight
        const targetH = Math.max(8, refEdge * 0.042 * scale * (aspect < 1.35 ? 1.2 : 1.0))
        const maxW = Math.max(targetH, refEdge * 0.28 * scale)
        const fit = Math.min(maxW / logo.natWidth, targetH / logo.natHeight)
        const dw = Math.max(1, logo.natWidth * fit)
        const dh = Math.max(1, logo.natHeight * fit)
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(logo.drawable, localX - dw / 2, localY - dh / 2, dw, dh)
        didDraw = true
      }
    } else if (layer.kind === 'palette-strip') {
      const stripW = Math.max(24, refEdge * 0.22 * scale)
      const stripH = Math.max(6, refEdge * 0.024 * scale)
      if (canTransform) {
        didDraw = drawPaletteStrip(ctx, swatches, stripW, stripH, isDarkBg)
      } else if (swatches.length > 0) {
        const x0 = localX - stripW / 2
        const y0 = localY - stripH / 2
        const segW = stripW / swatches.length
        for (let i = 0; i < swatches.length; i++) {
          ctx.fillStyle = swatches[i].hex
          ctx.fillRect(x0 + i * segW, y0, i === swatches.length - 1 ? stripW - i * segW : segW + 0.5, stripH)
        }
        didDraw = true
      }
    } else if (layer.kind === 'seal') {
      const sizePx = Math.max(16, Math.round(refEdge * 0.075 * scale))
      const sealUrl = (layer.sealImageUrl ?? '').trim()
      if (sealUrl) {
        const loaded = await assetLoader(sealUrl)
        if (loaded) {
          const nat = getDrawableSize(loaded)
          if (nat.width > 0 && nat.height > 0) {
            const fit = Math.min(sizePx / nat.width, sizePx / nat.height)
            const dw = Math.max(1, nat.width * fit)
            const dh = Math.max(1, nat.height * fit)
            ctx.imageSmoothingEnabled = true
            ctx.imageSmoothingQuality = 'high'
            ctx.drawImage(loaded, localX - dw / 2, localY - dh / 2, dw, dh)
            didDraw = true
          }
        }
      }
      if (!didDraw && layer.sealText && layer.sealText.trim()) {
        drawSealStamp(ctx, localX - sizePx / 2, localY - sizePx / 2, sizePx, {
          text: layer.sealText,
          style: layer.sealStyle === 'baiwen' ? 'baiwen' : 'zhuwen',
          opacity: 1, // alpha already applied on ctx
        })
        didDraw = true
      }
    }

    ctx.restore()
    if (didDraw) {
      renderedCount++
    }
  }

  return renderedCount
}

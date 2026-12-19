import {
  applyDeterministicFilmGrain,
  boxBlurRGBA,
  computeAverageBrightness,
  computeRelativeLuminance,
  createMutedWalkColor,
  extractDominantPalette,
  isLightColor,
  parseHexColor,
} from '../blur'
import { applyCanvasSafetyGuard, computeShadowMetrics } from '../layout'
import type {
  AssetLoader,
  BrandInfo,
  Canvas2DContextLike,
  CanvasFactory,
  CanvasLike,
  ColorWalkOptions,
  CornerMinimalOptions,
  ExifData,
  FilmFrameOptions,
  FontStyle,
  FrameConfig,
  ImageDrawable,
  ImageSize,
  LiquidGlassOptions,
  MainPhotoRect,
  PaletteBarOptions,
  PaletteSwatch,
  ResolvedColorSpace,
} from '../types'
import { acquire2DContext } from './color-space'
import { drawHighQualityImage } from './resample'
import {
  type TextSlot,
  buildCanvasFont,
  buildScriptCanvasFont,
  getDrawableSize,
  resolveTemplateSlots,
  splitTextByScript,
} from './text-renderer'

const MONO_FONT_STACK = "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"

export interface EditorialRenderParams {
  source: ImageDrawable
  photoSource?: ImageDrawable
  workSize: ImageSize
  exif: ExifData
  config: FrameConfig
  brandInfo: BrandInfo | null
  canvasFactory: CanvasFactory
  assetLoader: AssetLoader
  colorSpace: ResolvedColorSpace
  guard: { maxEdge?: number; maxPixels?: number }
  paletteOverride?: string[] | null
  isPreview?: boolean
}

export interface EditorialRenderOutput {
  canvas: CanvasLike
  width: number
  height: number
  clamped: boolean
  colorSpace: ResolvedColorSpace
  extractedPalette?: string[]
  mainRect: MainPhotoRect
}

export const DEFAULT_PALETTE_BAR_OPTIONS: PaletteBarOptions = {
  swatchCount: 5,
  swatchShape: 'circle',
  showHex: true,
  sortBy: 'area',
  barHeightPercent: 16,
  borderWidthPercent: 2,
  showCaption: true,
  captionTemplate: '{Make} {Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
}

export const DEFAULT_COLOR_WALK_OPTIONS: ColorWalkOptions = {
  headerMode: 'solid',
  stripeCount: 5,
  headerHeightPercent: 32,
  headlineText: 'COLOR WALK',
  sublineTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} · {DateTimeOriginal}',
  textPositionPercent: 50,
  textColorMode: 'auto',
  showStamp: true,
}

export const DEFAULT_FILM_FRAME_OPTIONS: FilmFrameOptions = {
  variant: 'film-35mm',
  filmStockLabel: 'KODAK PORTRA 400',
  showSprockets: true,
  showFrameNumbers: true,
  grainAmount: 18,
  captionTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
}

export const DEFAULT_LIQUID_GLASS_OPTIONS: LiquidGlassOptions = {
  blurRadius: 22,
  tintOpacity: 0.24,
  borderOpacity: 0.4,
  position: 'bottom',
  cardWidthPercent: 74,
  showBrandLogo: true,
  primaryTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
  secondaryTemplate: '{LensModel} · {DateTimeOriginal}',
}

export const DEFAULT_CORNER_MINIMAL_OPTIONS: CornerMinimalOptions = {
  corner: 'bottom-left',
  showScrim: true,
  showBrandLogo: true,
  primaryTemplate: '{Model}',
  secondaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
  marginPercent: 4,
}

function clampByte(value: number): number {
  if (value <= 0) return 0
  if (value >= 255) return 255
  return Math.round(value)
}

function toNormalizedHex(raw: string): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim().replace(/^#/, '')
  if (
    !/^[0-9a-fA-F]{3,4}$/.test(trimmed) &&
    !/^[0-9a-fA-F]{6}$/.test(trimmed) &&
    !/^[0-9a-fA-F]{8}$/.test(trimmed)
  ) {
    return null
  }
  const { r, g, b } = parseHexColor(raw)
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`
}

function traceRoundedRect(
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

function drawHairlineBox(
  ctx: Canvas2DContextLike,
  x: number,
  y: number,
  w: number,
  h: number,
  thickness: number,
  color: string,
): void {
  const t = Math.max(1, thickness)
  ctx.save()
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, t)
  ctx.fillRect(x, y + h - t, w, t)
  ctx.fillRect(x, y + t, t, Math.max(0, h - t * 2))
  ctx.fillRect(x + w - t, y + t, t, Math.max(0, h - t * 2))
  ctx.restore()
}

function drawPhotoRect(
  ctx: Canvas2DContextLike,
  source: ImageDrawable,
  x: number,
  y: number,
  w: number,
  h: number,
  radiusPx: number,
  config: FrameConfig,
  isDarkBg: boolean,
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
  allowShadow = false,
): void {
  const shadow = allowShadow ? computeShadowMetrics(w, h, config) : { blur: 0, offsetY: 0, extent: 0 }
  const hq = Boolean(config.highQualityResize)

  if (radiusPx > 0) {
    if (shadow.blur > 0) {
      const inset = w > 4 && h > 4 ? 1 : 0
      ctx.save()
      ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'
      ctx.shadowBlur = shadow.blur
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = shadow.offsetY
      ctx.fillStyle = '#000000'
      traceRoundedRect(
        ctx,
        x + inset,
        y + inset,
        w - inset * 2,
        h - inset * 2,
        Math.max(0, radiusPx - inset),
      )
      ctx.fill()
      ctx.restore()
    }

    ctx.save()
    traceRoundedRect(ctx, x, y, w, h, radiusPx)
    ctx.clip()
    drawHighQualityImage(ctx, source, x, y, w, h, canvasFactory, colorSpace, hq)
    ctx.restore()
    return
  }

  ctx.save()
  if (shadow.blur > 0) {
    ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'
    ctx.shadowBlur = shadow.blur
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = shadow.offsetY
  }
  drawHighQualityImage(ctx, source, x, y, w, h, canvasFactory, colorSpace, hq)
  ctx.restore()
}

async function resolveBrandLogoDrawable(
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
  loadAsset: AssetLoader,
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

  const loaded = await loadAsset(logoPath)
  if (!loaded) {
    return null
  }

  const nat = getDrawableSize(loaded)
  if (nat.width <= 0 || nat.height <= 0) {
    return null
  }

  return { drawable: loaded, natWidth: nat.width, natHeight: nat.height }
}

/**
 * Extracts dominant MMCQ swatches from an ImageDrawable on a <= 128px sample buffer,
 * or converts a user-provided paletteOverride hex list directly into PaletteSwatch entries.
 */
export function extractSwatchesFromDrawable(
  source: ImageDrawable,
  count: number,
  sortBy: 'area' | 'luminance',
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
  paletteOverride?: string[] | null,
): PaletteSwatch[] {
  const safeCount = Math.min(8, Math.max(2, Math.round(Number.isFinite(count) ? count : 5)))

  if (Array.isArray(paletteOverride) && paletteOverride.length > 0) {
    const validHexes: string[] = []
    for (const entry of paletteOverride) {
      const norm = toNormalizedHex(entry)
      if (norm) {
        validHexes.push(norm)
      }
      if (validHexes.length >= 8) {
        break
      }
    }

    if (validHexes.length > 0) {
      const area = 1 / validHexes.length
      return validHexes.map((hex) => {
        const { r, g, b } = parseHexColor(hex)
        return {
          hex,
          r,
          g,
          b,
          area,
          luminance: computeRelativeLuminance(hex),
        }
      })
    }
  }

  const nat = getDrawableSize(source)
  if (nat.width > 0 && nat.height > 0) {
    const maxEdge = Math.max(nat.width, nat.height)
    const scale = Math.min(1, 128 / maxEdge)
    const sw = Math.max(1, Math.round(nat.width * scale))
    const sh = Math.max(1, Math.round(nat.height * scale))

    const sampleCanvas = canvasFactory(sw, sh)
    const { ctx: sampleCtx } = acquire2DContext(sampleCanvas, colorSpace)
    sampleCtx.imageSmoothingEnabled = true
    sampleCtx.imageSmoothingQuality = 'high'
    sampleCtx.drawImage(source, 0, 0, sw, sh)

    if (typeof sampleCtx.getImageData === 'function') {
      try {
        const imgData = sampleCtx.getImageData(0, 0, sw, sh)
        const swatches = extractDominantPalette(imgData.data, sw, sh, safeCount, sortBy)
        if (swatches.length > 0) {
          return swatches
        }
      } catch {
        // Fall through to neutral fallback swatch
      }
    }
  }

  return [
    {
      hex: '#71717a',
      r: 113,
      g: 113,
      b: 122,
      area: 1,
      luminance: computeRelativeLuminance('#71717a'),
    },
  ]
}

interface PreparedInlineLine {
  slots: TextSlot[]
  images: Map<string, ImageDrawable>
}

function measureInlineLineWidth(
  ctx: Canvas2DContextLike,
  prepared: PreparedInlineLine,
  fontSizePx: number,
  defaultFont: string,
  defaultCjkFont?: string,
): number {
  const slotGap = Math.max(2, fontSizePx * 0.32)
  let width = 0
  let drawn = 0

  for (let i = 0; i < prepared.slots.length; i++) {
    const slot = prepared.slots[i]
    if (slot.type === 'image') {
      const drawable = prepared.images.get(slot.imageUrl)
      if (!drawable) continue
      const nat = getDrawableSize(drawable)
      const targetH = fontSizePx * 0.9
      const drawW = Math.min(fontSizePx * 4.5, targetH * (nat.width / nat.height))
      if (drawn > 0) width += slotGap
      width += drawW
      drawn++
    } else if (slot.text) {
      if (drawn > 0 && prepared.slots[i - 1]?.type === 'image') {
        width += slotGap
      }
      const hasCjk = Boolean((slot.font.cjkFontFamily || defaultCjkFont || '').trim())
      if (hasCjk) {
        for (const run of splitTextByScript(slot.text)) {
          ctx.font = buildScriptCanvasFont(slot.font, fontSizePx, run.script, defaultFont, defaultCjkFont)
          width += Math.max(0, ctx.measureText(run.text).width || 0)
        }
      } else {
        ctx.font = buildCanvasFont(slot.font, fontSizePx, defaultFont)
        width += Math.max(0, ctx.measureText(slot.text).width || 0)
      }
      drawn++
    }
  }

  return width
}

/**
 * Resolves and renders a single templated text/logo line with dual CJK/Latin script switching,
 * EXIF field overrides, brand SVG embedding, alignment, and automatic horizontal fit scaling.
 */
export async function renderSlotTextLine(
  ctx: Canvas2DContextLike,
  template: string,
  fontStyle: FontStyle,
  x: number,
  y: number,
  maxW: number,
  align: 'left' | 'center' | 'right',
  exif: ExifData,
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
  loadAsset: AssetLoader,
  fontSizePx?: number,
): Promise<{ width: number; height: number; drawn: boolean }> {
  const slots = resolveTemplateSlots(template, fontStyle, exif, config, isDarkBg, brandInfo)
  if (slots.length === 0) {
    return { width: 0, height: 0, drawn: false }
  }

  const images = new Map<string, ImageDrawable>()
  for (const slot of slots) {
    if (slot.type === 'image' && !images.has(slot.imageUrl)) {
      const drawable = await loadAsset(slot.imageUrl)
      if (drawable) {
        const nat = getDrawableSize(drawable)
        if (nat.width > 0 && nat.height > 0) {
          images.set(slot.imageUrl, drawable)
        }
      }
    }
  }

  const prepared: PreparedInlineLine = { slots, images }
  const defaultFont = config.defaultFont || 'sans-serif'
  const defaultCjkFont = config.defaultCjkFont
  const baseSizePx = Math.max(6, fontSizePx ?? fontStyle.sizePercent)

  let measuredW = measureInlineLineWidth(ctx, prepared, baseSizePx, defaultFont, defaultCjkFont)
  if (measuredW <= 0) {
    return { width: 0, height: 0, drawn: false }
  }

  let sizePx = baseSizePx
  if (maxW > 0 && measuredW > maxW) {
    const scale = Math.max(0.35, maxW / measuredW)
    sizePx = Math.max(6, baseSizePx * scale)
    measuredW = measureInlineLineWidth(ctx, prepared, sizePx, defaultFont, defaultCjkFont)
  }

  let cursorX = x
  if (align === 'center') {
    cursorX = x - measuredW / 2
  } else if (align === 'right') {
    cursorX = x - measuredW
  }

  const slotGap = Math.max(2, sizePx * 0.32)
  let drawn = 0

  for (let i = 0; i < prepared.slots.length; i++) {
    const slot = prepared.slots[i]
    if (slot.type === 'image') {
      const drawable = prepared.images.get(slot.imageUrl)
      if (!drawable) continue
      const nat = getDrawableSize(drawable)
      let drawH = sizePx * 0.9
      let drawW = drawH * (nat.width / nat.height)
      const maxLogoW = sizePx * 4.5
      if (drawW > maxLogoW) {
        const ratio = maxLogoW / drawW
        drawW = maxLogoW
        drawH *= ratio
      }
      if (drawn > 0) cursorX += slotGap
      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(drawable, cursorX, y - drawH / 2, drawW, drawH)
      ctx.restore()
      cursorX += drawW
      drawn++
    } else if (slot.text) {
      if (drawn > 0 && prepared.slots[i - 1]?.type === 'image') {
        cursorX += slotGap
      }
      ctx.save()
      ctx.fillStyle = slot.font.color || fontStyle.color
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      const hasCjk = Boolean((slot.font.cjkFontFamily || defaultCjkFont || '').trim())
      if (hasCjk) {
        for (const run of splitTextByScript(slot.text)) {
          ctx.font = buildScriptCanvasFont(slot.font, sizePx, run.script, defaultFont, defaultCjkFont)
          ctx.fillText(run.text, cursorX, y)
          cursorX += Math.max(0, ctx.measureText(run.text).width || 0)
        }
      } else {
        ctx.font = buildCanvasFont(slot.font, sizePx, defaultFont)
        ctx.fillText(slot.text, cursorX, y)
        cursorX += Math.max(0, ctx.measureText(slot.text).width || 0)
      }
      ctx.restore()
      drawn++
    }
  }

  return { width: measuredW, height: sizePx, drawn: drawn > 0 }
}

/**
 * Renders the Palette Bar layout: clean solid frame + bottom swatch strip (circle / square / diamond),
 * optional monospace HEX labels, and optional EXIF caption.
 */
export async function renderPaletteBarLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  const {
    source,
    workSize,
    exif,
    config,
    brandInfo,
    canvasFactory,
    assetLoader,
    colorSpace,
    guard,
    paletteOverride,
  } = params

  const opts: PaletteBarOptions = {
    ...DEFAULT_PALETTE_BAR_OPTIONS,
    ...config.paletteBar,
  }

  const imgW = Math.max(1, Math.round(workSize.width))
  const imgH = Math.max(1, Math.round(workSize.height))
  const shortEdge = Math.min(imgW, imgH)

  const borderPx = Math.round(shortEdge * (Math.max(0, Math.min(25, opts.borderWidthPercent)) / 100))
  const barH = Math.max(64, Math.round(shortEdge * (Math.max(6, Math.min(50, opts.barHeightPercent)) / 100)))

  const rawCanvasW = imgW + borderPx * 2
  const rawCanvasH = imgH + borderPx + barH

  const guarded = applyCanvasSafetyGuard(rawCanvasW, rawCanvasH, guard.maxEdge, guard.maxPixels)
  const s = guarded.scale
  const canvasW = guarded.width
  const canvasH = guarded.height

  const scaledBorder = Math.round(borderPx * s)
  const mainX = scaledBorder
  const mainY = scaledBorder
  const mainW = Math.max(1, Math.min(canvasW - mainX, Math.round(imgW * s)))
  const mainH = Math.max(1, Math.min(canvasH - mainY, Math.round(imgH * s)))
  const barY = mainY + mainH
  const actualBarH = Math.max(1, canvasH - barY)

  const bgColor = config.solidColor || '#ffffff'
  const isDarkBg = !isLightColor(bgColor)
  const primaryText = isDarkBg ? '#f4f4f5' : '#18181b'
  const secondaryText = isDarkBg ? 'rgba(244, 244, 245, 0.68)' : 'rgba(24, 24, 27, 0.65)'
  const swatchStroke = isDarkBg ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.12)'

  const outCanvas = canvasFactory(canvasW, canvasH)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

  ctx.save()
  ctx.fillStyle = bgColor
  ctx.fillRect(0, 0, canvasW, canvasH)
  ctx.restore()

  const radiusPx =
    config.radiusEnabled && config.radius > 0
      ? Math.min(mainW / 2, mainH / 2, Math.round(Math.min(mainW, mainH) * (config.radius / 1000)))
      : 0

  const photoDrawable = params.photoSource ?? source
  drawPhotoRect(
    ctx,
    photoDrawable,
    mainX,
    mainY,
    mainW,
    mainH,
    radiusPx,
    config,
    isDarkBg,
    canvasFactory,
    actualColorSpace,
    true,
  )

  const swatches = extractSwatchesFromDrawable(
    source,
    opts.swatchCount,
    opts.sortBy,
    canvasFactory,
    actualColorSpace,
    paletteOverride,
  )

  const captionFont: FontStyle = {
    fontFamily: config.defaultFont || 'sans-serif',
    cjkFontFamily: config.defaultCjkFont,
    sizePercent: 0,
    bold: false,
    italic: false,
    color: secondaryText,
    caseTransform: 'default',
  }

  const hasCaption =
    opts.showCaption &&
    resolveTemplateSlots(opts.captionTemplate, captionFont, exif, config, isDarkBg, brandInfo).length > 0

  const padX = Math.max(scaledBorder, Math.round(canvasW * 0.06))
  const contentW = Math.max(40, canvasW - padX * 2)
  const n = Math.max(1, swatches.length)
  const slotW = contentW / n

  // Auto-constrain swatch bounding diameter vertically & horizontally so swatches never overlap
  const maxDiamV =
    actualBarH *
    (hasCaption ? (opts.showHex ? 0.3 : 0.42) : opts.showHex ? 0.38 : 0.5)
  const maxDiamH = slotW * (opts.showHex ? 0.52 : 0.66)
  const swatchSize = Math.max(8, Math.min(maxDiamV, maxDiamH))
  const swatchRadius = swatchSize / 2

  const stepX = Math.min(slotW, swatchSize * (opts.showHex ? 2.2 : 1.75))
  const totalSpan = stepX * (n - 1)
  const startCenterX = canvasW / 2 - totalSpan / 2

  const swatchCenterY = hasCaption
    ? barY + actualBarH * (opts.showHex ? 0.33 : 0.38)
    : barY + actualBarH * (opts.showHex ? 0.39 : 0.5)
  const hexY = swatchCenterY + swatchRadius + Math.max(8, actualBarH * (hasCaption ? 0.11 : 0.14))
  const captionY = barY + actualBarH * 0.82

  const hexFontPx = Math.max(8, Math.min(actualBarH * 0.115, stepX * 0.175))

  for (let i = 0; i < swatches.length; i++) {
    const swatch = swatches[i]
    const cx = startCenterX + i * stepX

    ctx.save()
    ctx.fillStyle = swatch.hex
    if (opts.swatchShape === 'diamond') {
      // 45-degree rotated diamond with exact outer width/height = swatchSize
      ctx.beginPath()
      ctx.moveTo(cx, swatchCenterY - swatchRadius)
      ctx.lineTo(cx + swatchRadius, swatchCenterY)
      ctx.lineTo(cx, swatchCenterY + swatchRadius)
      ctx.lineTo(cx - swatchRadius, swatchCenterY)
      ctx.closePath()
      ctx.fill()
    } else if (opts.swatchShape === 'square') {
      traceRoundedRect(
        ctx,
        cx - swatchRadius,
        swatchCenterY - swatchRadius,
        swatchSize,
        swatchSize,
        Math.max(2, swatchSize * 0.14),
      )
      ctx.fill()
    } else {
      if (typeof ctx.arc === 'function') {
        ctx.beginPath()
        ctx.arc(cx, swatchCenterY, swatchRadius, 0, Math.PI * 2)
        ctx.closePath()
        ctx.fill()
      } else {
        traceRoundedRect(
          ctx,
          cx - swatchRadius,
          swatchCenterY - swatchRadius,
          swatchSize,
          swatchSize,
          swatchRadius,
        )
        ctx.fill()
      }
    }

    if (typeof ctx.stroke === 'function') {
      ctx.strokeStyle = swatchStroke
      ctx.lineWidth = Math.max(1, swatchSize * 0.03)
      ctx.stroke()
    }
    ctx.restore()

    if (opts.showHex) {
      ctx.save()
      ctx.font = `${hexFontPx}px ${MONO_FONT_STACK}`
      ctx.fillStyle = primaryText
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(swatch.hex.toUpperCase(), cx, hexY)
      ctx.restore()
    }
  }

  if (hasCaption) {
    const captionPx = Math.max(9, Math.round(actualBarH * 0.135))
    await renderSlotTextLine(
      ctx,
      opts.captionTemplate,
      captionFont,
      canvasW / 2,
      captionY,
      contentW,
      'center',
      exif,
      config,
      isDarkBg,
      brandInfo,
      assetLoader,
      captionPx,
    )
  }

  return {
    canvas: outCanvas,
    width: canvasW,
    height: canvasH,
    clamped: guarded.clamped,
    colorSpace: actualColorSpace,
    extractedPalette: swatches.map((sw) => sw.hex),
    mainRect: {
      x: mainX,
      y: mainY,
      width: mainW,
      height: mainH,
      radiusPx,
    },
  }
}

/**
 * Renders the Color Walk editorial layout: top muted solid or striped chromatic header block
 * with headline + subline stamp and BT.709 auto-contrast (per-stripe in stripes mode), above a full-width photo.
 */
export async function renderColorWalkLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  const {
    source,
    workSize,
    exif,
    config,
    brandInfo,
    canvasFactory,
    assetLoader,
    colorSpace,
    guard,
    paletteOverride,
  } = params

  const opts: ColorWalkOptions = {
    ...DEFAULT_COLOR_WALK_OPTIONS,
    ...config.colorWalk,
  }

  const imgW = Math.max(1, Math.round(workSize.width))
  const imgH = Math.max(1, Math.round(workSize.height))
  const headerH = Math.max(
    80,
    Math.round(imgW * (Math.max(10, Math.min(80, opts.headerHeightPercent)) / 100)),
  )

  const rawCanvasW = imgW
  const rawCanvasH = headerH + imgH
  const guarded = applyCanvasSafetyGuard(rawCanvasW, rawCanvasH, guard.maxEdge, guard.maxPixels)
  const s = guarded.scale
  const canvasW = guarded.width
  const canvasH = guarded.height

  const scaledHeaderH = Math.max(1, Math.round(headerH * s))
  const mainX = 0
  const mainY = scaledHeaderH
  const mainW = canvasW
  const mainH = Math.max(1, canvasH - scaledHeaderH)

  const swatchCount = opts.headerMode === 'stripes' ? Math.min(8, Math.max(2, Math.round(opts.stripeCount))) : 5
  const swatches = extractSwatchesFromDrawable(
    source,
    swatchCount,
    'area',
    canvasFactory,
    colorSpace,
    paletteOverride,
  )

  const outCanvas = canvasFactory(canvasW, canvasH)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

  const dominantHex = swatches[0]?.hex ?? '#52525b'
  const mutedWalkHex = createMutedWalkColor(dominantHex)

  if (opts.headerMode === 'stripes' && swatches.length > 0) {
    const n = swatches.length
    for (let i = 0; i < n; i++) {
      const y0 = Math.round((i * scaledHeaderH) / n)
      const y1 = Math.round(((i + 1) * scaledHeaderH) / n)
      ctx.save()
      ctx.fillStyle = swatches[i].hex
      ctx.fillRect(0, y0, canvasW, Math.max(1, y1 - y0))
      ctx.restore()
    }
  } else {
    ctx.save()
    ctx.fillStyle = mutedWalkHex
    ctx.fillRect(0, 0, canvasW, scaledHeaderH)
    ctx.restore()
  }

  // Draw full-width photo below header
  drawPhotoRect(
    ctx,
    params.photoSource ?? source,
    mainX,
    mainY,
    mainW,
    mainH,
    0,
    config,
    false,
    canvasFactory,
    actualColorSpace,
    false,
  )

  const resolveContrastAtY = (
    yPos: number,
  ): { isDark: boolean; primary: string; secondary: string; rule: string } => {
    let bgHex = mutedWalkHex
    if (opts.headerMode === 'stripes' && swatches.length > 0) {
      const idx = Math.min(
        swatches.length - 1,
        Math.max(0, Math.floor((yPos / Math.max(1, scaledHeaderH)) * swatches.length)),
      )
      bgHex = swatches[idx].hex
    }

    const isDark =
      opts.textColorMode === 'light'
        ? true
        : opts.textColorMode === 'dark'
          ? false
          : !isLightColor(bgHex)

    return {
      isDark,
      primary: isDark ? '#fafaf9' : '#18181b',
      secondary: isDark ? 'rgba(250, 250, 249, 0.8)' : 'rgba(24, 24, 27, 0.74)',
      rule: isDark ? 'rgba(250, 250, 249, 0.45)' : 'rgba(24, 24, 27, 0.35)',
    }
  }

  const posRatio = Math.max(15, Math.min(85, opts.textPositionPercent)) / 100
  const anchorY = scaledHeaderH * posRatio
  const headlinePx = Math.max(16, Math.round(Math.min(canvasW * 0.068, scaledHeaderH * 0.24)))
  const sublinePx = Math.max(10, Math.round(headlinePx * 0.36))
  const maxTextW = Math.max(60, canvasW * 0.86)

  const hasHeadline = Boolean(opts.headlineText && opts.headlineText.trim())
  const hasSubline = Boolean(opts.sublineTemplate && opts.sublineTemplate.trim())

  const headlineY = hasHeadline && hasSubline ? anchorY - headlinePx * 0.36 : anchorY
  const sublineY = hasHeadline && hasSubline ? anchorY + headlinePx * 0.56 : anchorY

  let maxDrawnWidth = 0

  if (hasHeadline) {
    const c = resolveContrastAtY(headlineY)
    const headlineFont: FontStyle = {
      fontFamily: config.defaultFont || 'sans-serif',
      cjkFontFamily: config.defaultCjkFont,
      sizePercent: 0,
      bold: true,
      italic: false,
      color: c.primary,
      caseTransform: 'default',
    }
    const res = await renderSlotTextLine(
      ctx,
      opts.headlineText,
      headlineFont,
      canvasW / 2,
      headlineY,
      maxTextW,
      'center',
      exif,
      config,
      c.isDark,
      brandInfo,
      assetLoader,
      headlinePx,
    )
    maxDrawnWidth = Math.max(maxDrawnWidth, res.width)
  }

  if (hasSubline) {
    const c = resolveContrastAtY(sublineY)
    const sublineFont: FontStyle = {
      fontFamily: config.defaultFont || 'sans-serif',
      cjkFontFamily: config.defaultCjkFont,
      sizePercent: 0,
      bold: false,
      italic: false,
      color: c.secondary,
      caseTransform: 'default',
    }
    const res = await renderSlotTextLine(
      ctx,
      opts.sublineTemplate,
      sublineFont,
      canvasW / 2,
      sublineY,
      maxTextW,
      'center',
      exif,
      config,
      c.isDark,
      brandInfo,
      assetLoader,
      sublinePx,
    )
    maxDrawnWidth = Math.max(maxDrawnWidth, res.width)
  }

  if (opts.showStamp && maxDrawnWidth > 0) {
    const stampContrast = resolveContrastAtY(anchorY)
    const stampPadX = Math.max(16, Math.round(headlinePx * 0.65))
    const stampPadY = Math.max(10, Math.round(headlinePx * 0.42))
    const boxW = Math.min(canvasW * 0.92, maxDrawnWidth + stampPadX * 2)
    const boxH =
      (hasHeadline && hasSubline
        ? sublineY - headlineY + headlinePx * 0.55 + sublinePx * 0.55
        : headlinePx) +
      stampPadY * 2
    const boxX = Math.round((canvasW - boxW) / 2)
    const boxY = Math.round(anchorY - boxH / 2)
    const hairline = Math.max(1, Math.round(Math.min(canvasW, scaledHeaderH) * 0.0025))
    drawHairlineBox(ctx, boxX, boxY, Math.round(boxW), Math.round(boxH), hairline, stampContrast.rule)
  }

  return {
    canvas: outCanvas,
    width: canvasW,
    height: canvasH,
    clamped: guarded.clamped,
    colorSpace: actualColorSpace,
    extractedPalette: swatches.map((sw) => sw.hex),
    mainRect: {
      x: mainX,
      y: mainY,
      width: mainW,
      height: mainH,
      radiusPx: 0,
    },
  }
}

function fillTexturedRebate(
  ctx: Canvas2DContextLike,
  canvasW: number,
  canvasH: number,
  baseHex: string,
  grainAmount: number,
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
  isPreview: boolean,
): void {
  ctx.save()
  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, canvasW, canvasH)
  ctx.restore()

  if (grainAmount <= 0) {
    return
  }

  const targetEdge = isPreview ? 320 : 512
  const aspect = canvasW / Math.max(1, canvasH)
  const gw = aspect >= 1 ? Math.min(targetEdge, canvasW) : Math.max(1, Math.round(Math.min(targetEdge, canvasH) * aspect))
  const gh = aspect >= 1 ? Math.max(1, Math.round(gw / aspect)) : Math.min(targetEdge, canvasH)

  const grainCanvas = canvasFactory(gw, gh)
  const { ctx: grainCtx } = acquire2DContext(grainCanvas, colorSpace)
  grainCtx.fillStyle = baseHex
  grainCtx.fillRect(0, 0, gw, gh)

  if (typeof grainCtx.getImageData === 'function' && typeof grainCtx.putImageData === 'function') {
    const imgData = grainCtx.getImageData(0, 0, gw, gh)
    applyDeterministicFilmGrain(imgData.data, gw, gh, grainAmount)
    grainCtx.putImageData(imgData, 0, 0)

    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(grainCanvas, 0, 0, canvasW, canvasH)
    ctx.restore()
  }
}

/**
 * Renders the Film & Gallery Frame engine supporting three archival variants:
 * - 'film-35mm': dark matte rebate, rounded sprockets, amber stock markings & frame numbers, deterministic grain
 * - 'polaroid': warm archival white matte (5% top/sides, 22% bottom) with recessed photo edge
 * - 'gallery-hairline': museum matte with outer padding + crisp 1px inner hairline border + placard caption
 */
export async function renderFilmFrameLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  const {
    source,
    workSize,
    exif,
    config,
    brandInfo,
    canvasFactory,
    assetLoader,
    colorSpace,
    guard,
    isPreview = false,
  } = params

  const opts: FilmFrameOptions = {
    ...DEFAULT_FILM_FRAME_OPTIONS,
    ...config.filmFrame,
  }

  const imgW = Math.max(1, Math.round(workSize.width))
  const imgH = Math.max(1, Math.round(workSize.height))
  const shortEdge = Math.min(imgW, imgH)

  if (opts.variant === 'polaroid') {
    const sidePad = Math.max(16, Math.round(imgW * 0.05))
    const topPad = sidePad
    const bottomPad = Math.max(48, Math.round(imgH * 0.22), Math.round(imgW * 0.14))

    const rawW = imgW + sidePad * 2
    const rawH = topPad + imgH + bottomPad
    const guarded = applyCanvasSafetyGuard(rawW, rawH, guard.maxEdge, guard.maxPixels)
    const s = guarded.scale
    const canvasW = guarded.width
    const canvasH = guarded.height

    const mainX = Math.round(sidePad * s)
    const mainY = Math.round(topPad * s)
    const mainW = Math.max(1, Math.round(imgW * s))
    const mainH = Math.max(1, Math.round(imgH * s))
    const scaledBottom = Math.max(1, canvasH - (mainY + mainH))

    const paperColor = config.solidColor || '#f7f5f0'
    const isDark = !isLightColor(paperColor)

    const outCanvas = canvasFactory(canvasW, canvasH)
    const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

    fillTexturedRebate(
      ctx,
      canvasW,
      canvasH,
      paperColor,
      opts.grainAmount,
      canvasFactory,
      actualColorSpace,
      isPreview,
    )

    drawPhotoRect(
      ctx,
      params.photoSource ?? source,
      mainX,
      mainY,
      mainW,
      mainH,
      0,
      config,
      isDark,
      canvasFactory,
      actualColorSpace,
      false,
    )

    // Crisp recessed instant-film inner edge border
    drawHairlineBox(
      ctx,
      mainX,
      mainY,
      mainW,
      mainH,
      Math.max(1, Math.round(Math.min(canvasW, canvasH) * 0.0014)),
      isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)',
    )

    if (opts.captionTemplate.trim()) {
      const captionFont: FontStyle = {
        fontFamily: config.defaultFont || 'sans-serif',
        cjkFontFamily: config.defaultCjkFont,
        sizePercent: 0,
        bold: false,
        italic: false,
        color: isDark ? '#e4e4e7' : '#27272a',
        caseTransform: 'default',
      }
      const captionPx = Math.max(11, Math.round(scaledBottom * 0.165))
      await renderSlotTextLine(
        ctx,
        opts.captionTemplate,
        captionFont,
        canvasW / 2,
        mainY + mainH + scaledBottom * 0.5,
        Math.max(40, mainW * 0.94),
        'center',
        exif,
        config,
        isDark,
        brandInfo,
        assetLoader,
        captionPx,
      )
    }

    return {
      canvas: outCanvas,
      width: canvasW,
      height: canvasH,
      clamped: guarded.clamped,
      colorSpace: actualColorSpace,
      mainRect: { x: mainX, y: mainY, width: mainW, height: mainH, radiusPx: 0 },
    }
  }

  if (opts.variant === 'gallery-hairline') {
    const outerPad = Math.max(24, Math.round(shortEdge * 0.085))
    const placardExtra = Math.max(36, Math.round(shortEdge * 0.075))

    const rawW = imgW + outerPad * 2
    const rawH = imgH + outerPad * 2 + placardExtra
    const guarded = applyCanvasSafetyGuard(rawW, rawH, guard.maxEdge, guard.maxPixels)
    const s = guarded.scale
    const canvasW = guarded.width
    const canvasH = guarded.height

    const scaledPad = Math.round(outerPad * s)
    const mainX = scaledPad
    const mainY = scaledPad
    const mainW = Math.max(1, Math.round(imgW * s))
    const mainH = Math.max(1, Math.round(imgH * s))

    const paperColor = config.solidColor || '#f6f4ee'
    const isDark = !isLightColor(paperColor)

    const outCanvas = canvasFactory(canvasW, canvasH)
    const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

    fillTexturedRebate(
      ctx,
      canvasW,
      canvasH,
      paperColor,
      opts.grainAmount,
      canvasFactory,
      actualColorSpace,
      isPreview,
    )

    drawPhotoRect(
      ctx,
      params.photoSource ?? source,
      mainX,
      mainY,
      mainW,
      mainH,
      0,
      config,
      isDark,
      canvasFactory,
      actualColorSpace,
      false,
    )

    // Crisp 1px museum hairline inset border around photo
    const insetGap = Math.max(4, Math.round(scaledPad * 0.2))
    const hairlineW = Math.max(1, Math.round(Math.min(canvasW, canvasH) * 0.0011))
    drawHairlineBox(
      ctx,
      mainX - insetGap,
      mainY - insetGap,
      mainW + insetGap * 2,
      mainH + insetGap * 2,
      hairlineW,
      isDark ? 'rgba(244, 244, 245, 0.28)' : 'rgba(24, 24, 27, 0.24)',
    )

    if (opts.captionTemplate.trim()) {
      const placardTop = mainY + mainH + insetGap
      const placardH = Math.max(16, canvasH - placardTop)
      const captionFont: FontStyle = {
        fontFamily: config.defaultFont || 'sans-serif',
        cjkFontFamily: config.defaultCjkFont,
        sizePercent: 0,
        bold: false,
        italic: false,
        color: isDark ? 'rgba(244, 244, 245, 0.78)' : 'rgba(24, 24, 27, 0.72)',
        caseTransform: 'default',
      }
      const captionPx = Math.max(10, Math.round(placardH * 0.2))
      await renderSlotTextLine(
        ctx,
        opts.captionTemplate,
        captionFont,
        canvasW / 2,
        placardTop + placardH * 0.5,
        Math.max(40, mainW * 0.96),
        'center',
        exif,
        config,
        isDark,
        brandInfo,
        assetLoader,
        captionPx,
      )
    }

    return {
      canvas: outCanvas,
      width: canvasW,
      height: canvasH,
      clamped: guarded.clamped,
      colorSpace: actualColorSpace,
      mainRect: { x: mainX, y: mainY, width: mainW, height: mainH, radiusPx: 0 },
    }
  }

  // Default variant: 'film-35mm'
  const railH = Math.max(48, Math.round(shortEdge * 0.135))
  const sidePad = Math.max(16, Math.round(shortEdge * 0.045))

  const rawW = imgW + sidePad * 2
  const rawH = imgH + railH * 2
  const guarded = applyCanvasSafetyGuard(rawW, rawH, guard.maxEdge, guard.maxPixels)
  const s = guarded.scale
  const canvasW = guarded.width
  const canvasH = guarded.height

  const scaledSide = Math.round(sidePad * s)
  const scaledRail = Math.round(railH * s)
  const mainX = scaledSide
  const mainY = scaledRail
  const mainW = Math.max(1, Math.round(imgW * s))
  const mainH = Math.max(1, Math.round(imgH * s))

  const outCanvas = canvasFactory(canvasW, canvasH)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

  const rebateHex = '#141312'
  const grainAmount = opts.grainAmount > 0 ? opts.grainAmount : (config.grainAmount ?? 0)
  fillTexturedRebate(
    ctx,
    canvasW,
    canvasH,
    rebateHex,
    grainAmount,
    canvasFactory,
    actualColorSpace,
    isPreview,
  )

  const gateRadius = config.radiusEnabled ? Math.max(1, Math.round(Math.min(mainW, mainH) * 0.004)) : 0
  drawPhotoRect(
    ctx,
    params.photoSource ?? source,
    mainX,
    mainY,
    mainW,
    mainH,
    gateRadius,
    config,
    true,
    canvasFactory,
    actualColorSpace,
    false,
  )

  // Subtle film gate exposure outline
  drawHairlineBox(ctx, mainX, mainY, mainW, mainH, 1, 'rgba(255, 255, 255, 0.08)')

  // Rounded 35mm sprocket perforations along top & bottom rebate rails
  const holeH = Math.max(8, Math.round(scaledRail * 0.34))
  const holeW = Math.round(holeH * 1.42)
  const holeRadius = Math.max(2, Math.round(holeH * 0.24))
  const topHoleY = Math.round(scaledRail * 0.16)
  const bottomHoleY = canvasH - Math.round(scaledRail * 0.16) - holeH

  if (opts.showSprockets) {
    const pitch = Math.max(holeW + 8, Math.round(holeW * 2.05))
    const count = Math.max(3, Math.floor((canvasW - holeW) / pitch))
    const totalRowW = (count - 1) * pitch + holeW
    const startX = Math.round((canvasW - totalRowW) / 2)

    ctx.save()
    for (let i = 0; i < count; i++) {
      const hx = startX + i * pitch
      ctx.fillStyle = '#292725'
      traceRoundedRect(ctx, hx, topHoleY, holeW, holeH, holeRadius)
      ctx.fill()
      traceRoundedRect(ctx, hx, bottomHoleY, holeW, holeH, holeRadius)
      ctx.fill()
    }
    ctx.restore()
  }

  // Amber film stock label & classic frame numbers along top rebate strip
  const amberColor = '#e59a43'
  const topStripY = opts.showSprockets
    ? topHoleY + holeH + (mainY - (topHoleY + holeH)) * 0.52
    : scaledRail * 0.52
  const labelPx = Math.max(9, Math.round(scaledRail * 0.175))

  if (opts.filmStockLabel && opts.filmStockLabel.trim()) {
    ctx.save()
    ctx.font = `bold ${labelPx}px ${MONO_FONT_STACK}`
    ctx.fillStyle = amberColor
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(opts.filmStockLabel.trim().toUpperCase(), mainX, topStripY)
    ctx.restore()
  }

  if (opts.showFrameNumbers) {
    ctx.save()
    ctx.font = `bold ${labelPx}px ${MONO_FONT_STACK}`
    ctx.fillStyle = amberColor
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText('▶ 35A', canvasW * 0.55, topStripY)
    ctx.textAlign = 'right'
    ctx.fillText('36', mainX + mainW, topStripY)
    ctx.restore()
  }

  // Bottom rebate EXIF caption strip
  if (opts.captionTemplate.trim()) {
    const bottomStripTop = mainY + mainH
    const bottomStripBottom = opts.showSprockets ? bottomHoleY : canvasH
    const bottomStripY = bottomStripTop + (bottomStripBottom - bottomStripTop) * 0.48
    const captionFont: FontStyle = {
      fontFamily: MONO_FONT_STACK,
      cjkFontFamily: config.defaultCjkFont,
      sizePercent: 0,
      bold: false,
      italic: false,
      color: 'rgba(232, 224, 212, 0.86)',
      caseTransform: 'default',
    }
    await renderSlotTextLine(
      ctx,
      opts.captionTemplate,
      captionFont,
      canvasW / 2,
      bottomStripY,
      Math.max(40, mainW * 0.96),
      'center',
      exif,
      config,
      true,
      brandInfo,
      assetLoader,
      Math.max(9, Math.round(scaledRail * 0.165)),
    )
  }

  return {
    canvas: outCanvas,
    width: canvasW,
    height: canvasH,
    clamped: guarded.clamped,
    colorSpace: actualColorSpace,
    mainRect: { x: mainX, y: mainY, width: mainW, height: mainH, radiusPx: gateRadius },
  }
}

/**
 * Renders the Liquid Glass HUD layout: full-bleed (or thinly framed) photo with a floating
 * frosted glass card that crops and blurs the live pixels behind the card via 3-pass BoxBlur,
 * layered with translucent glass tint, specular hairline border, drop shadow, brand logo, and auto-contrast EXIF.
 */
export async function renderLiquidGlassLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  const {
    source,
    workSize,
    exif,
    config,
    brandInfo,
    canvasFactory,
    assetLoader,
    colorSpace,
    guard,
  } = params

  const opts: LiquidGlassOptions = {
    ...DEFAULT_LIQUID_GLASS_OPTIONS,
    ...config.liquidGlass,
  }

  const imgW = Math.max(1, Math.round(workSize.width))
  const imgH = Math.max(1, Math.round(workSize.height))

  const hasThinFrame = config.mainImageWidthRate < 99
  const widthRate = Math.max(0.5, Math.min(1, config.mainImageWidthRate / 100))
  const borderPx = hasThinFrame ? Math.max(8, Math.round((imgW / widthRate - imgW) / 2)) : 0

  const rawW = imgW + borderPx * 2
  const rawH = imgH + borderPx * 2
  const guarded = applyCanvasSafetyGuard(rawW, rawH, guard.maxEdge, guard.maxPixels)
  const s = guarded.scale
  const canvasW = guarded.width
  const canvasH = guarded.height

  const mainX = Math.round(borderPx * s)
  const mainY = Math.round(borderPx * s)
  const mainW = Math.max(1, canvasW - mainX * 2)
  const mainH = Math.max(1, canvasH - mainY * 2)
  const radiusPx =
    hasThinFrame && config.radiusEnabled && config.radius > 0
      ? Math.min(mainW / 2, mainH / 2, Math.round(Math.min(mainW, mainH) * (config.radius / 1000)))
      : 0

  const outCanvas = canvasFactory(canvasW, canvasH)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

  if (hasThinFrame) {
    ctx.save()
    ctx.fillStyle = config.solidColor || '#121214'
    ctx.fillRect(0, 0, canvasW, canvasH)
    ctx.restore()
  }

  const photoDrawable = params.photoSource ?? source
  drawPhotoRect(
    ctx,
    photoDrawable,
    mainX,
    mainY,
    mainW,
    mainH,
    radiusPx,
    config,
    true,
    canvasFactory,
    actualColorSpace,
    hasThinFrame,
  )

  // Floating frosted glass card geometry
  const shortMain = Math.min(mainW, mainH)
  const cardMargin = Math.max(14, Math.round(shortMain * 0.038))
  const maxCardW = Math.max(80, mainW - cardMargin * 2)
  const cardW = Math.min(
    maxCardW,
    Math.max(120, Math.round(mainW * (Math.max(20, Math.min(100, opts.cardWidthPercent)) / 100))),
  )
  const cardH = Math.max(48, Math.round(shortMain * 0.115))
  const cardRadius = Math.max(10, Math.round(cardH * 0.28))
  const cardY = mainY + mainH - cardMargin - cardH

  let cardX: number
  if (opts.position === 'bottom-left') {
    cardX = mainX + cardMargin
  } else if (opts.position === 'bottom-right') {
    cardX = mainX + mainW - cardMargin - cardW
  } else {
    cardX = mainX + Math.round((mainW - cardW) / 2)
  }

  // Crop the live photo pixels directly behind the floating card and blur with 3-pass BoxBlur
  const srcSize = getDrawableSize(source)
  const relX = Math.max(0, Math.min(1, (cardX - mainX) / Math.max(1, mainW)))
  const relY = Math.max(0, Math.min(1, (cardY - mainY) / Math.max(1, mainH)))
  const relW = Math.max(0.01, Math.min(1 - relX, cardW / Math.max(1, mainW)))
  const relH = Math.max(0.01, Math.min(1 - relY, cardH / Math.max(1, mainH)))

  const cropSx = Math.round(relX * srcSize.width)
  const cropSy = Math.round(relY * srcSize.height)
  const cropSw = Math.max(1, Math.min(srcSize.width - cropSx, Math.round(relW * srcSize.width)))
  const cropSh = Math.max(1, Math.min(srcSize.height - cropSy, Math.round(relH * srcSize.height)))

  const blurScale = Math.min(1, 384 / Math.max(cardW, cardH))
  const bw = Math.max(2, Math.round(cardW * blurScale))
  const bh = Math.max(2, Math.round(cardH * blurScale))

  const glassCanvas = canvasFactory(bw, bh)
  const { ctx: glassCtx } = acquire2DContext(glassCanvas, actualColorSpace)
  glassCtx.imageSmoothingEnabled = true
  glassCtx.imageSmoothingQuality = 'high'
  glassCtx.drawImage(photoDrawable, cropSx, cropSy, cropSw, cropSh, 0, 0, bw, bh)

  let avgBackdropBrightness = 110
  if (typeof glassCtx.getImageData === 'function' && typeof glassCtx.putImageData === 'function') {
    try {
      const imgData = glassCtx.getImageData(0, 0, bw, bh)
      avgBackdropBrightness = computeAverageBrightness(imgData.data, bw, bh)
      const blurRadius = Math.max(0, Math.round(opts.blurRadius * blurScale))
      if (blurRadius > 0) {
        const blurred = boxBlurRGBA(imgData.data, bw, bh, blurRadius, 3)
        imgData.data.set(blurred)
        glassCtx.putImageData(imgData, 0, 0)
      }
    } catch {
      // Ignore getImageData errors on restricted contexts
    }
  }

  // Elevation drop shadow drawn BEFORE clip so outer shadow is never clipped
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.30)'
  ctx.shadowBlur = Math.max(8, Math.round(cardH * 0.28))
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = Math.max(2, Math.round(cardH * 0.08))
  ctx.fillStyle = '#000000'
  traceRoundedRect(ctx, cardX + 1, cardY + 1, cardW - 2, cardH - 2, Math.max(0, cardRadius - 1))
  ctx.fill()
  ctx.restore()

  const tintHex = config.solidColor || '#ffffff'
  const tintRgb = parseHexColor(tintHex)
  const tintAlpha = Math.max(0, Math.min(1, opts.tintOpacity))
  const blendedLum =
    (avgBackdropBrightness / 255) * (1 - tintAlpha) + computeRelativeLuminance(tintHex) * tintAlpha
  const cardIsDark = blendedLum <= 0.55

  // Clipped frosted card fill + tint + top specular sheen
  ctx.save()
  traceRoundedRect(ctx, cardX, cardY, cardW, cardH, cardRadius)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(glassCanvas, cardX, cardY, cardW, cardH)

  ctx.fillStyle = `rgba(${tintRgb.r}, ${tintRgb.g}, ${tintRgb.b}, ${tintAlpha})`
  ctx.fillRect(cardX, cardY, cardW, cardH)

  if (typeof ctx.createLinearGradient === 'function') {
    const sheen = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH)
    const sheenAlpha = Math.min(0.45, Math.max(0.06, opts.borderOpacity * 0.45))
    sheen.addColorStop(0, `rgba(255, 255, 255, ${sheenAlpha})`)
    sheen.addColorStop(0.42, 'rgba(255, 255, 255, 0)')
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.06)')
    ctx.fillStyle = sheen
    ctx.fillRect(cardX, cardY, cardW, cardH)
  }
  ctx.restore()

  // Crisp outer specular border hairline
  const borderAlpha = Math.max(0, Math.min(1, opts.borderOpacity))
  if (borderAlpha > 0 && typeof ctx.stroke === 'function') {
    ctx.save()
    traceRoundedRect(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, cardRadius)
    ctx.strokeStyle = cardIsDark
      ? `rgba(255, 255, 255, ${borderAlpha})`
      : `rgba(255, 255, 255, ${Math.min(1, borderAlpha * 1.15)})`
    ctx.lineWidth = Math.max(1, cardH * 0.016)
    ctx.stroke()
    ctx.restore()
  }

  // Card interior: optional brand SVG logo + primary & secondary EXIF lines
  const padX = Math.max(12, Math.round(cardH * 0.34))
  let contentLeft = cardX + padX
  const contentRight = cardX + cardW - padX

  const logo = opts.showBrandLogo
    ? await resolveBrandLogoDrawable(config, cardIsDark, brandInfo, assetLoader)
    : null

  if (logo) {
    const aspect = logo.natWidth / logo.natHeight
    const maxLogoH = cardH * (aspect < 1.35 ? 0.46 : 0.32)
    const maxLogoW = Math.min(cardW * 0.24, cardH * 1.9)
    const fit = Math.min(maxLogoW / logo.natWidth, maxLogoH / logo.natHeight)
    const logoW = Math.max(1, logo.natWidth * fit)
    const logoH = Math.max(1, logo.natHeight * fit)

    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo.drawable, contentLeft, cardY + (cardH - logoH) / 2, logoW, logoH)
    ctx.restore()

    const dividerGap = Math.max(8, Math.round(cardH * 0.22))
    const dividerX = Math.round(contentLeft + logoW + dividerGap)
    const dividerH = Math.round(cardH * 0.44)
    ctx.save()
    ctx.fillStyle = cardIsDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(24, 24, 27, 0.22)'
    ctx.fillRect(dividerX, Math.round(cardY + (cardH - dividerH) / 2), Math.max(1, Math.round(cardH * 0.015)), dividerH)
    ctx.restore()

    contentLeft = dividerX + dividerGap
  }

  const textAvailW = Math.max(40, contentRight - contentLeft)
  const textAlign: 'left' | 'center' = logo || opts.position !== 'bottom' ? 'left' : 'center'
  const textAnchorX = textAlign === 'center' ? cardX + cardW / 2 : contentLeft

  const primaryColor = cardIsDark ? '#ffffff' : '#111114'
  const secondaryColor = cardIsDark ? 'rgba(255, 255, 255, 0.78)' : 'rgba(17, 17, 20, 0.70)'
  const primaryPx = Math.max(11, Math.round(cardH * 0.24))
  const secondaryPx = Math.max(9, Math.round(cardH * 0.175))

  const primaryFont: FontStyle = {
    fontFamily: config.defaultFont || 'sans-serif',
    cjkFontFamily: config.defaultCjkFont,
    sizePercent: 0,
    bold: true,
    italic: false,
    color: primaryColor,
    caseTransform: 'default',
  }
  const secondaryFont: FontStyle = {
    fontFamily: config.defaultFont || 'sans-serif',
    cjkFontFamily: config.defaultCjkFont,
    sizePercent: 0,
    bold: false,
    italic: false,
    color: secondaryColor,
    caseTransform: 'default',
  }

  const hasPrimary =
    resolveTemplateSlots(opts.primaryTemplate, primaryFont, exif, config, cardIsDark, brandInfo).length > 0
  const hasSecondary =
    resolveTemplateSlots(opts.secondaryTemplate, secondaryFont, exif, config, cardIsDark, brandInfo).length > 0

  const cardCenterY = cardY + cardH / 2
  const lineGap = Math.max(3, Math.round(cardH * 0.09))

  if (hasPrimary && hasSecondary) {
    const stackH = primaryPx + lineGap + secondaryPx
    const topY = cardCenterY - stackH / 2
    await renderSlotTextLine(
      ctx,
      opts.primaryTemplate,
      primaryFont,
      textAnchorX,
      topY + primaryPx / 2,
      textAvailW,
      textAlign,
      exif,
      config,
      cardIsDark,
      brandInfo,
      assetLoader,
      primaryPx,
    )
    await renderSlotTextLine(
      ctx,
      opts.secondaryTemplate,
      secondaryFont,
      textAnchorX,
      topY + primaryPx + lineGap + secondaryPx / 2,
      textAvailW,
      textAlign,
      exif,
      config,
      cardIsDark,
      brandInfo,
      assetLoader,
      secondaryPx,
    )
  } else if (hasPrimary) {
    await renderSlotTextLine(
      ctx,
      opts.primaryTemplate,
      primaryFont,
      textAnchorX,
      cardCenterY,
      textAvailW,
      textAlign,
      exif,
      config,
      cardIsDark,
      brandInfo,
      assetLoader,
      primaryPx,
    )
  } else if (hasSecondary) {
    await renderSlotTextLine(
      ctx,
      opts.secondaryTemplate,
      secondaryFont,
      textAnchorX,
      cardCenterY,
      textAvailW,
      textAlign,
      exif,
      config,
      cardIsDark,
      brandInfo,
      assetLoader,
      secondaryPx,
    )
  }

  return {
    canvas: outCanvas,
    width: canvasW,
    height: canvasH,
    clamped: guarded.clamped,
    colorSpace: actualColorSpace,
    mainRect: { x: mainX, y: mainY, width: mainW, height: mainH, radiusPx },
  }
}

/**
 * Renders the Corner Minimal overlay layout: zero outer border (preserves exact source proportions),
 * optional soft corner gradient scrim, optional brand SVG logo, and crisp corner-aligned EXIF lines.
 */
export async function renderCornerMinimalLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  const {
    source,
    workSize,
    exif,
    config,
    brandInfo,
    canvasFactory,
    assetLoader,
    colorSpace,
    guard,
  } = params

  const opts: CornerMinimalOptions = {
    ...DEFAULT_CORNER_MINIMAL_OPTIONS,
    ...config.cornerMinimal,
  }

  const guarded = applyCanvasSafetyGuard(
    workSize.width,
    workSize.height,
    guard.maxEdge,
    guard.maxPixels,
  )
  const canvasW = guarded.width
  const canvasH = guarded.height

  const outCanvas = canvasFactory(canvasW, canvasH)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, colorSpace)

  drawPhotoRect(
    ctx,
    params.photoSource ?? source,
    0,
    0,
    canvasW,
    canvasH,
    0,
    config,
    true,
    canvasFactory,
    actualColorSpace,
    false,
  )

  const isTop = opts.corner === 'top-left' || opts.corner === 'top-right'
  const isRight = opts.corner === 'bottom-right' || opts.corner === 'top-right'

  if (opts.showScrim && typeof ctx.createLinearGradient === 'function') {
    const scrimH = Math.max(40, Math.round(canvasH * 0.28))
    const grad = isTop
      ? ctx.createLinearGradient(0, 0, 0, scrimH)
      : ctx.createLinearGradient(0, canvasH - scrimH, 0, canvasH)

    if (isTop) {
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.50)')
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.save()
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, canvasW, scrimH)
      ctx.restore()
    } else {
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)')
      grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.18)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0.50)')
      ctx.save()
      ctx.fillStyle = grad
      ctx.fillRect(0, canvasH - scrimH, canvasW, scrimH)
      ctx.restore()
    }
  }

  const shortEdge = Math.min(canvasW, canvasH)
  const marginPx = Math.max(12, Math.round(shortEdge * (Math.max(0, Math.min(25, opts.marginPercent)) / 100)))
  const primaryPx = Math.max(12, Math.round(shortEdge * 0.028))
  const secondaryPx = Math.max(10, Math.round(shortEdge * 0.019))
  const lineGap = Math.max(4, Math.round(primaryPx * 0.34))

  const primaryFont: FontStyle = {
    fontFamily: config.defaultFont || 'sans-serif',
    cjkFontFamily: config.defaultCjkFont,
    sizePercent: 0,
    bold: true,
    italic: false,
    color: '#ffffff',
    caseTransform: 'default',
  }
  const secondaryFont: FontStyle = {
    fontFamily: config.defaultFont || 'sans-serif',
    cjkFontFamily: config.defaultCjkFont,
    sizePercent: 0,
    bold: false,
    italic: false,
    color: 'rgba(255, 255, 255, 0.84)',
    caseTransform: 'default',
  }

  const hasPrimary =
    resolveTemplateSlots(opts.primaryTemplate, primaryFont, exif, config, true, brandInfo).length > 0
  const hasSecondary =
    resolveTemplateSlots(opts.secondaryTemplate, secondaryFont, exif, config, true, brandInfo).length > 0

  const logo = opts.showBrandLogo
    ? await resolveBrandLogoDrawable(config, true, brandInfo, assetLoader)
    : null

  let logoW = 0
  let logoH = 0
  if (logo) {
    const aspect = logo.natWidth / logo.natHeight
    const maxLogoH = primaryPx * (aspect < 1.35 ? 1.55 : 1.15)
    const maxLogoW = primaryPx * 5.2
    const fit = Math.min(maxLogoW / logo.natWidth, maxLogoH / logo.natHeight)
    logoW = Math.max(1, logo.natWidth * fit)
    logoH = Math.max(1, logo.natHeight * fit)
  }

  const logoGap = logo ? Math.max(8, Math.round(primaryPx * 0.45)) : 0
  const textStackH =
    hasPrimary && hasSecondary
      ? primaryPx + lineGap + secondaryPx
      : hasPrimary
        ? primaryPx
        : hasSecondary
          ? secondaryPx
          : 0
  const blockH = Math.max(logoH, textStackH)

  const blockTopY = isTop ? marginPx : canvasH - marginPx - blockH
  const blockCenterY = blockTopY + blockH / 2
  const anchorEdgeX = isRight ? canvasW - marginPx : marginPx

  if (logo) {
    const logoX = isRight ? anchorEdgeX - logoW : anchorEdgeX
    const logoY = blockCenterY - logoH / 2
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.40)'
    ctx.shadowBlur = Math.max(4, Math.round(primaryPx * 0.25))
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 1
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo.drawable, logoX, logoY, logoW, logoH)
    ctx.restore()
  }

  const textAnchorX = isRight ? anchorEdgeX - (logo ? logoW + logoGap : 0) : anchorEdgeX + (logo ? logoW + logoGap : 0)
  const textAlign: 'left' | 'right' = isRight ? 'right' : 'left'
  const textMaxW = Math.max(60, canvasW - marginPx * 2 - (logo ? logoW + logoGap : 0))

  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)'
  ctx.shadowBlur = Math.max(4, Math.round(primaryPx * 0.28))
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 1

  if (hasPrimary && hasSecondary) {
    const topY = blockCenterY - textStackH / 2
    await renderSlotTextLine(
      ctx,
      opts.primaryTemplate,
      primaryFont,
      textAnchorX,
      topY + primaryPx / 2,
      textMaxW,
      textAlign,
      exif,
      config,
      true,
      brandInfo,
      assetLoader,
      primaryPx,
    )
    await renderSlotTextLine(
      ctx,
      opts.secondaryTemplate,
      secondaryFont,
      textAnchorX,
      topY + primaryPx + lineGap + secondaryPx / 2,
      textMaxW,
      textAlign,
      exif,
      config,
      true,
      brandInfo,
      assetLoader,
      secondaryPx,
    )
  } else if (hasPrimary) {
    await renderSlotTextLine(
      ctx,
      opts.primaryTemplate,
      primaryFont,
      textAnchorX,
      blockCenterY,
      textMaxW,
      textAlign,
      exif,
      config,
      true,
      brandInfo,
      assetLoader,
      primaryPx,
    )
  } else if (hasSecondary) {
    await renderSlotTextLine(
      ctx,
      opts.secondaryTemplate,
      secondaryFont,
      textAnchorX,
      blockCenterY,
      textMaxW,
      textAlign,
      exif,
      config,
      true,
      brandInfo,
      assetLoader,
      secondaryPx,
    )
  }
  ctx.restore()

  return {
    canvas: outCanvas,
    width: canvasW,
    height: canvasH,
    clamped: guarded.clamped,
    colorSpace: actualColorSpace,
    mainRect: { x: 0, y: 0, width: canvasW, height: canvasH, radiusPx: 0 },
  }
}

/**
 * Dispatcher for the 5 v2.0 editorial layout modes.
 */
export async function renderEditorialLayout(
  params: EditorialRenderParams,
): Promise<EditorialRenderOutput> {
  switch (params.config.layoutMode) {
    case 'palette-bar':
      return await renderPaletteBarLayout(params)
    case 'color-walk':
      return await renderColorWalkLayout(params)
    case 'film-frame':
      return await renderFilmFrameLayout(params)
    case 'liquid-glass':
      return await renderLiquidGlassLayout(params)
    case 'corner-minimal':
      return await renderCornerMinimalLayout(params)
    default:
      throw new Error(`renderEditorialLayout: unsupported layoutMode "${params.config.layoutMode}"`)
  }
}

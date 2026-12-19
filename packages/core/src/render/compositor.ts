import {
  applyDeterministicFilmGrain,
  boxBlurRGBA,
  computeAverageBrightness,
  createMutedWalkColor,
  getAdaptiveBlurOverlay,
  isLightColor,
} from '../blur'
import { applyLutToRgbaData, getBuiltinLut, resolveActiveLutFromConfig } from '../color'
import { resolveBrandInfo } from '../exif'
import {
  computeCenteredLayout,
  computeFreeformLayout,
  computeShadowMetrics,
  computeSplitBarLayout,
} from '../layout'
import type {
  AssetLoader,
  Canvas2DContextLike,
  CanvasFactory,
  CanvasLike,
  CenteredLayoutRect,
  ExifData,
  ExportFormat,
  FrameConfig,
  ImageDrawable,
  MainPhotoRect,
  MeasuredLine,
  PaletteSwatch,
  RenderOptions,
  RenderResult,
  ResolvedColorSpace,
} from '../types'
import { createDefaultCanvasFactory } from './canvas-factory'
import { acquire2DContext, resolveCanvasColorSpace } from './color-space'
import { extractSwatchesFromDrawable, renderEditorialLayout } from './editorial-renderers'
import { DEFAULT_FREEFORM_OPTIONS, renderFreeformLayers } from './freeform-renderer'
import { drawHighQualityImage } from './resample'
import { drawSealOverlay } from './seal-renderer'
import { renderSplitBar } from './split-bar-renderer'
import {
  getDrawableSize,
  measureAndRenderLine,
  resolveTemplateSlots,
} from './text-renderer'

export { createDefaultCanvasFactory } from './canvas-factory'

const EDITORIAL_LAYOUT_MODES = new Set([
  'palette-bar',
  'color-walk',
  'film-frame',
  'liquid-glass',
  'corner-minimal',
])

function resolveAssetUrl(baseUrl: string, url: string): string {
  if (!url) {
    return ''
  }
  if (/^(https?:|data:|blob:)/i.test(url)) {
    return url
  }
  const normalizedBase = baseUrl ? (baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`) : '/'
  const normalizedPath = url.startsWith('/') ? url.slice(1) : url
  return `${normalizedBase}${normalizedPath}`
}

function loadImageElement(url: string): Promise<ImageDrawable | null> {
  return new Promise((resolve) => {
    const img = new Image()
    if (/^https?:/i.test(url)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/**
 * Creates a caching AssetLoader safe for both main thread (Image) and Web Workers (fetch + createImageBitmap),
 * normalizing baseUrl trailing slashes so both '/' and '/silverfix/' resolve cleanly.
 */
export function createDefaultAssetLoader(baseUrl = '/'): AssetLoader {
  const cache = new Map<string, Promise<ImageDrawable | null>>()

  return (url: string): Promise<ImageDrawable | null> => {
    const fullUrl = resolveAssetUrl(baseUrl, url)
    if (!fullUrl) {
      return Promise.resolve(null)
    }

    const existing = cache.get(fullUrl)
    if (existing) {
      return existing
    }

    const promise = (async (): Promise<ImageDrawable | null> => {
      try {
        if (typeof Image !== 'undefined') {
          return await loadImageElement(fullUrl)
        }

        if (typeof fetch === 'function' && typeof createImageBitmap === 'function') {
          const response = await fetch(fullUrl)
          if (!response.ok) {
            return null
          }
          const blob = await response.blob()
          return await createImageBitmap(blob)
        }

        return null
      } catch {
        return null
      }
    })()

    cache.set(fullUrl, promise)
    return promise
  }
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

async function canvasToBlob(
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
            reject(new Error(`SilverFix: canvas.toBlob returned null for format ${format}`))
          }
        },
        format,
        qualityArg,
      )
    })
  }

  throw new Error('SilverFix: Canvas does not support convertToBlob or toBlob')
}

interface RenderedTemplateLine {
  canvas: CanvasLike
  width: number
  height: number
}

async function renderCenteredLines(
  exif: ExifData,
  config: FrameConfig,
  bgHeight: number,
  isDarkBg: boolean,
  brandInfo: ReturnType<typeof resolveBrandInfo>,
  canvasFactory: CanvasFactory,
  assetLoader: AssetLoader,
  colorSpace: ResolvedColorSpace,
): Promise<RenderedTemplateLine[]> {
  const activeTemplates = config.templates.filter((t) => t.enabled)
  const results: RenderedTemplateLine[] = []

  for (const line of activeTemplates) {
    const slots = resolveTemplateSlots(
      line.template,
      line.font,
      exif,
      config,
      isDarkBg,
      brandInfo,
    )
    if (slots.length === 0) {
      continue
    }
    const rendered = await measureAndRenderLine(
      slots,
      line,
      bgHeight,
      config,
      isDarkBg,
      canvasFactory,
      assetLoader,
      colorSpace,
    )
    if (rendered) {
      results.push(rendered)
    }
  }

  return results
}

function applyLutToPhotoBuffer(
  source: ImageDrawable,
  size: { width: number; height: number },
  lutConfig: FrameConfig['lut'],
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
): ImageDrawable {
  const lut = resolveActiveLutFromConfig(lutConfig, getBuiltinLut)
  if (!lut || !lutConfig) {
    return source
  }

  const w = Math.max(1, Math.round(size.width))
  const h = Math.max(1, Math.round(size.height))
  const lutCanvas = canvasFactory(w, h)
  const { ctx } = acquire2DContext(lutCanvas, colorSpace)
  if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
    return source
  }

  try {
    ctx.drawImage(source, 0, 0, w, h)
    const imgData = ctx.getImageData(0, 0, w, h)
    applyLutToRgbaData(imgData.data, lut, lutConfig.intensity)
    ctx.putImageData(imgData, 0, 0)
    return lutCanvas
  } catch {
    return source
  }
}

function drawMainPhoto(
  ctx: Canvas2DContextLike,
  source: ImageDrawable,
  mainX: number,
  mainY: number,
  mainWidth: number,
  mainHeight: number,
  config: FrameConfig,
  isDarkBg: boolean,
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
): MainPhotoRect {
  const shortEdge = Math.min(mainWidth, mainHeight)
  const radiusPx =
    config.radiusEnabled && config.radius > 0
      ? Math.min(mainWidth / 2, mainHeight / 2, Math.round(shortEdge * (config.radius / 1000)))
      : 0

  const shadow = computeShadowMetrics(mainWidth, mainHeight, config)
  const hq = Boolean(config.highQualityResize)

  if (radiusPx > 0) {
    // Draw elevation shadow BEFORE rounded-rect clip so outer shadow is never clipped
    if (shadow.blur > 0) {
      const inset = mainWidth > 4 && mainHeight > 4 ? 1 : 0
      ctx.save()
      ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.30)'
      ctx.shadowBlur = shadow.blur
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = shadow.offsetY
      ctx.fillStyle = '#000000'
      traceRoundedRectPath(
        ctx,
        mainX + inset,
        mainY + inset,
        mainWidth - inset * 2,
        mainHeight - inset * 2,
        Math.max(0, radiusPx - inset),
      )
      ctx.fill()
      ctx.restore()
    }

    ctx.save()
    traceRoundedRectPath(ctx, mainX, mainY, mainWidth, mainHeight, radiusPx)
    ctx.clip()
    drawHighQualityImage(ctx, source, mainX, mainY, mainWidth, mainHeight, canvasFactory, colorSpace, hq)
    ctx.restore()
    return { x: mainX, y: mainY, width: mainWidth, height: mainHeight, radiusPx }
  }

  ctx.save()
  if (shadow.blur > 0) {
    ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.30)'
    ctx.shadowBlur = shadow.blur
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = shadow.offsetY
  }
  drawHighQualityImage(ctx, source, mainX, mainY, mainWidth, mainHeight, canvasFactory, colorSpace, hq)
  ctx.restore()
  return { x: mainX, y: mainY, width: mainWidth, height: mainHeight, radiusPx: 0 }
}

/**
 * Single-pass Canvas2D / OffscreenCanvas watermark compositor with zero intermediate JPEG loss.
 */
export async function renderWatermark(
  source: ImageDrawable,
  exif: ExifData,
  config: FrameConfig,
  options: RenderOptions,
): Promise<RenderResult> {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const canvasFactory = options.canvasFactory ?? createDefaultCanvasFactory()
  const assetLoader = options.assetLoader ?? createDefaultAssetLoader(options.assetBaseUrl ?? '/')
  const targetColorSpace = resolveCanvasColorSpace(options.colorSpace, options.canvasFactory)

  const origSize = getDrawableSize(source)
  if (origSize.width <= 0 || origSize.height <= 0) {
    throw new Error('renderWatermark: source drawable has zero width or height')
  }

  // Optional fast preview downscaling preserving exact proportions
  let workSource: ImageDrawable = source
  let workSize = { width: origSize.width, height: origSize.height }
  const maxOrigEdge = Math.max(origSize.width, origSize.height)

  if (options.maxPreviewEdge && options.maxPreviewEdge > 0 && maxOrigEdge > options.maxPreviewEdge) {
    const previewScale = options.maxPreviewEdge / maxOrigEdge
    const workW = Math.max(1, Math.round(origSize.width * previewScale))
    const workH = Math.max(1, Math.round(origSize.height * previewScale))
    const workCanvas = canvasFactory(workW, workH)
    const { ctx: workCtx } = acquire2DContext(workCanvas, targetColorSpace)
    workCtx.imageSmoothingEnabled = true
    workCtx.imageSmoothingQuality = 'high'
    workCtx.drawImage(source, 0, 0, workW, workH)
    workSource = workCanvas
    workSize = { width: workW, height: workH }
  }

  const brandInfo = resolveBrandInfo(exif.Make, exif.Model)
  const guard = {
    maxEdge: options.maxCanvasEdge,
    maxPixels: options.maxCanvasPixels,
  }

  // Apply optional 3D LUT strictly to the main photo buffer so frames/text/logos/seals stay color-pure
  const photoSource = applyLutToPhotoBuffer(
    workSource,
    workSize,
    config.lut,
    canvasFactory,
    targetColorSpace,
  )

  // Delegate v2.0 editorial layout modes cleanly
  if (EDITORIAL_LAYOUT_MODES.has(config.layoutMode)) {
    const editorial = await renderEditorialLayout({
      source: workSource,
      photoSource,
      workSize,
      exif,
      config,
      brandInfo,
      canvasFactory,
      assetLoader,
      colorSpace: targetColorSpace,
      guard,
      paletteOverride: options.paletteOverride,
      isPreview: Boolean(options.maxPreviewEdge),
    })

    if (config.seal?.enabled) {
      const { ctx: edCtx } = acquire2DContext(editorial.canvas, editorial.colorSpace)
      await drawSealOverlay({
        ctx: edCtx,
        seal: config.seal,
        targetRect: editorial.mainRect,
        canvasWidth: editorial.width,
        canvasHeight: editorial.height,
        assetLoader,
      })
    }

    const blob = await canvasToBlob(editorial.canvas, options.format, options.quality)
    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    return {
      blob,
      width: editorial.width,
      height: editorial.height,
      originalWidth: origSize.width,
      originalHeight: origSize.height,
      renderMs: Math.max(0, Math.round(endMs - startMs)),
      clamped: editorial.clamped,
      colorSpace: editorial.colorSpace,
      extractedPalette: editorial.extractedPalette,
      mainRect: editorial.mainRect,
    }
  }

  // Extract palette swatches once when palette-gradient backdrop is active
  let gradientSwatches: PaletteSwatch[] | null = null
  if (config.backgroundMode === 'palette-gradient') {
    gradientSwatches = extractSwatchesFromDrawable(
      workSource,
      4,
      'area',
      canvasFactory,
      targetColorSpace,
      options.paletteOverride,
    )
  }

  let isDarkBg: boolean
  if (config.backgroundMode === 'solid') {
    isDarkBg = !isLightColor(config.solidColor)
  } else if (config.backgroundMode === 'palette-gradient' && gradientSwatches && gradientSwatches.length > 0) {
    const avgLum =
      gradientSwatches.reduce((sum, sw) => sum + sw.luminance, 0) / gradientSwatches.length
    isDarkBg = avgLum <= 0.55
  } else {
    isDarkBg = true
  }

  const extractedPalette = gradientSwatches ? gradientSwatches.map((sw) => sw.hex) : undefined

  // Freeform Canvas layout (v3.0 M9)
  if (config.layoutMode === 'freeform') {
    const freeformOpts = config.freeform ?? DEFAULT_FREEFORM_OPTIONS
    const freeformLayout = computeFreeformLayout(workSize, config, guard)
    const outCanvas = canvasFactory(freeformLayout.canvasWidth, freeformLayout.canvasHeight)
    const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, targetColorSpace)

    await renderBackgroundPass(
      ctx,
      workSource,
      workSize,
      freeformLayout.canvasWidth,
      freeformLayout.canvasHeight,
      config,
      Boolean(options.maxPreviewEdge),
      canvasFactory,
      targetColorSpace,
      gradientSwatches,
    )

    const mainRect = drawMainPhoto(
      ctx,
      photoSource,
      freeformLayout.mainX,
      freeformLayout.mainY,
      freeformLayout.mainWidth,
      freeformLayout.mainHeight,
      config,
      isDarkBg,
      canvasFactory,
      actualColorSpace,
    )

    const needsPalette = freeformOpts.layers.some((l) => l.kind === 'palette-strip')
    const layerSwatches = needsPalette
      ? (gradientSwatches ??
        extractSwatchesFromDrawable(
          workSource,
          5,
          'area',
          canvasFactory,
          actualColorSpace,
          options.paletteOverride,
        ))
      : (gradientSwatches ?? [])

    await renderFreeformLayers({
      ctx,
      canvasWidth: freeformLayout.canvasWidth,
      canvasHeight: freeformLayout.canvasHeight,
      layers: freeformOpts.layers,
      exif,
      config,
      isDarkBg,
      brandInfo,
      swatches: layerSwatches,
      assetLoader,
    })

    // Avoid duplicate seal if freeform already includes a dedicated seal layer
    const hasSealLayer = freeformOpts.layers.some((l) => l.kind === 'seal')
    if (config.seal?.enabled && !hasSealLayer) {
      await drawSealOverlay({
        ctx,
        seal: config.seal,
        targetRect: mainRect,
        canvasWidth: freeformLayout.canvasWidth,
        canvasHeight: freeformLayout.canvasHeight,
        assetLoader,
      })
    }

    const blob = await canvasToBlob(outCanvas, options.format, options.quality)
    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    return {
      blob,
      width: freeformLayout.canvasWidth,
      height: freeformLayout.canvasHeight,
      originalWidth: origSize.width,
      originalHeight: origSize.height,
      renderMs: Math.max(0, Math.round(endMs - startMs)),
      clamped: freeformLayout.clamped,
      colorSpace: actualColorSpace,
      extractedPalette: layerSwatches.length > 0 ? layerSwatches.map((sw) => sw.hex) : extractedPalette,
      mainRect,
    }
  }

  let centeredLayout: CenteredLayoutRect | null = null
  let renderedLines: RenderedTemplateLine[] = []
  let canvasWidth = workSize.width
  let canvasHeight = workSize.height
  let mainX = 0
  let mainY = 0
  let mainWidth = workSize.width
  let mainHeight = workSize.height
  let clamped = false

  if (config.layoutMode === 'centered') {
    const emptyBaseline = computeCenteredLayout(workSize, config, [], guard)
    let approxBgHeight = emptyBaseline.clamped
      ? Math.round(emptyBaseline.canvasHeight / emptyBaseline.scale)
      : emptyBaseline.canvasHeight

    renderedLines = await renderCenteredLines(
      exif,
      config,
      approxBgHeight,
      isDarkBg,
      brandInfo,
      canvasFactory,
      assetLoader,
      targetColorSpace,
    )

    let measured: MeasuredLine[] = renderedLines.map((l) => ({ width: l.width, height: l.height }))
    centeredLayout = computeCenteredLayout(workSize, config, measured, guard)

    if (renderedLines.length > 0) {
      const actualUnclampedBgH = centeredLayout.clamped
        ? Math.round(centeredLayout.canvasHeight / centeredLayout.scale)
        : centeredLayout.canvasHeight

      if (Math.abs(actualUnclampedBgH - approxBgHeight) / Math.max(1, approxBgHeight) > 0.08) {
        approxBgHeight = actualUnclampedBgH
        renderedLines = await renderCenteredLines(
          exif,
          config,
          approxBgHeight,
          isDarkBg,
          brandInfo,
          canvasFactory,
          assetLoader,
          targetColorSpace,
        )
        measured = renderedLines.map((l) => ({ width: l.width, height: l.height }))
        centeredLayout = computeCenteredLayout(workSize, config, measured, guard)
      }
    }

    canvasWidth = centeredLayout.canvasWidth
    canvasHeight = centeredLayout.canvasHeight
    mainX = centeredLayout.mainX
    mainY = centeredLayout.mainY
    mainWidth = centeredLayout.mainWidth
    mainHeight = centeredLayout.mainHeight
    clamped = centeredLayout.clamped
  } else {
    const splitLayout = computeSplitBarLayout(workSize, config, guard)
    canvasWidth = splitLayout.canvasWidth
    canvasHeight = splitLayout.canvasHeight
    mainX = splitLayout.mainX
    mainY = splitLayout.mainY
    mainWidth = splitLayout.mainWidth
    mainHeight = splitLayout.mainHeight
    clamped = splitLayout.clamped

    const outCanvas = canvasFactory(canvasWidth, canvasHeight)
    const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, targetColorSpace)

    await renderBackgroundPass(
      ctx,
      workSource,
      workSize,
      canvasWidth,
      canvasHeight,
      config,
      Boolean(options.maxPreviewEdge),
      canvasFactory,
      targetColorSpace,
      gradientSwatches,
    )

    const mainRect = drawMainPhoto(
      ctx,
      photoSource,
      mainX,
      mainY,
      mainWidth,
      mainHeight,
      config,
      isDarkBg,
      canvasFactory,
      actualColorSpace,
    )

    await renderSplitBar({
      ctx,
      layout: splitLayout,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset: assetLoader,
    })

    if (config.seal?.enabled) {
      await drawSealOverlay({
        ctx,
        seal: config.seal,
        targetRect: mainRect,
        canvasWidth,
        canvasHeight,
        assetLoader,
      })
    }

    const blob = await canvasToBlob(outCanvas, options.format, options.quality)
    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    return {
      blob,
      width: canvasWidth,
      height: canvasHeight,
      originalWidth: origSize.width,
      originalHeight: origSize.height,
      renderMs: Math.max(0, Math.round(endMs - startMs)),
      clamped,
      colorSpace: actualColorSpace,
      extractedPalette,
      mainRect,
    }
  }

  // Centered layout compositing
  const outCanvas = canvasFactory(canvasWidth, canvasHeight)
  const { ctx, colorSpace: actualColorSpace } = acquire2DContext(outCanvas, targetColorSpace)

  await renderBackgroundPass(
    ctx,
    workSource,
    workSize,
    canvasWidth,
    canvasHeight,
    config,
    Boolean(options.maxPreviewEdge),
    canvasFactory,
    targetColorSpace,
    gradientSwatches,
  )

  const mainRect = drawMainPhoto(
    ctx,
    photoSource,
    mainX,
    mainY,
    mainWidth,
    mainHeight,
    config,
    isDarkBg,
    canvasFactory,
    actualColorSpace,
  )

  const maxLineWidth = Math.round(canvasWidth * 0.94)
  for (let i = 0; i < renderedLines.length; i++) {
    const lineCanvas = renderedLines[i].canvas
    const rect = centeredLayout.textLines[i]
    if (!rect) {
      continue
    }

    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    if (rect.width > maxLineWidth && maxLineWidth > 0) {
      const fitScale = maxLineWidth / rect.width
      const drawW = Math.max(1, Math.round(rect.width * fitScale))
      const drawH = Math.max(1, Math.round(rect.height * fitScale))
      const drawX = Math.round((canvasWidth - drawW) / 2)
      const drawY = Math.round(rect.y + (rect.height - drawH) / 2)
      ctx.drawImage(lineCanvas, drawX, drawY, drawW, drawH)
    } else {
      ctx.drawImage(lineCanvas, rect.x, rect.y, rect.width, rect.height)
    }

    ctx.restore()
  }

  if (config.seal?.enabled) {
    await drawSealOverlay({
      ctx,
      seal: config.seal,
      targetRect: mainRect,
      canvasWidth,
      canvasHeight,
      assetLoader,
    })
  }

  const blob = await canvasToBlob(outCanvas, options.format, options.quality)
  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now()

  return {
    blob,
    width: canvasWidth,
    height: canvasHeight,
    originalWidth: origSize.width,
    originalHeight: origSize.height,
    renderMs: Math.max(0, Math.round(endMs - startMs)),
    clamped,
    colorSpace: actualColorSpace,
    extractedPalette,
    mainRect,
  }
}

function drawGradientStops(
  ctx: Canvas2DContextLike,
  w: number,
  h: number,
  swatches: PaletteSwatch[],
): void {
  const stops =
    swatches.length >= 2
      ? swatches.map((sw) => sw.hex)
      : swatches.length === 1
        ? [swatches[0].hex, createMutedWalkColor(swatches[0].hex)]
        : ['#27272a', '#18181b']

  ctx.save()
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, 0, w, h)
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(i / (stops.length - 1), stops[i])
    }
    ctx.fillStyle = grad
  } else {
    ctx.fillStyle = stops[0]
  }
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

async function renderBackgroundPass(
  ctx: Canvas2DContextLike,
  workSource: ImageDrawable,
  workSize: { width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
  config: FrameConfig,
  isPreview: boolean,
  canvasFactory: CanvasFactory,
  colorSpace: ResolvedColorSpace,
  gradientSwatches: PaletteSwatch[] | null,
): Promise<void> {
  const grainAmount = config.grainAmount ?? 0

  if (config.backgroundMode === 'solid') {
    ctx.save()
    ctx.fillStyle = config.solidColor || '#ffffff'
    ctx.fillRect(0, 0, canvasWidth, canvasHeight)
    ctx.restore()
    return
  }

  if (config.backgroundMode === 'palette-gradient') {
    const swatches = gradientSwatches ?? []
    if (grainAmount > 0) {
      const targetLongEdge = isPreview ? 384 : 768
      const aspect = canvasWidth / Math.max(1, canvasHeight)
      const gw = aspect >= 1 ? Math.min(targetLongEdge, canvasWidth) : Math.max(1, Math.round(Math.min(targetLongEdge, canvasHeight) * aspect))
      const gh = aspect >= 1 ? Math.max(1, Math.round(gw / aspect)) : Math.min(targetLongEdge, canvasHeight)

      const gradCanvas = canvasFactory(gw, gh)
      const { ctx: gradCtx } = acquire2DContext(gradCanvas, colorSpace)
      drawGradientStops(gradCtx, gw, gh, swatches)

      if (typeof gradCtx.getImageData === 'function' && typeof gradCtx.putImageData === 'function') {
        const imgData = gradCtx.getImageData(0, 0, gw, gh)
        applyDeterministicFilmGrain(imgData.data, gw, gh, grainAmount)
        gradCtx.putImageData(imgData, 0, 0)
      }

      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(gradCanvas, 0, 0, canvasWidth, canvasHeight)
      ctx.restore()
    } else {
      drawGradientStops(ctx, canvasWidth, canvasHeight, swatches)
    }
    return
  }

  // Blur background pass on normalized buffer (384px preview / 768px export)
  const blurTargetLongEdge = isPreview ? 384 : 768
  const canvasAspect = canvasWidth / Math.max(1, canvasHeight)

  let blurW: number
  let blurH: number
  if (canvasAspect >= 1) {
    blurW = Math.min(blurTargetLongEdge, canvasWidth)
    blurH = Math.max(1, Math.round(blurW / canvasAspect))
  } else {
    blurH = Math.min(blurTargetLongEdge, canvasHeight)
    blurW = Math.max(1, Math.round(blurH * canvasAspect))
  }

  const blurCanvas = canvasFactory(blurW, blurH)
  const { ctx: blurCtx } = acquire2DContext(blurCanvas, colorSpace)

  const coverScale = Math.max(blurW / workSize.width, blurH / workSize.height)
  const coverW = workSize.width * coverScale
  const coverH = workSize.height * coverScale
  const coverX = (blurW - coverW) / 2
  const coverY = (blurH - coverH) / 2

  blurCtx.imageSmoothingEnabled = true
  blurCtx.imageSmoothingQuality = 'high'
  blurCtx.drawImage(workSource, coverX, coverY, coverW, coverH)

  const imgData = blurCtx.getImageData(0, 0, blurW, blurH)
  const avgBrightness = computeAverageBrightness(imgData.data, blurW, blurH)
  const blurRadius = Math.max(0, Math.round(config.bgBlur * (blurTargetLongEdge / 768)))

  let modified = false
  if (blurRadius > 0) {
    const blurred = boxBlurRGBA(imgData.data, blurW, blurH, blurRadius, 3)
    imgData.data.set(blurred)
    modified = true
  }

  if (grainAmount > 0) {
    applyDeterministicFilmGrain(imgData.data, blurW, blurH, grainAmount)
    modified = true
  }

  if (modified) {
    blurCtx.putImageData(imgData, 0, 0)
  }

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(blurCanvas, 0, 0, canvasWidth, canvasHeight)
  ctx.fillStyle = getAdaptiveBlurOverlay(avgBrightness)
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)
  ctx.restore()
}


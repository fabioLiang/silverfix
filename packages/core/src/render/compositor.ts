import {
  boxBlurRGBA,
  computeAverageBrightness,
  getAdaptiveBlurOverlay,
  isLightColor,
} from '../blur'
import { resolveBrandInfo } from '../exif'
import {
  computeCenteredLayout,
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
  MeasuredLine,
  RenderOptions,
  RenderResult,
} from '../types'
import { renderSplitBar } from './split-bar-renderer'
import {
  getDrawableSize,
  measureAndRenderLine,
  resolveTemplateSlots,
} from './text-renderer'

/**
 * Creates a cross-environment Canvas factory supporting HTMLCanvasElement (main thread)
 * and OffscreenCanvas (Web Worker / modern browsers).
 */
export function createDefaultCanvasFactory(): CanvasFactory {
  return (width: number, height: number): CanvasLike => {
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      return canvas
    }

    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(w, h)
    }

    throw new Error(
      'SilverFix: Neither document.createElement("canvas") nor OffscreenCanvas is available in this runtime.',
    )
  }
}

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
    )
    if (rendered) {
      results.push(rendered)
    }
  }

  return results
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
): void {
  const shortEdge = Math.min(mainWidth, mainHeight)
  const radiusPx =
    config.radiusEnabled && config.radius > 0
      ? Math.min(mainWidth / 2, mainHeight / 2, Math.round(shortEdge * (config.radius / 1000)))
      : 0

  const shadow = computeShadowMetrics(mainWidth, mainHeight, config)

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
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, mainX, mainY, mainWidth, mainHeight)
    ctx.restore()
    return
  }

  ctx.save()
  if (shadow.blur > 0) {
    ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.30)'
    ctx.shadowBlur = shadow.blur
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = shadow.offsetY
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, mainX, mainY, mainWidth, mainHeight)
  ctx.restore()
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
    const workCtx = workCanvas.getContext('2d')
    if (!workCtx) {
      throw new Error('renderWatermark: failed to acquire working preview 2D context')
    }
    workCtx.imageSmoothingEnabled = true
    workCtx.imageSmoothingQuality = 'high'
    workCtx.drawImage(source, 0, 0, workW, workH)
    workSource = workCanvas
    workSize = { width: workW, height: workH }
  }

  const brandInfo = resolveBrandInfo(exif.Make, exif.Model)
  const isDarkBg =
    config.backgroundMode === 'solid' ? !isLightColor(config.solidColor) : true

  const guard = {
    maxEdge: options.maxCanvasEdge,
    maxPixels: options.maxCanvasPixels,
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
    const ctx = outCanvas.getContext('2d')
    if (!ctx) {
      throw new Error('renderWatermark: failed to acquire destination 2D context')
    }

    await renderBackgroundPass(
      ctx,
      workSource,
      workSize,
      canvasWidth,
      canvasHeight,
      config,
      Boolean(options.maxPreviewEdge),
      canvasFactory,
    )

    drawMainPhoto(ctx, workSource, mainX, mainY, mainWidth, mainHeight, config, isDarkBg)

    await renderSplitBar({
      ctx,
      layout: splitLayout,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset: assetLoader,
    })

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
    }
  }

  // Centered layout compositing
  const outCanvas = canvasFactory(canvasWidth, canvasHeight)
  const ctx = outCanvas.getContext('2d')
  if (!ctx) {
    throw new Error('renderWatermark: failed to acquire destination 2D context')
  }

  await renderBackgroundPass(
    ctx,
    workSource,
    workSize,
    canvasWidth,
    canvasHeight,
    config,
    Boolean(options.maxPreviewEdge),
    canvasFactory,
  )

  drawMainPhoto(ctx, workSource, mainX, mainY, mainWidth, mainHeight, config, isDarkBg)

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
  }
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
): Promise<void> {
  if (config.backgroundMode === 'solid') {
    ctx.save()
    ctx.fillStyle = config.solidColor || '#ffffff'
    ctx.fillRect(0, 0, canvasWidth, canvasHeight)
    ctx.restore()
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
  const blurCtx = blurCanvas.getContext('2d')
  if (!blurCtx) {
    throw new Error('renderWatermark: failed to acquire blur buffer 2D context')
  }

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

  if (blurRadius > 0) {
    const blurred = boxBlurRGBA(imgData.data, blurW, blurH, blurRadius, 3)
    imgData.data.set(blurred)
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

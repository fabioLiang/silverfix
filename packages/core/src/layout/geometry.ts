import type {
  CenteredLayoutRect,
  FrameConfig,
  ImageSize,
  MeasuredLine,
  SplitBarLayoutRect,
} from '../types'

export interface FreeformLayoutRect {
  canvasWidth: number
  canvasHeight: number
  mainX: number
  mainY: number
  mainWidth: number
  mainHeight: number
  paddingPx: number
  scale: number
  clamped: boolean
}

export const DEFAULT_MAX_CANVAS_EDGE = 16384
export const DEFAULT_MAX_CANVAS_PIXELS = 100_000_000
export const TEXT_BOTTOM_OFFSET_RATIO = 0.027

export interface CanvasSafetyGuardResult {
  width: number
  height: number
  scale: number
  clamped: boolean
}

export interface ShadowMetrics {
  blur: number
  offsetY: number
  extent: number
}

/**
 * Clamps canvas dimensions proportionally to prevent browser / mobile GPU OOM errors.
 */
export function applyCanvasSafetyGuard(
  width: number,
  height: number,
  maxEdge = DEFAULT_MAX_CANVAS_EDGE,
  maxPixels = DEFAULT_MAX_CANVAS_PIXELS,
): CanvasSafetyGuardResult {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const safeMaxEdge = Math.max(1, Math.trunc(maxEdge))
  const safeMaxPixels = Math.max(1, Math.trunc(maxPixels))

  const longest = Math.max(w, h)
  const edgeScale = longest > safeMaxEdge ? safeMaxEdge / longest : 1
  const totalPixels = w * h
  const pixelScale = totalPixels > safeMaxPixels ? Math.sqrt(safeMaxPixels / totalPixels) : 1

  const scale = Math.min(1, edgeScale, pixelScale)
  if (scale >= 1) {
    return {
      width: w,
      height: h,
      scale: 1,
      clamped: false,
    }
  }

  return {
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
    scale,
    clamped: true,
  }
}

/**
 * Computes proportional shadow blur, Y offset, and total edge clearance in pixels.
 */
export function computeShadowMetrics(
  mainWidth: number,
  mainHeight: number,
  config: FrameConfig,
): ShadowMetrics {
  if (!config.shadowEnabled || config.shadow <= 0) {
    return { blur: 0, offsetY: 0, extent: 0 }
  }
  const shortEdge = Math.min(Math.max(1, mainWidth), Math.max(1, mainHeight))
  const blur = Math.max(1, Math.round(shortEdge * (config.shadow / 1000)))
  const offsetY = Math.round(blur * 0.35)
  const extent = blur + offsetY
  return { blur, offsetY, extent }
}

/**
 * Computes the base background canvas dimensions from image dimensions and aspect/orientation rules.
 * Preserves original orientation direction (>= vs <) when aspectRatioEnabled is active,
 * or swaps portrait dimensions to landscape when landscapeOutput is active.
 */
export function computeBaseCanvasSize(
  imgSize: ImageSize,
  config: FrameConfig,
  targetContentHeight?: number,
): { width: number; height: number } {
  const imgW = Math.max(1, Math.round(imgSize.width))
  const imgH = Math.max(1, Math.round(imgSize.height))

  let targetRatio: number

  if (config.aspectRatioEnabled && config.aspectRatio.w > 0 && config.aspectRatio.h > 0) {
    const arMax = Math.max(config.aspectRatio.w, config.aspectRatio.h)
    const arMin = Math.min(config.aspectRatio.w, config.aspectRatio.h)
    targetRatio = imgW >= imgH ? arMax / arMin : arMin / arMax

    if (targetContentHeight !== undefined) {
      const height = Math.max(1, Math.round(targetContentHeight))
      const width = Math.max(1, Math.round(height * targetRatio))
      return { width, height }
    }

    const imgRatio = imgW / imgH
    if (imgRatio >= targetRatio) {
      return {
        width: imgW,
        height: Math.max(1, Math.round(imgW / targetRatio)),
      }
    }
    return {
      width: Math.max(1, Math.round(imgH * targetRatio)),
      height: imgH,
    }
  }

  if (config.landscapeOutput && imgW < imgH) {
    targetRatio = imgH / imgW
    if (targetContentHeight !== undefined) {
      const height = Math.max(1, Math.round(targetContentHeight))
      const width = Math.max(1, Math.round(height * targetRatio))
      return { width, height }
    }
    return {
      width: imgH,
      height: imgW,
    }
  }

  targetRatio = imgW / imgH
  if (targetContentHeight !== undefined) {
    const height = Math.max(1, Math.round(targetContentHeight))
    const width = Math.max(1, Math.round(height * targetRatio))
    return { width, height }
  }
  return {
    width: imgW,
    height: imgH,
  }
}

/**
 * Computes full Yiyin-compatible centered frame geometry including aspect ratio reset,
 * mainImageWidthRate enforcement, shadow/margin clearance, bottom-up text stacking,
 * and Canvas safety guard clamping.
 */
export function computeCenteredLayout(
  imgSize: ImageSize,
  config: FrameConfig,
  measuredLines: MeasuredLine[],
  guard?: { maxEdge?: number; maxPixels?: number },
): CenteredLayoutRect {
  const imgW = Math.max(1, Math.round(imgSize.width))
  const imgH = Math.max(1, Math.round(imgSize.height))

  // 1. Base aspect/orientation reset
  let { width: bgW, height: bgH } = computeBaseCanvasSize({ width: imgW, height: imgH }, config)

  // 2. Enforce mainImageWidthRate (default 50..100%)
  const widthRate = Math.max(0.1, Math.min(1, config.mainImageWidthRate / 100))
  const minBgWidthForRate = Math.round(imgW / widthRate)
  if (bgW < minBgWidthForRate) {
    const scaleUp = minBgWidthForRate / bgW
    bgW = minBgWidthForRate
    bgH = Math.max(1, Math.round(bgH * scaleUp))
  }

  // 3. Top offset from max(minTopBottomMargin, shadowHeight)
  const refHeight = Math.max(bgH, imgH)
  const minMarginPx = Math.round(refHeight * (Math.max(0, config.minTopBottomMargin) / 100))
  const shadowMetrics = computeShadowMetrics(imgW, imgH, config)
  const topOffset = Math.max(minMarginPx, shadowMetrics.extent)

  // 4. Text block sum
  const hasLines = measuredLines.length > 0
  const textMarginPx = Math.round(refHeight * (Math.max(0, config.textMargin) / 100))
  let textBlockHeight = 0
  if (hasLines) {
    for (let i = 0; i < measuredLines.length; i++) {
      textBlockHeight += Math.max(0, Math.round(measuredLines[i].height))
      if (i > 0) {
        textBlockHeight += textMarginPx
      }
    }
  }

  const imageBottomGap = hasLines ? Math.max(topOffset, textMarginPx) : topOffset
  const bodyWithoutBottomOffset = topOffset + imgH + imageBottomGap + textBlockHeight
  const contentHeight = hasLines
    ? Math.ceil(bodyWithoutBottomOffset / (1 - TEXT_BOTTOM_OFFSET_RATIO))
    : bodyWithoutBottomOffset

  // 5. Recalculate background size if contentHeight exceeds current bgH
  if (contentHeight > bgH) {
    const resized = computeBaseCanvasSize({ width: imgW, height: imgH }, config, contentHeight)
    bgW = Math.max(minBgWidthForRate, resized.width)
    bgH = Math.max(contentHeight, resized.height)
  }

  // 6. Center main image horizontally and vertically above the text block
  const finalTextBottomOffset = hasLines ? Math.round(bgH * TEXT_BOTTOM_OFFSET_RATIO) : 0
  const finalTextAreaHeight = hasLines ? textBlockHeight + finalTextBottomOffset : 0

  const mainX = Math.round((bgW - imgW) / 2)
  const centeredMainY = Math.round((bgH - finalTextAreaHeight - imgH) / 2)
  const mainY = Math.max(topOffset, centeredMainY)

  // 7. Stack text lines bottom-up starting at bgH - textBottomOffset (bgH * 0.027)
  const textLines: Array<{ x: number; y: number; width: number; height: number }> = new Array(
    measuredLines.length,
  )
  let cursorBottom = bgH - finalTextBottomOffset
  for (let i = measuredLines.length - 1; i >= 0; i--) {
    const lineW = Math.max(0, Math.round(measuredLines[i].width))
    const lineH = Math.max(0, Math.round(measuredLines[i].height))
    const lineY = cursorBottom - lineH
    const lineX = Math.round((bgW - lineW) / 2)
    textLines[i] = {
      x: lineX,
      y: lineY,
      width: lineW,
      height: lineH,
    }
    cursorBottom = lineY - textMarginPx
  }

  // 8. Apply canvas safety guard scaling
  const guarded = applyCanvasSafetyGuard(bgW, bgH, guard?.maxEdge, guard?.maxPixels)
  if (!guarded.clamped) {
    return {
      canvasWidth: guarded.width,
      canvasHeight: guarded.height,
      mainX,
      mainY,
      mainWidth: imgW,
      mainHeight: imgH,
      textLines,
      contentHeight,
      scale: 1,
      clamped: false,
    }
  }

  const s = guarded.scale
  return {
    canvasWidth: guarded.width,
    canvasHeight: guarded.height,
    mainX: Math.round(mainX * s),
    mainY: Math.round(mainY * s),
    mainWidth: Math.max(1, Math.round(imgW * s)),
    mainHeight: Math.max(1, Math.round(imgH * s)),
    textLines: textLines.map((line) => ({
      x: Math.round(line.x * s),
      y: Math.round(line.y * s),
      width: Math.max(0, Math.round(line.width * s)),
      height: Math.max(0, Math.round(line.height * s)),
    })),
    contentHeight: Math.round(contentHeight * s),
    scale: s,
    clamped: true,
  }
}

/**
 * Computes Classic Split-Bar layout geometry in either full-bleed mode or framed mode,
 * applying Canvas safety guard scaling cleanly.
 */
export function computeSplitBarLayout(
  imgSize: ImageSize,
  config: FrameConfig,
  guard?: { maxEdge?: number; maxPixels?: number },
): SplitBarLayoutRect {
  const imgW = Math.max(1, Math.round(imgSize.width))
  const imgH = Math.max(1, Math.round(imgSize.height))

  const barHeight = Math.max(
    48,
    Math.round(Math.min(imgW, imgH) * (Math.max(1, config.splitBar.barHeightPercent) / 100)),
  )

  const isFullBleed =
    config.backgroundMode === 'solid' &&
    config.mainImageWidthRate >= 99 &&
    !config.radiusEnabled &&
    !config.shadowEnabled &&
    !config.aspectRatioEnabled &&
    !(config.landscapeOutput && imgW < imgH)

  let canvasWidth: number
  let canvasHeight: number
  let mainX: number
  let mainY: number
  let barY: number
  let paddingX: number

  if (isFullBleed) {
    canvasWidth = imgW
    canvasHeight = imgH + barHeight
    mainX = 0
    mainY = 0
    barY = imgH
    paddingX = Math.round(canvasWidth * (Math.max(0, config.splitBar.paddingXPercent) / 100))
  } else {
    let { width: bgW, height: bgH } = computeBaseCanvasSize({ width: imgW, height: imgH }, config)

    const widthRate = Math.max(0.1, Math.min(1, config.mainImageWidthRate / 100))
    const minBgW = Math.round(imgW / widthRate)
    if (bgW < minBgW) {
      const scaleUp = minBgW / bgW
      bgW = minBgW
      bgH = Math.max(1, Math.round(bgH * scaleUp))
    }

    const refHeight = Math.max(bgH, imgH)
    const minMarginPx = Math.round(refHeight * (Math.max(0, config.minTopBottomMargin) / 100))
    const shadowMetrics = computeShadowMetrics(imgW, imgH, config)
    const topOffset = Math.max(minMarginPx, shadowMetrics.extent)

    const barGap = Math.max(shadowMetrics.extent, Math.round(refHeight * 0.015))
    const bottomPad = Math.max(Math.round(refHeight * 0.015), Math.round(minMarginPx * 0.5))
    const contentHeight = topOffset + imgH + barGap + barHeight + bottomPad

    if (contentHeight > bgH) {
      const resized = computeBaseCanvasSize({ width: imgW, height: imgH }, config, contentHeight)
      bgW = Math.max(minBgW, resized.width)
      bgH = Math.max(contentHeight, resized.height)
    }

    const extraSpace = Math.max(0, bgH - contentHeight)
    canvasWidth = bgW
    canvasHeight = bgH
    mainX = Math.round((bgW - imgW) / 2)
    mainY = topOffset + Math.round(extraSpace / 2)
    barY = mainY + imgH + barGap
    paddingX = Math.max(
      mainX,
      Math.round(canvasWidth * (Math.max(0, config.splitBar.paddingXPercent) / 100)),
    )
  }

  const guarded = applyCanvasSafetyGuard(canvasWidth, canvasHeight, guard?.maxEdge, guard?.maxPixels)
  if (!guarded.clamped) {
    return {
      canvasWidth: guarded.width,
      canvasHeight: guarded.height,
      mainX,
      mainY,
      mainWidth: imgW,
      mainHeight: imgH,
      barY,
      barHeight,
      paddingX,
      scale: 1,
      clamped: false,
    }
  }

  const s = guarded.scale
  return {
    canvasWidth: guarded.width,
    canvasHeight: guarded.height,
    mainX: Math.round(mainX * s),
    mainY: Math.round(mainY * s),
    mainWidth: Math.max(1, Math.round(imgW * s)),
    mainHeight: Math.max(1, Math.round(imgH * s)),
    barY: Math.round(barY * s),
    barHeight: Math.max(1, Math.round(barHeight * s)),
    paddingX: Math.round(paddingX * s),
    scale: s,
    clamped: true,
  }
}

/**
 * Computes Freeform Canvas layout geometry fitting the main photo cleanly inside
 * `freeform.backgroundPaddingPercent` (default 8%) with optional aspect ratio framing
 * and Canvas safety guard clamping.
 */
export function computeFreeformLayout(
  imgSize: ImageSize,
  config: FrameConfig,
  guard?: { maxEdge?: number; maxPixels?: number },
): FreeformLayoutRect {
  const imgW = Math.max(1, Math.round(imgSize.width))
  const imgH = Math.max(1, Math.round(imgSize.height))
  const shortEdge = Math.min(imgW, imgH)

  const rawPad = config.freeform?.backgroundPaddingPercent ?? 8
  const padPercent = Math.max(0, Math.min(40, Number.isFinite(rawPad) ? rawPad : 8))
  const padPx = Math.round(shortEdge * (padPercent / 100))

  let canvasWidth = imgW + padPx * 2
  let canvasHeight = imgH + padPx * 2

  if (config.aspectRatioEnabled && config.aspectRatio.w > 0 && config.aspectRatio.h > 0) {
    const arMax = Math.max(config.aspectRatio.w, config.aspectRatio.h)
    const arMin = Math.min(config.aspectRatio.w, config.aspectRatio.h)
    const targetRatio = imgW >= imgH ? arMax / arMin : arMin / arMax
    const currentRatio = canvasWidth / Math.max(1, canvasHeight)
    if (currentRatio >= targetRatio) {
      canvasHeight = Math.max(canvasHeight, Math.round(canvasWidth / targetRatio))
    } else {
      canvasWidth = Math.max(canvasWidth, Math.round(canvasHeight * targetRatio))
    }
  } else if (config.landscapeOutput && canvasWidth < canvasHeight) {
    const targetRatio = canvasHeight / Math.max(1, canvasWidth)
    canvasWidth = Math.max(canvasWidth, Math.round(canvasHeight * targetRatio))
  }

  const mainX = Math.round((canvasWidth - imgW) / 2)
  const mainY = Math.round((canvasHeight - imgH) / 2)

  const guarded = applyCanvasSafetyGuard(canvasWidth, canvasHeight, guard?.maxEdge, guard?.maxPixels)
  if (!guarded.clamped) {
    return {
      canvasWidth: guarded.width,
      canvasHeight: guarded.height,
      mainX,
      mainY,
      mainWidth: imgW,
      mainHeight: imgH,
      paddingPx: padPx,
      scale: 1,
      clamped: false,
    }
  }

  const s = guarded.scale
  return {
    canvasWidth: guarded.width,
    canvasHeight: guarded.height,
    mainX: Math.round(mainX * s),
    mainY: Math.round(mainY * s),
    mainWidth: Math.max(1, Math.round(imgW * s)),
    mainHeight: Math.max(1, Math.round(imgH * s)),
    paddingPx: Math.round(padPx * s),
    scale: s,
    clamped: true,
  }
}

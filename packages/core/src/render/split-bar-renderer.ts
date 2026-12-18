import type {
  AssetLoader,
  BrandInfo,
  Canvas2DContextLike,
  ExifData,
  FontStyle,
  FrameConfig,
  ImageDrawable,
  SplitBarLayoutRect,
} from '../types'
import {
  type TextSlot,
  buildCanvasFont,
  buildScriptCanvasFont,
  getDrawableSize,
  resolveTemplateSlots,
  splitTextByScript,
} from './text-renderer'

export interface SplitBarRenderParams {
  ctx: Canvas2DContextLike
  layout: SplitBarLayoutRect
  exif: ExifData
  config: FrameConfig
  isDarkBg: boolean
  brandInfo: BrandInfo | null
  loadAsset: AssetLoader
}

interface PreparedSlotBlock {
  slots: TextSlot[]
  images: Map<string, ImageDrawable>
}

async function prepareSlots(
  template: string,
  baseFont: FontStyle,
  exif: ExifData,
  config: FrameConfig,
  isDarkBg: boolean,
  brandInfo: BrandInfo | null,
  loadAsset: AssetLoader,
): Promise<PreparedSlotBlock> {
  const slots = resolveTemplateSlots(template, baseFont, exif, config, isDarkBg, brandInfo)
  const images = new Map<string, ImageDrawable>()

  for (const slot of slots) {
    if (slot.type === 'image' && !images.has(slot.imageUrl)) {
      const drawable = await loadAsset(slot.imageUrl)
      if (drawable) {
        const size = getDrawableSize(drawable)
        if (size.width > 0 && size.height > 0) {
          images.set(slot.imageUrl, drawable)
        }
      }
    }
  }

  return { slots, images }
}

function measurePreparedWidth(
  ctx: Canvas2DContextLike,
  block: PreparedSlotBlock,
  fontSizePx: number,
  defaultFont: string,
  defaultCjkFont?: string,
): number {
  if (block.slots.length === 0) {
    return 0
  }

  const slotGap = Math.max(2, fontSizePx * 0.32)
  let width = 0
  let drawnCount = 0

  for (let i = 0; i < block.slots.length; i++) {
    const slot = block.slots[i]
    if (slot.type === 'image') {
      const drawable = block.images.get(slot.imageUrl)
      if (!drawable) {
        continue
      }
      const nat = getDrawableSize(drawable)
      const targetH = fontSizePx * 0.85
      const drawW = Math.min(fontSizePx * 4.5, targetH * (nat.width / nat.height))
      if (drawnCount > 0) {
        width += slotGap
      }
      width += drawW
      drawnCount++
    } else if (slot.text) {
      if (drawnCount > 0 && block.slots[i - 1]?.type === 'image') {
        width += slotGap
      }
      const hasCjkOverride = Boolean((slot.font.cjkFontFamily || defaultCjkFont || '').trim())
      if (hasCjkOverride) {
        for (const run of splitTextByScript(slot.text)) {
          ctx.font = buildScriptCanvasFont(
            slot.font,
            fontSizePx,
            run.script,
            defaultFont,
            defaultCjkFont,
          )
          width += Math.max(0, ctx.measureText(run.text).width || 0)
        }
      } else {
        ctx.font = buildCanvasFont(slot.font, fontSizePx, defaultFont)
        width += Math.max(0, ctx.measureText(slot.text).width || 0)
      }
      drawnCount++
    }
  }

  return width
}

function drawPreparedBlock(
  ctx: Canvas2DContextLike,
  block: PreparedSlotBlock,
  x: number,
  centerY: number,
  fontSizePx: number,
  defaultFont: string,
  color: string,
  defaultCjkFont?: string,
): void {
  if (block.slots.length === 0) {
    return
  }

  const slotGap = Math.max(2, fontSizePx * 0.32)
  let cursorX = x
  let drawnCount = 0

  for (let i = 0; i < block.slots.length; i++) {
    const slot = block.slots[i]
    if (slot.type === 'image') {
      const drawable = block.images.get(slot.imageUrl)
      if (!drawable) {
        continue
      }
      const nat = getDrawableSize(drawable)
      let drawH = fontSizePx * 0.85
      let drawW = drawH * (nat.width / nat.height)
      const maxW = fontSizePx * 4.5
      if (drawW > maxW) {
        const ratio = maxW / drawW
        drawW = maxW
        drawH *= ratio
      }

      if (drawnCount > 0) {
        cursorX += slotGap
      }
      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(drawable, cursorX, centerY - drawH / 2, drawW, drawH)
      ctx.restore()
      cursorX += drawW
      drawnCount++
    } else if (slot.text) {
      if (drawnCount > 0 && block.slots[i - 1]?.type === 'image') {
        cursorX += slotGap
      }
      ctx.save()
      ctx.fillStyle = color
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      const hasCjkOverride = Boolean((slot.font.cjkFontFamily || defaultCjkFont || '').trim())
      if (hasCjkOverride) {
        for (const run of splitTextByScript(slot.text)) {
          ctx.font = buildScriptCanvasFont(
            slot.font,
            fontSizePx,
            run.script,
            defaultFont,
            defaultCjkFont,
          )
          ctx.fillText(run.text, cursorX, centerY)
          cursorX += Math.max(0, ctx.measureText(run.text).width || 0)
        }
      } else {
        ctx.font = buildCanvasFont(slot.font, fontSizePx, defaultFont)
        ctx.fillText(slot.text, cursorX, centerY)
        cursorX += Math.max(0, ctx.measureText(slot.text).width || 0)
      }
      ctx.restore()
      drawnCount++
    }
  }
}

/**
 * Renders the Classic Split-Bar metadata footer onto the destination canvas.
 */
export async function renderSplitBar({
  ctx,
  layout,
  exif,
  config,
  isDarkBg,
  brandInfo,
  loadAsset,
}: SplitBarRenderParams): Promise<void> {
  const defaultFont = config.defaultFont || 'sans-serif'
  const defaultCjkFont = config.defaultCjkFont
  const primaryColor = isDarkBg ? '#f4f4f5' : '#18181b'
  const secondaryColor = isDarkBg ? 'rgba(244, 244, 245, 0.68)' : 'rgba(24, 24, 27, 0.68)'
  const dividerColor = isDarkBg ? 'rgba(244, 244, 245, 0.28)' : 'rgba(24, 24, 27, 0.24)'

  const primaryFont: FontStyle = {
    fontFamily: defaultFont,
    sizePercent: 0,
    bold: true,
    italic: false,
    color: primaryColor,
    caseTransform: 'default',
  }

  const secondaryFont: FontStyle = {
    fontFamily: defaultFont,
    sizePercent: 0,
    bold: false,
    italic: false,
    color: secondaryColor,
    caseTransform: 'default',
  }

  const [leftPrimary, leftSecondary, rightPrimary, rightSecondary] = await Promise.all([
    prepareSlots(
      config.splitBar.leftPrimaryTemplate,
      primaryFont,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset,
    ),
    prepareSlots(
      config.splitBar.leftSecondaryTemplate,
      secondaryFont,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset,
    ),
    prepareSlots(
      config.splitBar.rightPrimaryTemplate,
      primaryFont,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset,
    ),
    prepareSlots(
      config.splitBar.rightSecondaryTemplate,
      secondaryFont,
      exif,
      config,
      isDarkBg,
      brandInfo,
      loadAsset,
    ),
  ])

  let brandDrawable: ImageDrawable | null = null
  let baseLogoW = 0
  let baseLogoH = 0
  if (config.splitBar.showBrandLogo) {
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

    if (logoPath) {
      const loaded = await loadAsset(logoPath)
      if (loaded) {
        const nat = getDrawableSize(loaded)
        if (nat.width > 0 && nat.height > 0) {
          brandDrawable = loaded
          const aspect = nat.width / nat.height
          const maxLogoH = layout.barHeight * (aspect < 1.35 ? 0.42 : 0.28)
          const maxLogoW = layout.barHeight * 2.1
          const fit = Math.min(maxLogoW / nat.width, maxLogoH / nat.height)
          baseLogoW = Math.max(1, nat.width * fit)
          baseLogoH = Math.max(1, nat.height * fit)
        }
      }
    }
  }

  const basePrimaryPx = Math.max(11, layout.barHeight * 0.235)
  const baseSecondaryPx = Math.max(9, layout.barHeight * 0.168)
  const baseLineGap = Math.max(3, layout.barHeight * 0.085)
  const baseDividerGap = Math.max(8, layout.barHeight * 0.19)
  const dividerThickness = Math.max(1, Math.round(layout.barHeight * 0.015))

  const baseLeftPrimaryW = measurePreparedWidth(ctx, leftPrimary, basePrimaryPx, defaultFont, defaultCjkFont)
  const baseLeftSecondaryW = measurePreparedWidth(
    ctx,
    leftSecondary,
    baseSecondaryPx,
    defaultFont,
    defaultCjkFont,
  )
  const baseLeftW = Math.max(baseLeftPrimaryW, baseLeftSecondaryW)

  const baseRightPrimaryW = measurePreparedWidth(
    ctx,
    rightPrimary,
    basePrimaryPx,
    defaultFont,
    defaultCjkFont,
  )
  const baseRightSecondaryW = measurePreparedWidth(
    ctx,
    rightSecondary,
    baseSecondaryPx,
    defaultFont,
    defaultCjkFont,
  )
  const baseRightTextW = Math.max(baseRightPrimaryW, baseRightSecondaryW)

  const hasLeftPrimary = baseLeftPrimaryW > 0
  const hasLeftSecondary = baseLeftSecondaryW > 0
  const hasRightPrimary = baseRightPrimaryW > 0
  const hasRightSecondary = baseRightSecondaryW > 0
  const hasLeftText = hasLeftPrimary || hasLeftSecondary
  const hasRightText = hasRightPrimary || hasRightSecondary
  const hasBrandLogo = brandDrawable !== null
  const hasDivider = config.splitBar.showDivider && hasBrandLogo && hasRightText

  const barLeft = layout.paddingX
  const barRight = layout.canvasWidth - layout.paddingX
  const availableWidth = Math.max(40, barRight - barLeft)

  const logoAndDividerW = hasBrandLogo
    ? baseLogoW + (hasRightText ? (hasDivider ? baseDividerGap * 2 + dividerThickness : baseDividerGap) : 0)
    : 0
  const baseRightW = logoAndDividerW + baseRightTextW
  const baseCenterGap = hasLeftText && baseRightW > 0 ? Math.max(12, layout.barHeight * 0.24) : 0
  const neededWidth = baseLeftW + baseCenterGap + baseRightW

  // Auto-scale typography and spacing down cleanly when left and right blocks risk colliding
  const fitScale = neededWidth > availableWidth ? Math.max(0.4, availableWidth / neededWidth) : 1

  const primaryPx = basePrimaryPx * fitScale
  const secondaryPx = baseSecondaryPx * fitScale
  const lineGap = baseLineGap * fitScale
  const dividerGap = baseDividerGap * fitScale
  const logoW = baseLogoW * fitScale
  const logoH = baseLogoH * fitScale

  const barCenterY = layout.barY + layout.barHeight / 2

  // Draw Left Text Stack
  if (hasLeftText) {
    if (hasLeftPrimary && hasLeftSecondary) {
      const stackH = primaryPx + lineGap + secondaryPx
      const topY = barCenterY - stackH / 2
      drawPreparedBlock(
        ctx,
        leftPrimary,
        barLeft,
        topY + primaryPx / 2,
        primaryPx,
        defaultFont,
        primaryColor,
        defaultCjkFont,
      )
      drawPreparedBlock(
        ctx,
        leftSecondary,
        barLeft,
        topY + primaryPx + lineGap + secondaryPx / 2,
        secondaryPx,
        defaultFont,
        secondaryColor,
        defaultCjkFont,
      )
    } else if (hasLeftPrimary) {
      drawPreparedBlock(
        ctx,
        leftPrimary,
        barLeft,
        barCenterY,
        primaryPx,
        defaultFont,
        primaryColor,
        defaultCjkFont,
      )
    } else {
      drawPreparedBlock(
        ctx,
        leftSecondary,
        barLeft,
        barCenterY,
        secondaryPx,
        defaultFont,
        secondaryColor,
        defaultCjkFont,
      )
    }
  }

  // Draw Right Group (Brand SVG Logo + Hairline Divider + EXIF Text Stack)
  const rightTextW = baseRightTextW * fitScale
  const rightTextX = barRight - rightTextW

  if (hasRightText) {
    if (hasRightPrimary && hasRightSecondary) {
      const stackH = primaryPx + lineGap + secondaryPx
      const topY = barCenterY - stackH / 2
      drawPreparedBlock(
        ctx,
        rightPrimary,
        rightTextX,
        topY + primaryPx / 2,
        primaryPx,
        defaultFont,
        primaryColor,
        defaultCjkFont,
      )
      drawPreparedBlock(
        ctx,
        rightSecondary,
        rightTextX,
        topY + primaryPx + lineGap + secondaryPx / 2,
        secondaryPx,
        defaultFont,
        secondaryColor,
        defaultCjkFont,
      )
    } else if (hasRightPrimary) {
      drawPreparedBlock(
        ctx,
        rightPrimary,
        rightTextX,
        barCenterY,
        primaryPx,
        defaultFont,
        primaryColor,
        defaultCjkFont,
      )
    } else {
      drawPreparedBlock(
        ctx,
        rightSecondary,
        rightTextX,
        barCenterY,
        secondaryPx,
        defaultFont,
        secondaryColor,
        defaultCjkFont,
      )
    }
  }

  if (hasDivider) {
    const dividerX = Math.round(rightTextX - dividerGap - dividerThickness / 2)
    const dividerH = Math.max(12, Math.round(layout.barHeight * 0.46 * Math.max(0.75, fitScale)))
    const dividerY = Math.round(barCenterY - dividerH / 2)
    ctx.save()
    ctx.fillStyle = dividerColor
    ctx.fillRect(dividerX, dividerY, dividerThickness, dividerH)
    ctx.restore()
  }

  if (brandDrawable) {
    const logoRightEdge = hasRightText
      ? rightTextX - (hasDivider ? dividerGap * 2 + dividerThickness : dividerGap)
      : barRight
    const logoX = logoRightEdge - logoW
    const logoY = barCenterY - logoH / 2
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(brandDrawable, logoX, logoY, logoW, logoH)
    ctx.restore()
  }
}

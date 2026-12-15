import { describe, expect, it } from 'vitest'
import {
  applyCanvasSafetyGuard,
  computeBaseCanvasSize,
  computeCenteredLayout,
  computeSplitBarLayout,
} from '../../src/layout'
import { createDefaultFrameConfig } from '../../src/presets'

describe('Dual Layout Geometry & Safety Guard', () => {
  it('enforces maxEdge and maxPixels in applyCanvasSafetyGuard', () => {
    const ok = applyCanvasSafetyGuard(4000, 3000)
    expect(ok).toEqual({ width: 4000, height: 3000, scale: 1, clamped: false })

    const edgeClamped = applyCanvasSafetyGuard(20000, 2000)
    expect(edgeClamped.clamped).toBe(true)
    expect(edgeClamped.width).toBe(16384)
    expect(edgeClamped.height).toBeLessThanOrEqual(16384)
    expect(edgeClamped.scale).toBeCloseTo(16384 / 20000, 5)

    const pixelClamped = applyCanvasSafetyGuard(14000, 14000)
    expect(pixelClamped.clamped).toBe(true)
    expect(pixelClamped.width * pixelClamped.height).toBeLessThanOrEqual(100_000_000)
    expect(pixelClamped.width).toBe(10000)
    expect(pixelClamped.height).toBe(10000)
  })

  it('preserves orientation direction for aspectRatioEnabled and swaps portrait for landscapeOutput', () => {
    const config = createDefaultFrameConfig()
    config.aspectRatioEnabled = true
    config.aspectRatio = { w: 16, h: 9 }

    const landscapeBase = computeBaseCanvasSize({ width: 4000, height: 3000 }, config)
    expect(landscapeBase.width).toBeGreaterThan(landscapeBase.height)
    expect(landscapeBase.width / landscapeBase.height).toBeCloseTo(16 / 9, 2)

    // Portrait input keeps portrait side direction (9:16)
    const portraitBase = computeBaseCanvasSize({ width: 3000, height: 4000 }, config)
    expect(portraitBase.height).toBeGreaterThan(portraitBase.width)
    expect(portraitBase.width / portraitBase.height).toBeCloseTo(9 / 16, 2)

    // landscapeOutput swaps portrait to landscape when aspectRatioEnabled is false
    config.aspectRatioEnabled = false
    config.landscapeOutput = true
    const swapped = computeBaseCanvasSize({ width: 3000, height: 4000 }, config)
    expect(swapped).toEqual({ width: 4000, height: 3000 })
  })

  it('computes centered layout with mainImageWidthRate, shadow clearance, and bottom-up text stacking', () => {
    const config = createDefaultFrameConfig()
    config.mainImageWidthRate = 90
    config.minTopBottomMargin = 4
    config.textMargin = 1
    config.shadowEnabled = true
    config.shadow = 24

    const lines = [
      { width: 600, height: 80 },
      { width: 900, height: 56 },
    ]

    const rect = computeCenteredLayout({ width: 4000, height: 3000 }, config, lines)

    expect(rect.clamped).toBe(false)
    expect(rect.mainWidth).toBe(4000)
    expect(rect.mainHeight).toBe(3000)
    expect(rect.mainWidth / rect.canvasWidth).toBeLessThanOrEqual(0.9001)
    expect(rect.mainX).toBe(Math.round((rect.canvasWidth - 4000) / 2))

    // Lines stacked bottom-up from canvasHeight - round(canvasHeight * 0.027)
    expect(rect.textLines).toHaveLength(2)
    const bottomOffset = Math.round(rect.canvasHeight * 0.027)
    expect(rect.textLines[1].y + rect.textLines[1].height).toBe(rect.canvasHeight - bottomOffset)
    expect(rect.textLines[0].y + rect.textLines[0].height).toBeLessThan(rect.textLines[1].y)
    expect(rect.textLines[0].x).toBe(Math.round((rect.canvasWidth - 600) / 2))
    expect(rect.textLines[1].x).toBe(Math.round((rect.canvasWidth - 900) / 2))
    expect(rect.mainY + rect.mainHeight).toBeLessThan(rect.textLines[0].y)
  })

  it('increases top offset when shadow exceeds minTopBottomMargin and handles landscapeOutput on portraits', () => {
    const config = createDefaultFrameConfig()
    config.minTopBottomMargin = 1
    config.shadowEnabled = true
    config.shadow = 80

    const rect = computeCenteredLayout({ width: 4000, height: 3000 }, config, [])
    expect(rect.mainY).toBeGreaterThan(Math.round(rect.canvasHeight * 0.01))

    // Portrait photo converted to landscape frame
    const cinemaConfig = createDefaultFrameConfig()
    cinemaConfig.landscapeOutput = true
    cinemaConfig.aspectRatioEnabled = false
    const cinemaRect = computeCenteredLayout(
      { width: 3000, height: 4000 },
      cinemaConfig,
      [{ width: 500, height: 70 }],
    )
    expect(cinemaRect.canvasWidth).toBeGreaterThan(cinemaRect.canvasHeight)
    expect(cinemaRect.mainWidth).toBe(3000)
    expect(cinemaRect.mainHeight).toBe(4000)
    expect(cinemaRect.mainY).toBeGreaterThan(0)
    expect(cinemaRect.textLines[0].y).toBeGreaterThan(cinemaRect.mainY + cinemaRect.mainHeight)
  })

  it('scales centered layout proportionally under safety guard', () => {
    const config = createDefaultFrameConfig()
    const rect = computeCenteredLayout(
      { width: 12000, height: 9000 },
      config,
      [{ width: 1200, height: 200 }],
      { maxEdge: 8000, maxPixels: 50_000_000 },
    )
    expect(rect.clamped).toBe(true)
    expect(rect.scale).toBeLessThan(1)
    expect(Math.max(rect.canvasWidth, rect.canvasHeight)).toBeLessThanOrEqual(8000)
    expect(rect.canvasWidth * rect.canvasHeight).toBeLessThanOrEqual(50_000_000)
    expect(rect.mainWidth).toBe(Math.max(1, Math.round(12000 * rect.scale)))
  })

  it('computes full-bleed and framed split-bar layouts cleanly', () => {
    const fullBleedConfig = createDefaultFrameConfig()
    fullBleedConfig.layoutMode = 'split-bar'
    fullBleedConfig.backgroundMode = 'solid'
    fullBleedConfig.mainImageWidthRate = 100
    fullBleedConfig.radiusEnabled = false
    fullBleedConfig.shadowEnabled = false
    fullBleedConfig.aspectRatioEnabled = false
    fullBleedConfig.splitBar.barHeightPercent = 10

    const fullBleed = computeSplitBarLayout({ width: 4000, height: 3000 }, fullBleedConfig)
    expect(fullBleed.canvasWidth).toBe(4000)
    expect(fullBleed.barHeight).toBe(300)
    expect(fullBleed.canvasHeight).toBe(3300)
    expect(fullBleed.mainX).toBe(0)
    expect(fullBleed.mainY).toBe(0)
    expect(fullBleed.barY).toBe(3000)
    expect(fullBleed.clamped).toBe(false)

    // Minimum 48px bar height on small images
    const tiny = computeSplitBarLayout({ width: 200, height: 150 }, fullBleedConfig)
    expect(tiny.barHeight).toBe(48)
    expect(tiny.canvasHeight).toBe(198)

    // Framed split-bar mode when blur or mainImageWidthRate < 99 or shadow/radius enabled
    const framedConfig = createDefaultFrameConfig()
    framedConfig.layoutMode = 'split-bar'
    framedConfig.backgroundMode = 'blur'
    framedConfig.mainImageWidthRate = 90
    framedConfig.radiusEnabled = true
    framedConfig.shadowEnabled = true

    const framed = computeSplitBarLayout({ width: 4000, height: 3000 }, framedConfig)
    expect(framed.canvasWidth).toBeGreaterThan(4000)
    expect(framed.mainX).toBeGreaterThan(0)
    expect(framed.mainY).toBeGreaterThan(0)
    expect(framed.barY).toBeGreaterThanOrEqual(framed.mainY + framed.mainHeight)
    expect(framed.barY + framed.barHeight).toBeLessThan(framed.canvasHeight)
  })
})

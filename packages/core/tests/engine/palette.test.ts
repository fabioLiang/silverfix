import { describe, expect, it } from 'vitest'
import {
  applyDeterministicFilmGrain,
  computeRelativeLuminance,
  createMutedWalkColor,
  extractDominantPalette,
  parseHexColor,
} from '../../src/blur'

function buildColorBlocksRgba(
  width: number,
  height: number,
  bands: Array<{ weight: number; rgba: [number, number, number, number] }>,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  const totalWeight = bands.reduce((sum, b) => sum + b.weight, 0)

  let yCursor = 0
  for (let bIdx = 0; bIdx < bands.length; bIdx++) {
    const band = bands[bIdx]
    const yEnd =
      bIdx === bands.length - 1
        ? height
        : Math.min(height, yCursor + Math.round((band.weight / totalWeight) * height))
    for (let y = yCursor; y < yEnd; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4
        data[idx] = band.rgba[0]
        data[idx + 1] = band.rgba[1]
        data[idx + 2] = band.rgba[2]
        data[idx + 3] = band.rgba[3]
      }
    }
    yCursor = yEnd
  }

  return data
}

function rgbToHsl(r0: number, g0: number, b0: number): { h: number; s: number; l: number } {
  const r = r0 / 255
  const g = g0 / 255
  const b = b0 / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (d > 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / d + 2) / 6
    else h = ((r - g) / d + 4) / 6
  }
  return { h, s, l }
}

describe('MMCQ Dominant Palette, Color Walk & Deterministic Film Grain', () => {
  it('extracts deterministic swatches sorted by area or luminance and skips transparent pixels', () => {
    const rgba = buildColorBlocksRgba(120, 100, [
      { weight: 50, rgba: [20, 40, 180, 255] }, // deep blue (50% opaque)
      { weight: 25, rgba: [220, 60, 40, 255] }, // crimson red (25%)
      { weight: 15, rgba: [240, 220, 90, 255] }, // warm yellow (15%)
      { weight: 10, rgba: [0, 255, 0, 10] }, // near-transparent green (alpha < 32, must be skipped)
    ])

    const byAreaA = extractDominantPalette(rgba, 120, 100, 5, 'area')
    const byAreaB = extractDominantPalette(rgba, 120, 100, 5, 'area')

    // Strictly deterministic
    expect(byAreaA).toEqual(byAreaB)
    expect(byAreaA).toHaveLength(3)

    // Largest area first (blue ~55.6%, red ~27.8%, yellow ~16.7%)
    expect(byAreaA[0].hex).toBe('#1428b4')
    expect(byAreaA[1].hex).toBe('#dc3c28')
    expect(byAreaA[2].hex).toBe('#f0dc5a')

    const totalArea = byAreaA.reduce((sum, s) => sum + s.area, 0)
    expect(totalArea).toBeCloseTo(1, 5)
    expect(byAreaA[0].area).toBeGreaterThan(byAreaA[1].area)
    expect(byAreaA[1].area).toBeGreaterThan(byAreaA[2].area)

    // Luminance sorting (ascending)
    const byLum = extractDominantPalette(rgba, 120, 100, 5, 'luminance')
    expect(byLum).toHaveLength(3)
    expect(byLum[0].luminance).toBeLessThanOrEqual(byLum[1].luminance)
    expect(byLum[1].luminance).toBeLessThanOrEqual(byLum[2].luminance)
    expect(byLum[0].hex).toBe('#1428b4')
    expect(byLum[2].hex).toBe('#f0dc5a')
    expect(byLum[0].luminance).toBeCloseTo(computeRelativeLuminance(byLum[0].hex), 6)
  })

  it('handles uniform monochrome, empty, and fully transparent inputs safely without throwing', () => {
    const uniform = buildColorBlocksRgba(32, 32, [{ weight: 1, rgba: [104, 132, 156, 255] }])
    const uniformSwatches = extractDominantPalette(uniform, 32, 32, 6, 'area')
    expect(uniformSwatches).toHaveLength(1)
    expect(uniformSwatches[0].hex).toBe('#68849c')
    expect(uniformSwatches[0].area).toBe(1)

    const allTransparent = new Uint8ClampedArray(16 * 16 * 4)
    expect(extractDominantPalette(allTransparent, 16, 16, 5)).toEqual([])
    expect(extractDominantPalette(new Uint8ClampedArray(0), 0, 0, 5)).toEqual([])
  })

  it('samples large images efficiently and respects clamped swatch count bounds (2..8)', () => {
    const rgba = buildColorBlocksRgba(200, 200, [
      { weight: 1, rgba: [20, 20, 20, 255] },
      { weight: 1, rgba: [200, 30, 30, 255] },
      { weight: 1, rgba: [30, 200, 30, 255] },
      { weight: 1, rgba: [30, 30, 200, 255] },
      { weight: 1, rgba: [220, 180, 30, 255] },
      { weight: 1, rgba: [180, 30, 220, 255] },
      { weight: 1, rgba: [30, 210, 210, 255] },
      { weight: 1, rgba: [230, 230, 230, 255] },
      { weight: 1, rgba: [130, 80, 40, 255] },
    ])

    const minClamped = extractDominantPalette(rgba, 200, 200, 1)
    expect(minClamped).toHaveLength(2)

    const maxClamped = extractDominantPalette(rgba, 200, 200, 12)
    expect(maxClamped).toHaveLength(8)
  })

  it('creates muted Color Walk editorial tones preserving hue, lifting luminance, and softening saturation', () => {
    const input = '#c83c28' // saturated terracotta
    const muted = createMutedWalkColor(input)
    expect(muted).toMatch(/^#[0-9a-f]{6}$/)

    const inRgb = parseHexColor(input)
    const outRgb = parseHexColor(muted)
    const inHsl = rgbToHsl(inRgb.r, inRgb.g, inRgb.b)
    const outHsl = rgbToHsl(outRgb.r, outRgb.g, outRgb.b)

    // Hue preserved within 8-bit rounding tolerance
    expect(Math.abs(outHsl.h - inHsl.h)).toBeLessThan(0.02)
    // Luminance gently lifted
    expect(outHsl.l).toBeGreaterThan(inHsl.l)
    expect(outHsl.l).toBeLessThanOrEqual(0.95)
    // Saturation softened to ~0.90x
    expect(outHsl.s).toBeLessThan(inHsl.s)
    expect(outHsl.s / inHsl.s).toBeCloseTo(0.9, 1)

    // Luminance cap at 0.95 for bright colors
    const nearWhite = createMutedWalkColor('#ffffff')
    const nwRgb = parseHexColor(nearWhite)
    const nwHsl = rgbToHsl(nwRgb.r, nwRgb.g, nwRgb.b)
    expect(nwHsl.l).toBeLessThanOrEqual(0.955)
  })

  it('applies deterministic monochrome film grain in place without modifying alpha', () => {
    const w = 32
    const h = 32
    const bufA = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < bufA.length; i += 4) {
      bufA[i] = 128
      bufA[i + 1] = 128
      bufA[i + 2] = 128
      bufA[i + 3] = 200
    }
    const bufB = new Uint8ClampedArray(bufA)
    const bufZero = new Uint8ClampedArray(bufA)

    applyDeterministicFilmGrain(bufZero, w, h, 0)
    expect(bufZero).toEqual(bufA)

    applyDeterministicFilmGrain(bufA, w, h, 40)
    applyDeterministicFilmGrain(bufB, w, h, 40)

    // Bit-for-bit identical across runs
    expect(bufA).toEqual(bufB)

    let changedCount = 0
    for (let i = 0; i < bufA.length; i += 4) {
      // Monochrome: R, G, B shifted identically
      expect(bufA[i]).toBe(bufA[i + 1])
      expect(bufA[i + 1]).toBe(bufA[i + 2])
      // Alpha completely preserved
      expect(bufA[i + 3]).toBe(200)
      if (bufA[i] !== 128) {
        changedCount++
      }
    }
    expect(changedCount).toBeGreaterThan(w * h * 0.5)
  })
})

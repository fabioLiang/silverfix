import { describe, expect, it } from 'vitest'
import {
  boxBlurRGBA,
  computeAverageBrightness,
  computeRelativeLuminance,
  getAdaptiveBlurOverlay,
  isLightColor,
  parseHexColor,
} from '../../src/blur'

describe('BoxBlur & Brightness/Contrast Engine', () => {
  it('returns an independent unchanged copy when radius <= 0', () => {
    const src = new Uint8ClampedArray([
      10, 20, 30, 255,
      200, 150, 100, 255,
      50, 60, 70, 255,
      80, 90, 100, 255,
    ])
    const outZero = boxBlurRGBA(src, 2, 2, 0, 3)
    const outNeg = boxBlurRGBA(src, 2, 2, -5, 3)

    expect(outZero).toEqual(src)
    expect(outNeg).toEqual(src)
    expect(outZero).not.toBe(src)
    outZero[0] = 99
    expect(src[0]).toBe(10)
  })

  it('preserves uniform solid pixels without dark vignette edge artifacts', () => {
    const w = 16
    const h = 16
    const white = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < white.length; i += 4) {
      white[i] = 255
      white[i + 1] = 255
      white[i + 2] = 255
      white[i + 3] = 255
    }

    const blurred = boxBlurRGBA(white, w, h, 10, 3)
    for (let i = 0; i < blurred.length; i += 4) {
      expect(blurred[i]).toBe(255)
      expect(blurred[i + 1]).toBe(255)
      expect(blurred[i + 2]).toBe(255)
      expect(blurred[i + 3]).toBe(255)
    }

    // Even when radius > dimensions, clamped edge extension stays exact
    const tiny = new Uint8ClampedArray([
      120, 80, 40, 255,
      120, 80, 40, 255,
      120, 80, 40, 255,
      120, 80, 40, 255,
    ])
    const tinyBlurred = boxBlurRGBA(tiny, 2, 2, 12, 3)
    for (let i = 0; i < tinyBlurred.length; i += 4) {
      expect(tinyBlurred[i]).toBe(120)
      expect(tinyBlurred[i + 1]).toBe(80)
      expect(tinyBlurred[i + 2]).toBe(40)
      expect(tinyBlurred[i + 3]).toBe(255)
    }
  })

  it('smooths a sharp edge symmetrically across passes', () => {
    const w = 15
    const h = 15
    const data = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4
        const val = x < 7 ? 0 : 200
        data[idx] = val
        data[idx + 1] = val
        data[idx + 2] = val
        data[idx + 3] = 255
      }
    }

    const pass1 = boxBlurRGBA(data, w, h, 2, 1)
    const pass3 = boxBlurRGBA(data, w, h, 2, 3)

    const midRow = 7 * w * 4
    // Far left remains 0, far right remains 200, center transitions smoothly
    expect(pass3[midRow]).toBe(0)
    expect(pass3[midRow + (w - 1) * 4]).toBe(200)
    const centerVal1 = pass1[midRow + 6 * 4]
    const centerVal3 = pass3[midRow + 6 * 4]
    expect(centerVal1).toBeGreaterThan(0)
    expect(centerVal3).toBeGreaterThan(0)
    expect(centerVal3).toBeLessThan(200)
  })

  it('runs in O(W*H) time independent of large radius', () => {
    const w = 160
    const h = 160
    const data = new Uint8ClampedArray(w * h * 4).fill(140)

    const t0 = performance.now()
    boxBlurRGBA(data, w, h, 2, 3)
    const smallMs = performance.now() - t0

    const t1 = performance.now()
    boxBlurRGBA(data, w, h, 60, 3)
    const largeMs = performance.now() - t1

    // Even with 30x larger radius, runtime stays in the same order of magnitude
    expect(largeMs).toBeLessThan(Math.max(100, smallMs * 6))
  })

  it('computes mean RGB brightness accurately', () => {
    const data = new Uint8ClampedArray([
      0, 0, 0, 255,
      100, 150, 200, 255,
    ])
    // Pixel 0 mean = 0, Pixel 1 mean = 150 => total mean = 75
    expect(computeAverageBrightness(data, 2, 1)).toBeCloseTo(75, 5)
    expect(computeAverageBrightness(new Uint8ClampedArray(0), 0, 0)).toBe(0)
  })

  it('selects the 4-tier adaptive blur overlay', () => {
    expect(getAdaptiveBlurOverlay(0)).toBe('rgba(180, 180, 180, 0.2)')
    expect(getAdaptiveBlurOverlay(14.9)).toBe('rgba(180, 180, 180, 0.2)')
    expect(getAdaptiveBlurOverlay(15)).toBe('rgba(158, 158, 158, 0.2)')
    expect(getAdaptiveBlurOverlay(19.9)).toBe('rgba(158, 158, 158, 0.2)')
    expect(getAdaptiveBlurOverlay(20)).toBe('rgba(128, 128, 128, 0.2)')
    expect(getAdaptiveBlurOverlay(39.9)).toBe('rgba(128, 128, 128, 0.2)')
    expect(getAdaptiveBlurOverlay(40)).toBe('rgba(0, 0, 0, 0.2)')
    expect(getAdaptiveBlurOverlay(220)).toBe('rgba(0, 0, 0, 0.2)')
  })

  it('parses hex colors and computes BT.709 luminance & isLightColor', () => {
    expect(parseHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseHexColor('000')).toEqual({ r: 0, g: 0, b: 0 })
    expect(parseHexColor('#123456')).toEqual({ r: 0x12, g: 0x34, b: 0x56 })
    expect(parseHexColor('invalid')).toEqual({ r: 255, g: 255, b: 255 })

    expect(computeRelativeLuminance('#000000')).toBe(0)
    expect(computeRelativeLuminance('#ffffff')).toBe(1)
    expect(isLightColor('#ffffff')).toBe(true)
    expect(isLightColor('#999999')).toBe(true)
    expect(isLightColor('#808080')).toBe(false)
    expect(isLightColor('#121214')).toBe(false)
    expect(isLightColor('#00ff00')).toBe(true)
    expect(isLightColor('#0000ff')).toBe(false)
  })
})

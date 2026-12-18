import { describe, expect, it } from 'vitest'
import { BUILTIN_PRESETS, createDefaultFrameConfig } from '../../src/presets'
import { renderWatermark } from '../../src/render'
import type { CanvasFactory, CanvasLike, ExifData, ImageDrawable } from '../../src/types'

interface MockCanvasTelemetry {
  factory: CanvasFactory
  createdCanvases: Array<{ width: number; height: number }>
  drawTexts: Array<{ text: string; font: string; fillStyle: string }>
  gradientStops: string[]
  putImageDataCount: number
}

function createEditorialMockFactory(sampleRgba?: [number, number, number, number]): MockCanvasTelemetry {
  const createdCanvases: Array<{ width: number; height: number }> = []
  const drawTexts: Array<{ text: string; font: string; fillStyle: string }> = []
  const gradientStops: string[] = []
  let putImageDataCount = 0

  const factory: CanvasFactory = (width: number, height: number): CanvasLike => {
    createdCanvases.push({ width, height })
    const canvas = {
      width,
      height,
      getContext() {
        const ctx: Record<string, unknown> = {
          font: '12px sans-serif',
          fillStyle: '#000000',
          strokeStyle: '#000000',
          lineWidth: 1,
          shadowColor: 'transparent',
          shadowBlur: 0,
          shadowOffsetX: 0,
          shadowOffsetY: 0,
          textBaseline: 'alphabetic',
          textAlign: 'left',
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          save() {},
          restore() {},
          beginPath() {},
          closePath() {},
          moveTo() {},
          lineTo() {},
          quadraticCurveTo() {},
          arc() {},
          rect() {},
          clip() {},
          fill() {},
          stroke() {},
          fillRect() {},
          strokeRect() {},
          drawImage() {},
          createLinearGradient() {
            return {
              addColorStop(_offset: number, color: string) {
                gradientStops.push(color)
              },
            }
          },
          fillText(text: string) {
            drawTexts.push({
              text,
              font: String(this.font),
              fillStyle: String(this.fillStyle),
            })
          },
          measureText(text: string) {
            const pxMatch = String(this.font).match(/(\d+(?:\.\d+)?)px/)
            const px = pxMatch ? Number(pxMatch[1]) : 12
            return {
              width: text.length * px * 0.58,
              actualBoundingBoxAscent: px * 0.78,
              actualBoundingBoxDescent: px * 0.22,
            }
          },
          getImageData(_x: number, _y: number, w: number, h: number) {
            const data = new Uint8ClampedArray(w * h * 4)
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4
                if (sampleRgba) {
                  data[idx] = sampleRgba[0]
                  data[idx + 1] = sampleRgba[1]
                  data[idx + 2] = sampleRgba[2]
                  data[idx + 3] = sampleRgba[3]
                } else {
                  // Deterministic 3-color vertical bands for MMCQ extraction
                  const band = Math.floor((x / Math.max(1, w)) * 3)
                  if (band === 0) {
                    data[idx] = 28
                    data[idx + 1] = 64
                    data[idx + 2] = 148
                  } else if (band === 1) {
                    data[idx] = 212
                    data[idx + 1] = 84
                    data[idx + 2] = 52
                  } else {
                    data[idx] = 236
                    data[idx + 1] = 204
                    data[idx + 2] = 96
                  }
                  data[idx + 3] = 255
                }
              }
            }
            return { width: w, height: h, data }
          },
          putImageData() {
            putImageDataCount += 1
          },
        }
        return ctx
      },
      convertToBlob: async (opts?: { type?: string }) =>
        new Blob(['mock-editorial-image'], { type: opts?.type ?? 'image/jpeg' }),
    }
    return canvas as unknown as CanvasLike
  }

  return {
    factory,
    createdCanvases,
    drawTexts,
    gradientStops,
    get putImageDataCount() {
      return putImageDataCount
    },
  }
}

const SAMPLE_EXIF: ExifData = {
  Make: 'Leica',
  Model: 'LEICA Q3',
  LensModel: 'Summilux 28mm f/1.7',
  FocalLengthIn35mmFormat: '28',
  FNumber: '1.7',
  ExposureTime: '1/500',
  ISO: '100',
  DateTimeOriginal: '2026.12.18',
  Location: 'Tokyo, Japan',
}

const MOCK_LOGO = { width: 120, height: 60 } as unknown as ImageDrawable

describe('v2.0 Editorial Layout Engines, Palette Gradient, High-Quality Resampling & mainRect', () => {
  it('renders all 5 editorial layout modes and returns valid RenderResult, mainRect, and extractedPalette', async () => {
    const photo = { width: 1600, height: 1200 } as unknown as ImageDrawable

    const targetPresetIds = [
      'palette-circles-white',
      'palette-diamonds-dark',
      'color-walk-solid',
      'color-walk-stripes',
      'film-35mm-kodak',
      'polaroid-warm',
      'gallery-hairline-ivory',
      'liquid-glass-pill',
      'liquid-glass-corner',
      'liquid-glass-dark',
      'corner-minimal-bl',
      'corner-minimal-br',
    ]

    for (const id of targetPresetIds) {
      const preset = BUILTIN_PRESETS.find((p) => p.id === id)
      expect(preset).toBeDefined()
      if (!preset) continue

      const telemetry = createEditorialMockFactory()
      const res = await renderWatermark(photo, SAMPLE_EXIF, preset.config, {
        format: 'image/jpeg',
        quality: 92,
        canvasFactory: telemetry.factory,
        assetLoader: async () => MOCK_LOGO,
      })

      expect(res.blob.size).toBeGreaterThan(0)
      expect(res.width).toBeGreaterThan(0)
      expect(res.height).toBeGreaterThan(0)
      expect(res.originalWidth).toBe(1600)
      expect(res.originalHeight).toBe(1200)
      expect(res.clamped).toBe(false)

      // Every layout mode populates a valid mainRect inside the output canvas
      expect(res.mainRect).toBeDefined()
      if (res.mainRect) {
        expect(res.mainRect.x).toBeGreaterThanOrEqual(0)
        expect(res.mainRect.y).toBeGreaterThanOrEqual(0)
        expect(res.mainRect.width).toBeGreaterThan(0)
        expect(res.mainRect.height).toBeGreaterThan(0)
        expect(res.mainRect.x + res.mainRect.width).toBeLessThanOrEqual(res.width)
        expect(res.mainRect.y + res.mainRect.height).toBeLessThanOrEqual(res.height)
      }

      if (preset.config.layoutMode === 'palette-bar' || preset.config.layoutMode === 'color-walk') {
        expect(res.extractedPalette).toBeDefined()
        expect(res.extractedPalette!.length).toBeGreaterThanOrEqual(2)
      }

      if (preset.config.layoutMode === 'corner-minimal') {
        expect(res.width).toBe(1600)
        expect(res.height).toBe(1200)
        expect(res.mainRect).toEqual({ x: 0, y: 0, width: 1600, height: 1200, radiusPx: 0 })
      }
    }
  })

  it('populates mainRect for classic centered and split-bar modes and supports palette-gradient + grain', async () => {
    const photo = { width: 1500, height: 1000 } as unknown as ImageDrawable

    // 1. Classic split-bar
    const splitPreset = BUILTIN_PRESETS.find((p) => p.id === 'master-split-white')!
    const splitMock = createEditorialMockFactory()
    const splitRes = await renderWatermark(photo, SAMPLE_EXIF, splitPreset.config, {
      format: 'image/png',
      quality: 100,
      canvasFactory: splitMock.factory,
      assetLoader: async () => MOCK_LOGO,
    })
    expect(splitRes.mainRect).toEqual({ x: 0, y: 0, width: 1500, height: 1000, radiusPx: 0 })

    // 2. Centered palette-gradient + grain
    const gradPreset = BUILTIN_PRESETS.find((p) => p.id === 'palette-gradient-grain')!
    const gradMock = createEditorialMockFactory()
    const gradRes = await renderWatermark(photo, SAMPLE_EXIF, gradPreset.config, {
      format: 'image/jpeg',
      quality: 92,
      canvasFactory: gradMock.factory,
      assetLoader: async () => MOCK_LOGO,
    })

    expect(gradRes.extractedPalette).toBeDefined()
    expect(gradRes.extractedPalette!.length).toBeGreaterThanOrEqual(2)
    expect(gradMock.gradientStops.length).toBeGreaterThanOrEqual(2)
    expect(gradMock.putImageDataCount).toBeGreaterThan(0)
    expect(gradRes.mainRect).toBeDefined()
    expect(gradRes.mainRect!.radiusPx).toBeGreaterThan(0)
  })

  it('honors options.paletteOverride precedence in palette-bar, color-walk, and palette-gradient', async () => {
    const photo = { width: 1200, height: 900 } as unknown as ImageDrawable
    const override = ['#112233', '#445566', '#778899']

    for (const presetId of ['palette-circles-white', 'color-walk-stripes', 'palette-gradient-grain']) {
      const preset = BUILTIN_PRESETS.find((p) => p.id === presetId)!
      const mock = createEditorialMockFactory()
      const res = await renderWatermark(photo, SAMPLE_EXIF, preset.config, {
        format: 'image/jpeg',
        quality: 90,
        paletteOverride: override,
        canvasFactory: mock.factory,
        assetLoader: async () => null,
      })
      expect(res.extractedPalette).toEqual(override)
    }
  })

  it('enforces applyCanvasSafetyGuard clamping across editorial layouts', async () => {
    const hugePhoto = { width: 8000, height: 6000 } as unknown as ImageDrawable

    for (const presetId of [
      'palette-circles-white',
      'color-walk-solid',
      'film-35mm-kodak',
      'liquid-glass-pill',
      'corner-minimal-bl',
    ]) {
      const preset = BUILTIN_PRESETS.find((p) => p.id === presetId)!
      const mock = createEditorialMockFactory()
      const res = await renderWatermark(hugePhoto, SAMPLE_EXIF, preset.config, {
        format: 'image/jpeg',
        quality: 85,
        maxCanvasEdge: 2048,
        maxCanvasPixels: 4_000_000,
        canvasFactory: mock.factory,
        assetLoader: async () => null,
      })

      expect(res.clamped).toBe(true)
      expect(Math.max(res.width, res.height)).toBeLessThanOrEqual(2048)
      expect(res.width * res.height).toBeLessThanOrEqual(4_000_000)
      expect(res.mainRect).toBeDefined()
      expect(res.mainRect!.x + res.mainRect!.width).toBeLessThanOrEqual(res.width)
      expect(res.mainRect!.y + res.mainRect!.height).toBeLessThanOrEqual(res.height)
    }
  })

  it('performs progressive 0.5x half-stepping downsampling + USM when highQualityResize is enabled', async () => {
    // 4000x3000 photo clamped into <= 800px canvas triggers < 0.65x scale inside drawMainPhoto
    const largePhoto = { width: 4000, height: 3000 } as unknown as ImageDrawable
    const config = createDefaultFrameConfig()
    config.backgroundMode = 'solid'
    config.solidColor = '#ffffff'
    config.highQualityResize = true
    config.templates = []

    const mock = createEditorialMockFactory()
    const res = await renderWatermark(largePhoto, SAMPLE_EXIF, config, {
      format: 'image/jpeg',
      quality: 92,
      maxCanvasEdge: 800,
      canvasFactory: mock.factory,
      assetLoader: async () => null,
    })

    expect(res.clamped).toBe(true)
    // Half-stepping creates intermediate canvases (e.g. ~2000x1500, ~1000x750) plus USM buffer
    expect(mock.createdCanvases.some((c) => c.width === 2000 && c.height === 1500)).toBe(true)
    expect(mock.putImageDataCount).toBeGreaterThan(0)
  })

  it('applies dual CJK/Latin font switching inside editorial layout captions', async () => {
    const photo = { width: 1200, height: 900 } as unknown as ImageDrawable
    const preset = BUILTIN_PRESETS.find((p) => p.id === 'polaroid-warm')!
    const cfg = {
      ...preset.config,
      defaultCjkFont: 'Noto Serif SC',
    }
    const mock = createEditorialMockFactory()
    await renderWatermark(
      photo,
      { ...SAMPLE_EXIF, Model: '徕卡 Q3' },
      cfg,
      {
        format: 'image/jpeg',
        quality: 90,
        canvasFactory: mock.factory,
        assetLoader: async () => null,
      },
    )

    expect(mock.drawTexts.some((t) => t.text === '徕卡' && t.font.includes('"Noto Serif SC"'))).toBe(true)
    expect(mock.drawTexts.some((t) => t.text.includes('Q3') && !t.font.includes('"Noto Serif SC"'))).toBe(true)
  })
})

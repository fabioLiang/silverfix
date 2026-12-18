import { describe, expect, it } from 'vitest'
import { createDefaultFrameConfig } from '../../src/presets'
import {
  acquire2DContext,
  detectDisplayP3Support,
  renderWatermark,
  resolveCanvasColorSpace,
} from '../../src/render'
import type { CanvasFactory, CanvasLike, ImageDrawable } from '../../src/types'

function createColorSpaceMockFactory(options: {
  supportsP3: boolean
  hasAttributes?: boolean
  throwOnP3?: boolean
  nullOnP3?: boolean
}): {
  factory: CanvasFactory
  requestedContexts: Array<{ width: number; height: number; colorSpace?: string }>
} {
  const requestedContexts: Array<{ width: number; height: number; colorSpace?: string }> = []

  const factory: CanvasFactory = (width: number, height: number): CanvasLike => {
    const canvas = {
      width,
      height,
      getContext(_type: string, attrs?: { colorSpace?: string }) {
        requestedContexts.push({ width, height, colorSpace: attrs?.colorSpace })

        if (attrs?.colorSpace === 'display-p3') {
          if (options.throwOnP3) {
            throw new Error('colorSpace unsupported')
          }
          if (options.nullOnP3) {
            return null
          }
        }

        const reportedColorSpace =
          attrs?.colorSpace === 'display-p3' && options.supportsP3 ? 'display-p3' : 'srgb'

        const ctx: Record<string, unknown> = {
          font: '12px sans-serif',
          fillStyle: '#000000',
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
          rect() {},
          clip() {},
          fill() {},
          fillRect() {},
          drawImage() {},
          fillText() {},
          measureText(text: string) {
            return {
              width: text.length * 8,
              actualBoundingBoxAscent: 10,
              actualBoundingBoxDescent: 3,
            }
          },
          getImageData(_x: number, _y: number, w: number, h: number) {
            return {
              width: w,
              height: h,
              data: new Uint8ClampedArray(w * h * 4).fill(180),
            }
          },
          putImageData() {},
        }

        if (options.hasAttributes !== false) {
          ctx.getContextAttributes = () => ({ colorSpace: reportedColorSpace })
        }

        return ctx
      },
      convertToBlob: async (opts?: { type?: string }) =>
        new Blob(['mock-image'], { type: opts?.type ?? 'image/jpeg' }),
    }
    return canvas as unknown as CanvasLike
  }

  return { factory, requestedContexts }
}

describe('Display P3 Color-Space Pipeline', () => {
  it('detects Display P3 support safely on Node default runtime and custom canvas factories', () => {
    // Node runtime without DOM/OffscreenCanvas safely returns false and caches without throwing
    expect(detectDisplayP3Support()).toBe(false)
    expect(detectDisplayP3Support()).toBe(false)

    const p3Supported = createColorSpaceMockFactory({ supportsP3: true })
    expect(detectDisplayP3Support(p3Supported.factory)).toBe(true)

    const p3Ignored = createColorSpaceMockFactory({ supportsP3: false })
    expect(detectDisplayP3Support(p3Ignored.factory)).toBe(false)

    const noAttributes = createColorSpaceMockFactory({ supportsP3: true, hasAttributes: false })
    expect(detectDisplayP3Support(noAttributes.factory)).toBe(false)

    const throwing = createColorSpaceMockFactory({ supportsP3: false, throwOnP3: true })
    expect(detectDisplayP3Support(throwing.factory)).toBe(false)

    const nullReturning = createColorSpaceMockFactory({ supportsP3: false, nullOnP3: true })
    expect(detectDisplayP3Support(nullReturning.factory)).toBe(false)
  })

  it('resolves canvas colorSpace mode across auto, display-p3, and srgb', () => {
    const p3Mock = createColorSpaceMockFactory({ supportsP3: true })
    const srgbMock = createColorSpaceMockFactory({ supportsP3: false })

    expect(resolveCanvasColorSpace(undefined, p3Mock.factory)).toBe('srgb')
    expect(resolveCanvasColorSpace('srgb', p3Mock.factory)).toBe('srgb')
    expect(resolveCanvasColorSpace('auto', p3Mock.factory)).toBe('display-p3')
    expect(resolveCanvasColorSpace('display-p3', p3Mock.factory)).toBe('display-p3')

    expect(resolveCanvasColorSpace('auto', srgbMock.factory)).toBe('srgb')
    expect(resolveCanvasColorSpace('display-p3', srgbMock.factory)).toBe('srgb')
  })

  it('acquires 2D contexts with strict attribute verification and sRGB fallback', () => {
    const p3Mock = createColorSpaceMockFactory({ supportsP3: true })
    const p3Acquired = acquire2DContext(p3Mock.factory(10, 10), 'display-p3')
    expect(p3Acquired.colorSpace).toBe('display-p3')

    // Mock without getContextAttributes must NOT falsely claim display-p3
    const noAttrMock = createColorSpaceMockFactory({ supportsP3: true, hasAttributes: false })
    const noAttrAcquired = acquire2DContext(noAttrMock.factory(10, 10), 'display-p3')
    expect(noAttrAcquired.colorSpace).toBe('srgb')

    // Falls back to plain getContext('2d') if options call throws or returns null
    const throwMock = createColorSpaceMockFactory({ supportsP3: false, throwOnP3: true })
    expect(acquire2DContext(throwMock.factory(10, 10), 'display-p3').colorSpace).toBe('srgb')

    const nullMock = createColorSpaceMockFactory({ supportsP3: false, nullOnP3: true })
    expect(acquire2DContext(nullMock.factory(10, 10), 'display-p3').colorSpace).toBe('srgb')

    const deadCanvas = {
      width: 10,
      height: 10,
      getContext: () => null,
    } as unknown as CanvasLike
    expect(() => acquire2DContext(deadCanvas, 'display-p3')).toThrow()
  })

  it('propagates resolved colorSpace through renderWatermark for both centered and split-bar modes', async () => {
    const mockPhoto = { width: 2000, height: 1500 } as unknown as ImageDrawable
    const mockExif = { Make: 'Sony', Model: 'ILCE-7M4', FNumber: '1.8', ISO: '100' }

    // 1. Centered with Display P3 support
    const p3Centered = createColorSpaceMockFactory({ supportsP3: true })
    const centeredConfig = createDefaultFrameConfig()
    const centeredP3Result = await renderWatermark(mockPhoto, mockExif, centeredConfig, {
      format: 'image/jpeg',
      quality: 92,
      maxPreviewEdge: 800,
      colorSpace: 'auto',
      canvasFactory: p3Centered.factory,
      assetLoader: async () => null,
    })
    expect(centeredP3Result.colorSpace).toBe('display-p3')
    expect(p3Centered.requestedContexts.every((c) => c.colorSpace === 'display-p3')).toBe(true)

    // 2. Centered explicitly forced to sRGB on a P3-capable factory
    const srgbForced = createColorSpaceMockFactory({ supportsP3: true })
    const centeredSrgbResult = await renderWatermark(mockPhoto, mockExif, centeredConfig, {
      format: 'image/jpeg',
      quality: 92,
      colorSpace: 'srgb',
      canvasFactory: srgbForced.factory,
      assetLoader: async () => null,
    })
    expect(centeredSrgbResult.colorSpace).toBe('srgb')
    expect(srgbForced.requestedContexts.every((c) => c.colorSpace === undefined)).toBe(true)

    // 3. Split-bar with Display P3 request on unsupported runtime falls back to sRGB
    const srgbFallback = createColorSpaceMockFactory({ supportsP3: false })
    const splitConfig = createDefaultFrameConfig()
    splitConfig.layoutMode = 'split-bar'
    splitConfig.backgroundMode = 'solid'
    splitConfig.mainImageWidthRate = 100
    splitConfig.radiusEnabled = false
    splitConfig.shadowEnabled = false
    const splitFallbackResult = await renderWatermark(mockPhoto, mockExif, splitConfig, {
      format: 'image/png',
      quality: 100,
      colorSpace: 'display-p3',
      canvasFactory: srgbFallback.factory,
      assetLoader: async () => null,
    })
    expect(splitFallbackResult.colorSpace).toBe('srgb')

    // 4. Split-bar with Display P3 support
    const p3Split = createColorSpaceMockFactory({ supportsP3: true })
    const splitP3Result = await renderWatermark(mockPhoto, mockExif, splitConfig, {
      format: 'image/png',
      quality: 100,
      colorSpace: 'display-p3',
      canvasFactory: p3Split.factory,
      assetLoader: async () => null,
    })
    expect(splitP3Result.colorSpace).toBe('display-p3')
  })
})

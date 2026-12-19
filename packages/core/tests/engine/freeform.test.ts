import { describe, expect, it } from 'vitest'
import { computeFreeformLayout } from '../../src/layout'
import { BUILTIN_PRESETS, createDefaultFrameConfig } from '../../src/presets'
import { renderFreeformLayers, renderWatermark } from '../../src/render'
import type {
  Canvas2DContextLike,
  CanvasFactory,
  CanvasLike,
  FreeformLayer,
  ImageDrawable,
} from '../../src/types'

interface RecordedTranslate {
  x: number
  y: number
}

function createFreeformMockFactory() {
  const translates: RecordedTranslate[] = []
  const rotations: number[] = []
  const texts: string[] = []
  const drawImages: Array<{ x: number; y: number; w: number; h: number }> = []
  const fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> = []

  const makeCtx = () => {
    const ctx: Record<string, unknown> = {
      font: '12px sans-serif',
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      globalAlpha: 1,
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
      translate(x: number, y: number) {
        translates.push({ x, y })
      },
      rotate(rad: number) {
        rotations.push(rad)
      },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      rect() {},
      clip() {},
      fill() {},
      stroke() {},
      fillRect(x: number, y: number, w: number, h: number) {
        fillRects.push({ x, y, w, h, fillStyle: String(this.fillStyle) })
      },
      strokeRect() {},
      drawImage(_src: unknown, x: number, y: number, w: number, h: number) {
        drawImages.push({ x, y, w, h })
      },
      fillText(text: string) {
        texts.push(text)
      },
      measureText(text: string) {
        const pxMatch = String(this.font).match(/(\d+(?:\.\d+)?)px/)
        const px = pxMatch ? Number(pxMatch[1]) : 12
        return { width: text.length * px * 0.56 }
      },
      getImageData(_x: number, _y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4)
        for (let i = 0; i < data.length; i += 4) {
          data[i] = 40
          data[i + 1] = 100
          data[i + 2] = 180
          data[i + 3] = 255
        }
        return { width: w, height: h, data }
      },
      putImageData() {},
    }
    return ctx
  }

  const factory: CanvasFactory = (width, height) =>
    ({
      width,
      height,
      getContext: () => makeCtx(),
      convertToBlob: async () => new Blob(['freeform'], { type: 'image/jpeg' }),
    }) as unknown as CanvasLike

  return {
    factory,
    makeCtx: () => makeCtx() as unknown as Canvas2DContextLike,
    translates,
    rotations,
    texts,
    drawImages,
    fillRects,
  }
}

describe('Freeform Canvas Layout & Layer Renderer', () => {
  it('computes freeform layout padding and respects Canvas safety guard', () => {
    const cfg = createDefaultFrameConfig()
    cfg.layoutMode = 'freeform'
    cfg.freeform = { backgroundPaddingPercent: 10, layers: [] }

    const layout = computeFreeformLayout({ width: 1000, height: 800 }, cfg)
    expect(layout.paddingPx).toBe(80) // 10% of shortEdge (800)
    expect(layout.canvasWidth).toBe(1160)
    expect(layout.canvasHeight).toBe(960)
    expect(layout.mainX).toBe(80)
    expect(layout.mainY).toBe(80)
    expect(layout.mainWidth).toBe(1000)
    expect(layout.mainHeight).toBe(800)
    expect(layout.clamped).toBe(false)

    // Clamped proportionally when exceeding maxEdge
    const clamped = computeFreeformLayout({ width: 4000, height: 3000 }, cfg, { maxEdge: 2000 })
    expect(clamped.clamped).toBe(true)
    expect(Math.max(clamped.canvasWidth, clamped.canvasHeight)).toBeLessThanOrEqual(2000)
  })

  it('renders all 4 layer kinds with exact proportional coordinates across resolutions', async () => {
    const layers: FreeformLayer[] = [
      {
        id: 'l-text',
        kind: 'text',
        xPercent: 50,
        yPercent: 90,
        scale: 1,
        opacity: 0.9,
        rotationDeg: 5,
        template: '{Model} ISO{ISO}',
      },
      {
        id: 'l-logo',
        kind: 'brand-logo',
        xPercent: 15,
        yPercent: 10,
        scale: 1,
        opacity: 0.9,
      },
      {
        id: 'l-palette',
        kind: 'palette-strip',
        xPercent: 75,
        yPercent: 90,
        scale: 1,
        opacity: 0.85,
      },
      {
        id: 'l-seal',
        kind: 'seal',
        xPercent: 90,
        yPercent: 85,
        scale: 0.9,
        opacity: 0.92,
        sealText: '银盐',
        sealStyle: 'zhuwen',
      },
    ]

    const cfg = createDefaultFrameConfig()
    const logoDrawable = { width: 120, height: 40 } as unknown as ImageDrawable
    const swatches = [
      { hex: '#1c4094', r: 28, g: 64, b: 148, area: 0.5, luminance: 0.19 },
      { hex: '#d45434', r: 212, g: 84, b: 52, area: 0.5, luminance: 0.38 },
    ]

    // Render at preview (1000x800) and export (4000x3200 = 4x)
    const mockPreview = createFreeformMockFactory()
    const countPreview = await renderFreeformLayers({
      ctx: mockPreview.makeCtx(),
      canvasWidth: 1000,
      canvasHeight: 800,
      layers,
      exif: { Make: 'Canon', Model: 'EOS R5', ISO: '400' },
      config: cfg,
      isDarkBg: false,
      brandInfo: {
        key: 'canon',
        displayName: 'Canon',
        darkLogoPath: 'logos/canon-dark.svg',
        lightLogoPath: 'logos/canon-light.svg',
        aliases: ['canon'],
      },
      swatches,
      assetLoader: async () => logoDrawable,
    })

    const mockExport = createFreeformMockFactory()
    const countExport = await renderFreeformLayers({
      ctx: mockExport.makeCtx(),
      canvasWidth: 4000,
      canvasHeight: 3200,
      layers,
      exif: { Make: 'Canon', Model: 'EOS R5', ISO: '400' },
      config: cfg,
      isDarkBg: false,
      brandInfo: {
        key: 'canon',
        displayName: 'Canon',
        darkLogoPath: 'logos/canon-dark.svg',
        lightLogoPath: 'logos/canon-light.svg',
        aliases: ['canon'],
      },
      swatches,
      assetLoader: async () => logoDrawable,
    })

    expect(countPreview).toBe(4)
    expect(countExport).toBe(4)
    expect(mockPreview.rotations.length).toBe(1)
    expect(mockPreview.rotations[0]).toBeCloseTo((5 * Math.PI) / 180, 5)

    // Verify exact 4x proportional alignment for every layer center
    expect(mockPreview.translates).toHaveLength(4)
    expect(mockExport.translates).toHaveLength(4)
    for (let i = 0; i < 4; i++) {
      expect(mockExport.translates[i].x).toBeCloseTo(mockPreview.translates[i].x * 4, 2)
      expect(mockExport.translates[i].y).toBeCloseTo(mockPreview.translates[i].y * 4, 2)
    }

    expect(mockPreview.texts.some((t) => t.includes('EOS R5'))).toBe(true)
    expect(mockPreview.texts).toContain('银')
    expect(mockPreview.texts).toContain('盐')
  })

  it('renders both built-in v3 freeform presets end-to-end through renderWatermark', async () => {
    const freeformPresets = BUILTIN_PRESETS.filter((p) => p.config.layoutMode === 'freeform')
    expect(freeformPresets).toHaveLength(2)

    const source = { width: 800, height: 600 } as unknown as ImageDrawable
    const logoDrawable = { width: 100, height: 32 } as unknown as ImageDrawable

    for (const preset of freeformPresets) {
      const mock = createFreeformMockFactory()
      const result = await renderWatermark(
        source,
        {
          Make: 'Leica',
          Model: 'Leica Q3',
          FocalLengthIn35mmFormat: '28',
          FNumber: '2',
          ExposureTime: '1/250',
          ISO: '100',
        },
        preset.config,
        {
          format: 'image/jpeg',
          quality: 90,
          canvasFactory: mock.factory,
          assetLoader: async () => logoDrawable,
        },
      )
      expect(result.width).toBeGreaterThan(800)
      expect(result.height).toBeGreaterThan(600)
      expect(result.mainRect).toBeDefined()
    }
  })
})

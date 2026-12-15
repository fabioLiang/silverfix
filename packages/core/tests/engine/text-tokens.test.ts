import { describe, expect, it } from 'vitest'
import { BRAND_REGISTRY } from '../../src/exif'
import { createDefaultFrameConfig } from '../../src/presets'
import {
  measureAndRenderLine,
  renderWatermark,
  resolveTemplateSlots,
} from '../../src/render'
import type { CanvasFactory, CanvasLike, ImageDrawable } from '../../src/types'

function createMockCanvasFactory(): {
  factory: CanvasFactory
  recordedFillText: string[]
  recordedClipCalls: number[]
} {
  const recordedFillText: string[] = []
  const recordedClipCalls: number[] = []

  const factory: CanvasFactory = (width: number, height: number): CanvasLike => {
    const canvasObj = {
      width,
      height,
      getContext: () => ({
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
        clip() {
          recordedClipCalls.push(1)
        },
        fill() {},
        fillRect() {},
        drawImage() {},
        fillText(text: string) {
          recordedFillText.push(text)
        },
        measureText(text: string) {
          const pxMatch = String(this.font).match(/(\d+(?:\.\d+)?)px/)
          const px = pxMatch ? Number(pxMatch[1]) : 12
          return {
            width: text.length * px * 0.55,
            actualBoundingBoxAscent: px * 0.8,
            actualBoundingBoxDescent: px * 0.2,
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
      }),
      convertToBlob: async (opts?: { type?: string }) =>
        new Blob(['mock-image'], { type: opts?.type ?? 'image/jpeg' }),
    }
    return canvasObj as unknown as CanvasLike
  }

  return { factory, recordedFillText, recordedClipCalls }
}

describe('Template Token Slots & Compositor Rendering', () => {
  it('auto-maps Make to dark/light SVG logos and deduplicates Canon/Fujifilm leading brand in Model', () => {
    const config = createDefaultFrameConfig()
    const lineFont = config.templates[0].font

    const lightSlots = resolveTemplateSlots(
      '{Make} {Model}',
      lineFont,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    expect(lightSlots).toEqual([
      { type: 'image', imageUrl: 'logos/canon-dark.svg', font: lineFont },
      { type: 'text', text: 'EOS R5', font: lineFont },
    ])

    const darkSlots = resolveTemplateSlots(
      '{Make} {Model}',
      lineFont,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      true,
      BRAND_REGISTRY.canon,
    )
    expect(darkSlots).toEqual([
      { type: 'image', imageUrl: 'logos/canon-light.svg', font: lineFont },
      { type: 'text', text: 'EOS R5', font: lineFont },
    ])

    // Without {Make} in template line, full Model stays intact
    const modelOnlySlots = resolveTemplateSlots(
      '{Model}',
      lineFont,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    expect(modelOnlySlots).toEqual([{ type: 'text', text: 'Canon EOS R5', font: lineFont }])

    // Already-normalized EOS R5 must NOT strip 'EOS' as a brand alias
    const preNormalizedSlots = resolveTemplateSlots(
      '{Make} {Model}',
      lineFont,
      { Make: 'Canon', Model: 'EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    expect(preNormalizedSlots).toEqual([
      { type: 'image', imageUrl: 'logos/canon-dark.svg', font: lineFont },
      { type: 'text', text: 'EOS R5', font: lineFont },
    ])
  })

  it('respects fieldOverrides visibility, text override, forceOverride, and customFields by key or label', () => {
    const config = createDefaultFrameConfig()
    const lineFont = config.templates[0].font

    // Force text override on Make disables brand SVG auto-mapping
    config.fieldOverrides.Make = {
      ...config.fieldOverrides.Make,
      enabled: true,
      forceOverride: true,
      type: 'text',
      value: 'CANON',
    }
    const textOverrideSlots = resolveTemplateSlots(
      '{Make} {Model}',
      lineFont,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    expect(textOverrideSlots).toEqual([{ type: 'text', text: 'CANON EOS R5', font: lineFont }])

    // Hidden field drops cleanly along with dangling prefix
    config.fieldOverrides.FNumber.visible = false
    const hiddenSlots = resolveTemplateSlots(
      '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      config.templates[1].font,
      { FocalLengthIn35mmFormat: '35', FNumber: '1.8', ExposureTime: '1/250', ISO: '400' },
      config,
      false,
      null,
    )
    expect(hiddenSlots).toEqual([
      { type: 'text', text: '35mm 1/250s ISO400', font: config.templates[1].font },
    ])

    // Custom fields resolve by key or label
    config.customFields.push({
      key: 'photographer',
      label: 'Author',
      visible: true,
      enabled: true,
      forceOverride: false,
      type: 'text',
      value: 'SilverFix Studio',
    })
    const customSlots = resolveTemplateSlots(
      '{Author} · {photographer}',
      lineFont,
      {},
      config,
      false,
      null,
    )
    expect(customSlots).toEqual([
      { type: 'text', text: 'SilverFix Studio · SilverFix Studio', font: lineFont },
    ])
  })

  it('collapses empty lines when all placeholders resolve empty and applies caseTransform', () => {
    const config = createDefaultFrameConfig()
    const upperFont = { ...config.templates[1].font, caseTransform: 'uppercase' as const }

    const emptyLine = resolveTemplateSlots(
      '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      upperFont,
      {},
      config,
      false,
      null,
    )
    expect(emptyLine).toEqual([])

    const staticOnly = resolveTemplateSlots('Shot on SilverFix', upperFont, {}, config, false, null)
    expect(staticOnly).toEqual([{ type: 'text', text: 'SHOT ON SILVERFIX', font: upperFont }])
  })

  it('measures/renders inline logo lines and executes centered & split-bar compositor passes', async () => {
    const { factory, recordedFillText, recordedClipCalls } = createMockCanvasFactory()
    const config = createDefaultFrameConfig()
    const mockLogo = { width: 120, height: 32 } as unknown as ImageDrawable
    const mockPhoto = { width: 3200, height: 2400 } as unknown as ImageDrawable
    const mockLoader = async () => mockLogo

    const slots = resolveTemplateSlots(
      '{Make} {Model}',
      config.templates[0].font,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    const renderedLine = await measureAndRenderLine(
      slots,
      config.templates[0],
      1000,
      config,
      false,
      factory,
      mockLoader,
    )
    expect(renderedLine).not.toBeNull()
    expect(renderedLine!.width).toBeGreaterThan(0)
    expect(renderedLine!.height).toBeGreaterThan(0)

    const centeredResult = await renderWatermark(
      mockPhoto,
      {
        Make: 'Canon',
        Model: 'Canon EOS R5',
        FocalLengthIn35mmFormat: '35',
        FNumber: '1.4',
        ExposureTime: '1/500',
        ISO: '100',
      },
      config,
      {
        format: 'image/jpeg',
        quality: 92,
        maxPreviewEdge: 800,
        canvasFactory: factory,
        assetLoader: mockLoader,
      },
    )

    expect(centeredResult.originalWidth).toBe(3200)
    expect(centeredResult.originalHeight).toBe(2400)
    expect(centeredResult.width).toBeLessThan(1200)
    expect(centeredResult.blob.type).toBe('image/jpeg')
    expect(recordedClipCalls.length).toBeGreaterThan(0)
    expect(recordedFillText).toContain('EOS R5')
    expect(recordedFillText).toContain('35mm f/1.4 1/500s ISO100')

    // Split-bar render pass
    config.layoutMode = 'split-bar'
    config.backgroundMode = 'solid'
    config.solidColor = '#ffffff'
    config.mainImageWidthRate = 100
    config.radiusEnabled = false
    config.shadowEnabled = false

    const splitResult = await renderWatermark(
      mockPhoto,
      {
        Make: 'Leica',
        Model: 'Leica Q3',
        DateTimeOriginal: '2026/05/01 18:30:00',
        FocalLengthIn35mmFormat: '28',
        FNumber: '1.7',
        ExposureTime: '1/250',
        ISO: '200',
        LensModel: 'SUMMILUX 1:1.7/28 ASPH.',
      },
      config,
      {
        format: 'image/png',
        quality: 100,
        maxPreviewEdge: 800,
        canvasFactory: factory,
        assetLoader: mockLoader,
      },
    )
    expect(splitResult.blob.type).toBe('image/png')
    expect(splitResult.height).toBeGreaterThan(splitResult.width * 0.75)

    // Narrow portrait split-bar collision auto-scaling
    const narrowPortrait = { width: 420, height: 900 } as unknown as ImageDrawable
    const narrowResult = await renderWatermark(
      narrowPortrait,
      {
        Make: 'Hasselblad',
        Model: 'Hasselblad X2D 100C Medium Format',
        DateTimeOriginal: '2026/05/01 18:30:00',
        FocalLengthIn35mmFormat: '43',
        FNumber: '2.5',
        ExposureTime: '1/125',
        ISO: '64',
        LensModel: 'XCD 2,5/55V Lens Very Long Subtitle',
      },
      config,
      {
        format: 'image/jpeg',
        quality: 90,
        canvasFactory: factory,
        assetLoader: mockLoader,
      },
    )
    const expectedBarH = Math.max(48, Math.round(420 * (config.splitBar.barHeightPercent / 100)))
    expect(narrowResult.width).toBe(420)
    expect(narrowResult.height).toBe(900 + expectedBarH)
  })

  it('handles Make hidden without stripping Model prefix and respects forceOverride=false fallback', () => {
    const config = createDefaultFrameConfig()
    const font = config.templates[0].font

    config.fieldOverrides.Make.visible = false
    const hiddenMakeSlots = resolveTemplateSlots(
      '{Make} {Model}',
      font,
      { Make: 'Canon', Model: 'Canon EOS R5' },
      config,
      false,
      BRAND_REGISTRY.canon,
    )
    expect(hiddenMakeSlots).toEqual([{ type: 'text', text: 'Canon EOS R5', font }])

    // forceOverride=false uses override value only when EXIF value is missing
    config.fieldOverrides.LensModel = {
      ...config.fieldOverrides.LensModel,
      enabled: true,
      forceOverride: false,
      value: 'Fallback 50mm',
    }
    const withExif = resolveTemplateSlots(
      '{LensModel}',
      font,
      { LensModel: 'RF 50mm F1.2L' },
      config,
      false,
      null,
    )
    expect(withExif).toEqual([{ type: 'text', text: 'RF 50mm F1.2L', font }])

    const withoutExif = resolveTemplateSlots('{LensModel}', font, {}, config, false, null)
    expect(withoutExif).toEqual([{ type: 'text', text: 'Fallback 50mm', font }])
  })

  it('honors fieldOverrides.Make custom image and visible=false in split-bar mode', async () => {
    const { factory } = createMockCanvasFactory()
    const config = createDefaultFrameConfig()
    config.layoutMode = 'split-bar'
    config.backgroundMode = 'solid'
    config.solidColor = '#ffffff'
    config.mainImageWidthRate = 100
    config.radiusEnabled = false
    config.shadowEnabled = false

    const requestedUrls: string[] = []
    const trackingLoader = async (url: string) => {
      requestedUrls.push(url)
      return { width: 120, height: 40 } as unknown as ImageDrawable
    }
    const mockPhoto = { width: 1600, height: 1200 } as unknown as ImageDrawable

    // 1. Custom logo URL on Make overrides default brand logo
    config.fieldOverrides.Make = {
      ...config.fieldOverrides.Make,
      enabled: true,
      forceOverride: true,
      type: 'image',
      value: 'data:image/png;base64,CUSTOM',
      darkImageUrl: 'data:image/png;base64,CUSTOM',
      lightImageUrl: 'data:image/png;base64,CUSTOM',
    }
    await renderWatermark(
      mockPhoto,
      { Make: 'Sony', Model: 'ILCE-7M4' },
      config,
      { format: 'image/jpeg', quality: 90, canvasFactory: factory, assetLoader: trackingLoader },
    )
    expect(requestedUrls).toContain('data:image/png;base64,CUSTOM')
    expect(requestedUrls).not.toContain('logos/sony-dark.svg')

    // 2. visible=false hides brand logo completely in split-bar
    requestedUrls.length = 0
    config.fieldOverrides.Make = {
      ...config.fieldOverrides.Make,
      visible: false,
    }
    await renderWatermark(
      mockPhoto,
      { Make: 'Sony', Model: 'ILCE-7M4' },
      config,
      { format: 'image/jpeg', quality: 90, canvasFactory: factory, assetLoader: trackingLoader },
    )
    expect(requestedUrls).toEqual([])
  })
})


import { describe, expect, it } from 'vitest'
import { createDefaultFrameConfig } from '../../src/presets'
import {
  buildCanvasFont,
  buildScriptCanvasFont,
  measureAndRenderLine,
  renderWatermark,
  resolveTemplateSlots,
  splitTextByScript,
} from '../../src/render'
import type { CanvasFactory, CanvasLike, FontStyle, ImageDrawable } from '../../src/types'

interface RecordedDrawCall {
  text: string
  font: string
  x: number
}

function createTrackingCanvasFactory(): {
  factory: CanvasFactory
  drawCalls: RecordedDrawCall[]
} {
  const drawCalls: RecordedDrawCall[] = []

  const factory: CanvasFactory = (width: number, height: number): CanvasLike => {
    const canvas = {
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
        clip() {},
        fill() {},
        fillRect() {},
        drawImage() {},
        fillText(text: string, x: number) {
          drawCalls.push({ text, font: String(this.font), x })
        },
        measureText(text: string) {
          const pxMatch = String(this.font).match(/(\d+(?:\.\d+)?)px/)
          const px = pxMatch ? Number(pxMatch[1]) : 12
          return {
            width: text.length * px * 0.6,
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
    return canvas as unknown as CanvasLike
  }

  return { factory, drawCalls }
}

describe('Dual CJK/Latin Script Splitting & Font Stack', () => {
  it('splits mixed CJK and Latin text cleanly according to whitespace context', () => {
    expect(splitTextByScript('')).toEqual([])
    expect(splitTextByScript('索尼 α7M4')).toEqual([
      { text: '索尼', script: 'cjk' },
      { text: ' α7M4', script: 'latin' },
    ])
    expect(splitTextByScript('北京 故宫')).toEqual([{ text: '北京 故宫', script: 'cjk' }])
    expect(splitTextByScript('2026年 12月')).toEqual([
      { text: '2026', script: 'latin' },
      { text: '年', script: 'cjk' },
      { text: ' 12', script: 'latin' },
      { text: '月', script: 'cjk' },
    ])
    expect(splitTextByScript('  富士  ')).toEqual([
      { text: '  ', script: 'latin' },
      { text: '富士', script: 'cjk' },
      { text: '  ', script: 'latin' },
    ])
    expect(splitTextByScript('日本語テスト 123 한국어')).toEqual([
      { text: '日本語テスト', script: 'cjk' },
      { text: ' 123 ', script: 'latin' },
      { text: '한국어', script: 'cjk' },
    ])
  })

  it('builds script-specific Canvas font stacks with quoting and fallback deduplication', () => {
    const baseFont: FontStyle = {
      fontFamily: "'IBM Plex Sans', sans-serif",
      cjkFontFamily: 'Noto Serif SC',
      sizePercent: 3,
      bold: true,
      italic: false,
      color: '#ffffff',
      caseTransform: 'default',
    }

    expect(buildScriptCanvasFont(baseFont, 24, 'latin')).toBe(buildCanvasFont(baseFont, 24))
    expect(buildScriptCanvasFont(baseFont, 24, 'cjk')).toBe(
      `bold 24px "Noto Serif SC", 'IBM Plex Sans', sans-serif`,
    )

    const fallbackToDefaultCjk: FontStyle = { ...baseFont, cjkFontFamily: undefined }
    expect(buildScriptCanvasFont(fallbackToDefaultCjk, 20, 'cjk', 'sans-serif', 'Source Han Sans SC')).toBe(
      `bold 20px "Source Han Sans SC", 'IBM Plex Sans', sans-serif`,
    )

    const noCjkFont: FontStyle = { ...baseFont, cjkFontFamily: '   ' }
    expect(buildScriptCanvasFont(noCjkFont, 20, 'cjk', 'sans-serif', '')).toBe(
      buildCanvasFont(noCjkFont, 20, 'sans-serif'),
    )

    const genericBoth: FontStyle = {
      ...baseFont,
      fontFamily: 'sans-serif',
      cjkFontFamily: 'sans-serif',
    }
    expect(buildScriptCanvasFont(genericBoth, 18, 'cjk')).toBe('bold 18px sans-serif')

    const leadingGenericInCjk: FontStyle = {
      ...baseFont,
      fontFamily: "'IBM Plex Sans', sans-serif",
      cjkFontFamily: 'sans-serif, Noto Sans SC',
    }
    expect(buildScriptCanvasFont(leadingGenericInCjk, 18, 'cjk')).toBe(
      `bold 18px "Noto Sans SC", 'IBM Plex Sans', sans-serif`,
    )
  })

  it('switches ctx.font between CJK and Latin runs in measureAndRenderLine when CJK override is active', async () => {
    const { factory, drawCalls } = createTrackingCanvasFactory()
    const config = createDefaultFrameConfig()
    config.defaultCjkFont = 'Noto Serif SC'

    const line = {
      ...config.templates[0],
      template: '{Model}',
      font: {
        ...config.templates[0].font,
        fontFamily: "'IBM Plex Sans', sans-serif",
        cjkFontFamily: 'PingFang SC',
      },
    }

    const slots = resolveTemplateSlots('{Model}', line.font, { Model: '索尼 α7M4' }, config, true, null)
    const result = await measureAndRenderLine(slots, line, 1000, config, true, factory, async () => null)

    expect(result).not.toBeNull()
    expect(drawCalls).toHaveLength(2)
    expect(drawCalls[0].text).toBe('索尼')
    expect(drawCalls[0].font).toContain('"PingFang SC"')
    expect(drawCalls[1].text).toBe(' α7M4')
    expect(drawCalls[1].font).not.toContain('PingFang SC')
    expect(drawCalls[1].font).toContain("'IBM Plex Sans'")
    expect(drawCalls[1].x).toBeGreaterThan(drawCalls[0].x)
  })

  it('preserves single-call fillText behavior when no CJK font override is configured', async () => {
    const { factory, drawCalls } = createTrackingCanvasFactory()
    const config = createDefaultFrameConfig()
    const line = { ...config.templates[0], template: '{Model}' }
    const slots = resolveTemplateSlots('{Model}', line.font, { Model: '索尼 α7M4' }, config, true, null)

    await measureAndRenderLine(slots, line, 1000, config, true, factory, async () => null)
    expect(drawCalls).toHaveLength(1)
    expect(drawCalls[0].text).toBe('索尼 α7M4')
  })

  it('applies defaultCjkFont script switching inside Split-Bar rendering', async () => {
    const { factory, drawCalls } = createTrackingCanvasFactory()
    const config = createDefaultFrameConfig()
    config.layoutMode = 'split-bar'
    config.backgroundMode = 'solid'
    config.solidColor = '#ffffff'
    config.mainImageWidthRate = 100
    config.radiusEnabled = false
    config.shadowEnabled = false
    config.defaultCjkFont = 'Noto Sans SC'
    config.splitBar.showBrandLogo = false
    config.splitBar.leftPrimaryTemplate = '{Model}'
    config.splitBar.leftSecondaryTemplate = '{DateTimeOriginal}'
    config.splitBar.rightPrimaryTemplate = ''
    config.splitBar.rightSecondaryTemplate = ''

    const mockPhoto = { width: 1600, height: 1200 } as unknown as ImageDrawable
    await renderWatermark(
      mockPhoto,
      {
        Model: '索尼 α7M4',
        DateTimeOriginal: '2026年 12月',
      },
      config,
      {
        format: 'image/jpeg',
        quality: 90,
        canvasFactory: factory,
        assetLoader: async () => null,
      },
    )

    const cjkCalls = drawCalls.filter((c) => c.font.includes('"Noto Sans SC"'))
    const latinCalls = drawCalls.filter((c) => !c.font.includes('"Noto Sans SC"'))
    expect(cjkCalls.map((c) => c.text)).toEqual(['索尼', '年', '月'])
    expect(latinCalls.map((c) => c.text)).toEqual([' α7M4', '2026', ' 12'])
  })
})

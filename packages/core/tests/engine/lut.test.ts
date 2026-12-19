import { describe, expect, it } from 'vitest'
import {
  BUILTIN_LUTS,
  applyLutToRgbaData,
  getBuiltinLut,
  parseCubeLut,
  sampleLut3D,
} from '../../src/color'
import { createDefaultFrameConfig } from '../../src/presets'
import { renderWatermark } from '../../src/render'
import type { CanvasFactory, CanvasLike, ImageDrawable } from '../../src/types'

function buildIdentityCubeText(size = 3, domainMin = [0, 0, 0], domainMax = [1, 1, 1]): string {
  const lines: string[] = [
    '# SilverFix test identity LUT',
    'TITLE "Identity Test"',
    `LUT_3D_SIZE ${size}`,
    `DOMAIN_MIN ${domainMin.join(' ')}`,
    `DOMAIN_MAX ${domainMax.join(' ')}`,
    '',
  ]
  const denom = size - 1
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lines.push(`${(r / denom).toFixed(6)} ${(g / denom).toFixed(6)} ${(b / denom).toFixed(6)}`)
      }
    }
  }
  return lines.join('\n')
}

describe('3D LUT Engine (.cube parser, trilinear sampler, built-in film LUTs)', () => {
  it('parses identity .cube LUT with comments, TITLE, and DOMAIN_MIN/MAX cleanly', () => {
    const cubeText = buildIdentityCubeText(3, [0, 0, 0], [1, 1, 1])
    const lut = parseCubeLut(cubeText)

    expect(lut.title).toBe('Identity Test')
    expect(lut.size).toBe(3)
    expect(lut.domainMin).toEqual([0, 0, 0])
    expect(lut.domainMax).toEqual([1, 1, 1])
    expect(lut.data.length).toBe(3 * 3 * 3 * 3)

    const testPoints: Array<[number, number, number]> = [
      [0, 0, 0],
      [1, 1, 1],
      [0.25, 0.5, 0.75],
      [0.13, 0.67, 0.91],
    ]
    for (const [r, g, b] of testPoints) {
      const [or, og, ob] = sampleLut3D(lut, r, g, b)
      expect(or).toBeCloseTo(r, 5)
      expect(og).toBeCloseTo(g, 5)
      expect(ob).toBeCloseTo(b, 5)
    }
  })

  it('respects non-default DOMAIN_MIN and DOMAIN_MAX mapping', () => {
    const cubeText = buildIdentityCubeText(2, [0.2, 0.2, 0.2], [0.8, 0.8, 0.8])
    const lut = parseCubeLut(cubeText)

    // Midpoint of domain [0.2, 0.8] is 0.5 -> normalized 0.5
    const [rMid, gMid, bMid] = sampleLut3D(lut, 0.5, 0.5, 0.5)
    expect(rMid).toBeCloseTo(0.5, 5)
    expect(gMid).toBeCloseTo(0.5, 5)
    expect(bMid).toBeCloseTo(0.5, 5)

    // Values outside domain clamp cleanly to [0..1]
    const [rLow, gHigh] = sampleLut3D(lut, 0.0, 1.0, 0.5)
    expect(rLow).toBeCloseTo(0.0, 5)
    expect(gHigh).toBeCloseTo(1.0, 5)
  })

  it('performs accurate trilinear interpolation at cube cell midpoints', () => {
    // 2^3 LUT with asymmetric corners to verify exact R-fastest, G-next, B-slowest ordering
    const cube = [
      'LUT_3D_SIZE 2',
      '0 0 0', // (0,0,0)
      '1 0 0', // (1,0,0)
      '0 0.5 0', // (0,1,0)
      '1 0.5 0', // (1,1,0)
      '0 0 0.8', // (0,0,1)
      '1 0 0.8', // (1,0,1)
      '0 0.5 0.8', // (0,1,1)
      '1 0.5 0.8', // (1,1,1)
    ].join('\n')

    const lut = parseCubeLut(cube)
    const [r, g, b] = sampleLut3D(lut, 0.5, 0.5, 0.5)
    expect(r).toBeCloseTo(0.5, 5)
    expect(g).toBeCloseTo(0.25, 5)
    expect(b).toBeCloseTo(0.4, 5)

    // Verify axis orientation directly
    const [r1, g1, b1] = sampleLut3D(lut, 1, 0, 0)
    expect([r1, g1, b1]).toEqual([1, 0, 0])
    const [r2, g2, b2] = sampleLut3D(lut, 0, 1, 0)
    expect([r2, g2, b2]).toEqual([0, 0.5, 0])
    const [r3, g3, b3] = sampleLut3D(lut, 0, 0, 1)
    expect(r3).toBeCloseTo(0, 5)
    expect(g3).toBeCloseTo(0, 5)
    expect(b3).toBeCloseTo(0.8, 5)
  })

  it('rejects malformed .cube files, wrong tuple count, 1D LUTs, and out-of-range size', () => {
    expect(() => parseCubeLut('')).toThrow()
    expect(() => parseCubeLut('TITLE "Missing Size"\n0 0 0')).toThrow(/LUT_3D_SIZE/i)
    expect(() => parseCubeLut('LUT_1D_SIZE 32\n0 0 0')).toThrow(/1D/i)
    expect(() => parseCubeLut('LUT_3D_SIZE 1\n0 0 0')).toThrow(/between 2 and 65/i)
    expect(() => parseCubeLut('LUT_3D_SIZE 66\n0 0 0')).toThrow(/between 2 and 65/i)
    expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 0\n')).toThrow(/expected 3 numeric/i)
    expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n1 1 1')).toThrow(/expected 8 RGB entries/i)
    expect(() => parseCubeLut('LUT_3D_SIZE 2\nUNKNOWN_KEY 1 2')).toThrow(/unrecognized keyword/i)
  })

  it('treats intensity=0 as a no-op, blends at 50, applies fully at 100, and preserves alpha', () => {
    const lut = getBuiltinLut('ilford-hp5')
    expect(lut).not.toBeNull()

    const original = new Uint8ClampedArray([220, 60, 40, 180, 10, 180, 240, 64])

    // intensity = 0 -> untouched
    const zeroBuf = new Uint8ClampedArray(original)
    applyLutToRgbaData(zeroBuf, lut!, 0)
    expect(Array.from(zeroBuf)).toEqual(Array.from(original))

    // intensity = 100 -> monochrome (R === G === B) and alpha preserved
    const fullBuf = new Uint8ClampedArray(original)
    applyLutToRgbaData(fullBuf, lut!, 100)
    expect(fullBuf[0]).toBe(fullBuf[1])
    expect(fullBuf[1]).toBe(fullBuf[2])
    expect(fullBuf[3]).toBe(180)
    expect(fullBuf[4]).toBe(fullBuf[5])
    expect(fullBuf[5]).toBe(fullBuf[6])
    expect(fullBuf[7]).toBe(64)

    // intensity = 50 -> linear midpoint between original and full
    const halfBuf = new Uint8ClampedArray(original)
    applyLutToRgbaData(halfBuf, lut!, 50)
    expect(halfBuf[0]).toBeLessThan(original[0])
    expect(halfBuf[0]).toBeGreaterThan(fullBuf[0])
    expect(halfBuf[3]).toBe(180)
    expect(halfBuf[7]).toBe(64)
  })

  it('provides all 6 deterministic 17^3 built-in film LUTs with bounded [0..1] RGB and caching', () => {
    const expectedIds = [
      'classic-chrome',
      'portra-400',
      'cinestill-800t',
      'kodachrome-64',
      'ilford-hp5',
      'ricoh-positive',
    ]
    expect(BUILTIN_LUTS.map((l) => l.id)).toEqual(expectedIds)
    expect(getBuiltinLut('does-not-exist')).toBeNull()

    for (const id of expectedIds) {
      const lutA = getBuiltinLut(id)
      const lutB = getBuiltinLut(id)
      expect(lutA).not.toBeNull()
      expect(lutA).toBe(lutB) // lazy cache hit
      expect(lutA!.size).toBe(17)
      expect(lutA!.data.length).toBe(17 * 17 * 17 * 3)

      let minVal = Infinity
      let maxVal = -Infinity
      let allFinite = true
      for (let i = 0; i < lutA!.data.length; i++) {
        const v = lutA!.data[i]
        if (!Number.isFinite(v)) {
          allFinite = false
          break
        }
        if (v < minVal) minVal = v
        if (v > maxVal) maxVal = v
      }
      expect(allFinite).toBe(true)
      expect(minVal).toBeGreaterThanOrEqual(0)
      expect(maxVal).toBeLessThanOrEqual(1)
    }
  })

  it('wires config.lut in renderWatermark strictly onto the main photo canvas buffer', async () => {
    let putImageDataCalls = 0
    const created: Array<{ width: number; height: number; tag: string }> = []
    const drawImageSources: ImageDrawable[] = []

    const factory: CanvasFactory = (width, height) => {
      const canvas = {
        width,
        height,
        getContext: () => ({
          font: '12px sans-serif',
          fillStyle: '#000',
          strokeStyle: '#000',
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
          rect() {},
          clip() {},
          fill() {},
          stroke() {},
          fillRect() {},
          drawImage(src: ImageDrawable) {
            drawImageSources.push(src)
          },
          fillText() {},
          measureText: (t: string) => ({ width: t.length * 7 }),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4).fill(200),
          }),
          putImageData() {
            putImageDataCalls++
          },
        }),
        convertToBlob: async () => new Blob(['ok'], { type: 'image/jpeg' }),
      }
      created.push({ width, height, tag: 'canvas' })
      return canvas as unknown as CanvasLike
    }

    const source = { width: 400, height: 300 } as unknown as ImageDrawable
    const cfg = createDefaultFrameConfig()
    cfg.backgroundMode = 'solid'
    cfg.solidColor = '#ffffff'
    cfg.lut = {
      enabled: true,
      presetId: 'classic-chrome',
      intensity: 80,
    }

    const result = await renderWatermark(source, { Make: 'Canon', Model: 'EOS R5' }, cfg, {
      format: 'image/jpeg',
      quality: 90,
      canvasFactory: factory,
      assetLoader: async () => null,
    })

    expect(result.width).toBeGreaterThan(400)
    expect(putImageDataCalls).toBe(1) // applied strictly once to the main photo buffer
    expect(drawImageSources.length).toBeGreaterThan(0)
  })
})

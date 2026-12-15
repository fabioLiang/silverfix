import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BRAND_REGISTRY, parseExifFromBuffer } from '../../src/exif'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = path.resolve(__dirname, '../../../../apps/web/public')
const SAMPLES_DIR = path.join(PUBLIC_DIR, 'samples')

describe('parseExifFromBuffer on real sample JPEGs', () => {
  it('parses Sony sunset landscape sample with all EXIF tags normalized', async () => {
    const buf = await fs.readFile(path.join(SAMPLES_DIR, 'sample-sunset-sony.jpg'))
    const result = await parseExifFromBuffer(new Uint8Array(buf))

    expect(result.hasExif).toBe(true)
    expect(result.brandKey).toBe('sony')
    expect(result.orientation).toBe(1)

    expect(result.raw.Make).toBe('SONY')
    expect(result.raw.Model).toBe('ILCE-7M4')
    expect(result.raw.LensModel).toBe('FE 35mm F1.4 GM')

    expect(result.normalized).toMatchObject({
      Make: 'SONY',
      Model: 'α7M4',
      LensMake: 'SONY',
      LensModel: 'FE 35mm F1.4 GM',
      FocalLength: '35',
      FocalLengthIn35mmFormat: '35',
      FNumber: '1.4',
      ExposureTime: '1/1250',
      ISO: '100',
      DateTimeOriginal: '2026/10/18 17:42:15',
      ExposureProgram: 'A',
      MeteringMode: 'Pattern',
      WhiteBalance: 'Auto',
      ExposureCompensation: '0',
    })
  })

  it('parses Canon portrait sample with Canon prefix deduplicated', async () => {
    const buf = await fs.readFile(path.join(SAMPLES_DIR, 'sample-portrait-canon.jpg'))
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    const result = await parseExifFromBuffer(arrayBuffer)

    expect(result.hasExif).toBe(true)
    expect(result.brandKey).toBe('canon')
    expect(result.orientation).toBe(1)

    expect(result.raw.Make).toBe('Canon')
    expect(result.raw.Model).toBe('Canon EOS R5')

    expect(result.normalized).toMatchObject({
      Make: 'Canon',
      Model: 'EOS R5',
      LensMake: 'Canon',
      LensModel: 'RF 85mm F1.2L USM',
      FocalLength: '85',
      FocalLengthIn35mmFormat: '85',
      FNumber: '1.2',
      ExposureTime: '1/2000',
      ISO: '200',
      DateTimeOriginal: '2026/09/05 16:18:09',
      ExposureProgram: 'A',
    })
  })

  it('parses Nikon night aurora sample with ℤ and Roman numeral normalization and Blob input', async () => {
    const buf = await fs.readFile(path.join(SAMPLES_DIR, 'sample-night-nikon.jpg'))
    const blob = new Blob([buf], { type: 'image/jpeg' })
    const result = await parseExifFromBuffer(blob)

    expect(result.hasExif).toBe(true)
    expect(result.brandKey).toBe('nikon')
    expect(result.orientation).toBe(1)

    expect(result.raw.Make).toBe('NIKON CORPORATION')
    expect(result.raw.Model).toBe('NIKON Z 6_2')

    expect(result.normalized).toMatchObject({
      Make: 'NIKON',
      Model: 'ℤ 6 II',
      LensMake: 'NIKON',
      LensModel: 'NIKKOR Z 24-70mm f/2.8 S',
      FocalLength: '24',
      FocalLengthIn35mmFormat: '24',
      FNumber: '2.8',
      ExposureTime: '4',
      ISO: '3200',
      DateTimeOriginal: '2026/11/22 22:35:40',
      ExposureProgram: 'M',
    })
  })

  it('returns hasExif=false without throwing for empty or non-EXIF buffers', async () => {
    const emptyResult = await parseExifFromBuffer(new Uint8Array(0))
    expect(emptyResult).toEqual({
      raw: {},
      normalized: {},
      brandKey: null,
      orientation: 1,
      hasExif: false,
    })

    const randomResult = await parseExifFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))
    expect(randomResult).toEqual({
      raw: {},
      normalized: {},
      brandKey: null,
      orientation: 1,
      hasExif: false,
    })

    const invalidText = await parseExifFromBuffer(new TextEncoder().encode('not an image'))
    expect(invalidText.hasExif).toBe(false)
    expect(invalidText.brandKey).toBeNull()
    expect(invalidText.orientation).toBe(1)
  })
})

describe('Brand SVG logo assets integrity', () => {
  it('provides dark and light canvas-compatible SVGs for all 16 registered brands', async () => {
    const brands = Object.values(BRAND_REGISTRY)
    expect(brands).toHaveLength(16)

    for (const brand of brands) {
      for (const relPath of [brand.darkLogoPath, brand.lightLogoPath]) {
        const svgPath = path.join(PUBLIC_DIR, relPath)
        const svg = await fs.readFile(svgPath, 'utf-8')
        expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')

        const widthMatch = svg.match(/\bwidth="(\d+)"/)
        const heightMatch = svg.match(/\bheight="(\d+)"/)
        const viewBoxMatch = svg.match(/\bviewBox="0 0 (\d+) (\d+)"/)

        expect(widthMatch).not.toBeNull()
        expect(heightMatch).not.toBeNull()
        expect(viewBoxMatch).not.toBeNull()
        expect(viewBoxMatch![1]).toBe(widthMatch![1])
        expect(viewBoxMatch![2]).toBe(heightMatch![1])
      }
    }
  })
})

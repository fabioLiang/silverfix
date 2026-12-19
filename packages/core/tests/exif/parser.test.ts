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

  it('returns hasExif=false and gps=null without throwing for empty or non-EXIF buffers', async () => {
    const emptyResult = await parseExifFromBuffer(new Uint8Array(0))
    expect(emptyResult).toEqual({
      raw: {},
      normalized: {},
      brandKey: null,
      orientation: 1,
      hasExif: false,
      gps: null,
    })

    const randomResult = await parseExifFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))
    expect(randomResult).toEqual({
      raw: {},
      normalized: {},
      brandKey: null,
      orientation: 1,
      hasExif: false,
      gps: null,
    })

    const invalidText = await parseExifFromBuffer(new TextEncoder().encode('not an image'))
    expect(invalidText.hasExif).toBe(false)
    expect(invalidText.brandKey).toBeNull()
    expect(invalidText.orientation).toBe(1)
    expect(invalidText.gps).toBeNull()
  })

  it('extracts finite latitude and longitude into ParsedExifResult.gps when GPS IFD is present', async () => {
    // Build minimal JPEG with EXIF APP1 containing Make + GPS IFD (30.2741 N, 120.1551 E — Hangzhou)
    const tiffSize = 240
    const exifPayload = new Uint8Array(6 + tiffSize)
    const header = 'Exif\0\0'
    for (let i = 0; i < header.length; i++) {
      exifPayload[i] = header.charCodeAt(i)
    }
    const tiff = 6
    exifPayload[tiff] = 0x49
    exifPayload[tiff + 1] = 0x49
    const view = new DataView(exifPayload.buffer)
    view.setUint16(tiff + 2, 42, true)
    view.setUint32(tiff + 4, 8, true)

    // IFD0 at TIFF+8: 2 entries (Make, GPSInfoIFDPointer)
    const ifd0 = tiff + 8
    view.setUint16(ifd0, 2, true)
    // Make = "SONY" (inline 4 bytes? 5 bytes with NUL -> write at offset 50)
    const makeRel = 50
    const makeBytes = 'SONY\0'
    for (let i = 0; i < makeBytes.length; i++) {
      exifPayload[tiff + makeRel + i] = makeBytes.charCodeAt(i)
    }
    view.setUint16(ifd0 + 2, 0x010f, true)
    view.setUint16(ifd0 + 4, 2, true)
    view.setUint32(ifd0 + 6, 5, true)
    view.setUint32(ifd0 + 10, makeRel, true)

    const gpsIfdRel = 80
    view.setUint16(ifd0 + 14, 0x8825, true)
    view.setUint16(ifd0 + 16, 4, true)
    view.setUint32(ifd0 + 18, 1, true)
    view.setUint32(ifd0 + 22, gpsIfdRel, true)
    view.setUint32(ifd0 + 26, 0, true)

    // GPS IFD at TIFF+80: 4 entries
    const gpsIfd = tiff + gpsIfdRel
    view.setUint16(gpsIfd, 4, true)
    const latRel = 150
    const lonRel = 180

    // GPSLatitudeRef = 'N'
    view.setUint16(gpsIfd + 2, 0x0001, true)
    view.setUint16(gpsIfd + 4, 2, true)
    view.setUint32(gpsIfd + 6, 2, true)
    exifPayload[gpsIfd + 10] = 0x4e

    // GPSLatitude = 30 deg, 16 min, 26.76 sec
    view.setUint16(gpsIfd + 14, 0x0002, true)
    view.setUint16(gpsIfd + 16, 5, true)
    view.setUint32(gpsIfd + 18, 3, true)
    view.setUint32(gpsIfd + 22, latRel, true)

    // GPSLongitudeRef = 'E'
    view.setUint16(gpsIfd + 26, 0x0003, true)
    view.setUint16(gpsIfd + 28, 2, true)
    view.setUint32(gpsIfd + 30, 2, true)
    exifPayload[gpsIfd + 34] = 0x45

    // GPSLongitude = 120 deg, 9 min, 18.36 sec
    view.setUint16(gpsIfd + 38, 0x0004, true)
    view.setUint16(gpsIfd + 40, 5, true)
    view.setUint32(gpsIfd + 42, 3, true)
    view.setUint32(gpsIfd + 46, lonRel, true)
    view.setUint32(gpsIfd + 50, 0, true)

    const writeRational = (abs: number, num: number, den: number) => {
      view.setUint32(abs, num, true)
      view.setUint32(abs + 4, den, true)
    }
    writeRational(tiff + latRel, 30, 1)
    writeRational(tiff + latRel + 8, 16, 1)
    writeRational(tiff + latRel + 16, 2676, 100)

    writeRational(tiff + lonRel, 120, 1)
    writeRational(tiff + lonRel + 8, 9, 1)
    writeRational(tiff + lonRel + 16, 1836, 100)

    const app1Len = 2 + exifPayload.length
    const jpeg = new Uint8Array(2 + 2 + app1Len + 2)
    jpeg[0] = 0xff
    jpeg[1] = 0xd8
    jpeg[2] = 0xff
    jpeg[3] = 0xe1
    jpeg[4] = (app1Len >>> 8) & 0xff
    jpeg[5] = app1Len & 0xff
    jpeg.set(exifPayload, 6)
    jpeg[jpeg.length - 2] = 0xff
    jpeg[jpeg.length - 1] = 0xd9

    const result = await parseExifFromBuffer(jpeg)
    expect(result.hasExif).toBe(true)
    expect(result.gps).not.toBeNull()
    expect(result.gps!.latitude).toBeCloseTo(30.2741, 3)
    expect(result.gps!.longitude).toBeCloseTo(120.1551, 3)
  })
})

describe('Brand SVG logo assets integrity', () => {
  it('provides dark and light canvas-compatible SVGs for all 22 registered brands (44 SVGs)', async () => {
    const brands = Object.values(BRAND_REGISTRY)
    expect(brands).toHaveLength(22)

    const logoFiles = (await fs.readdir(path.join(PUBLIC_DIR, 'logos'))).filter((f) =>
      f.endsWith('.svg'),
    )
    expect(logoFiles).toHaveLength(44)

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

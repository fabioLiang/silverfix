import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import exifr from 'exifr'
import { describe, expect, it } from 'vitest'
import {
  extractJpegMetadata,
  injectMetadataIntoBlob,
  injectMetadataIntoBytes,
  sanitizeTiffExif,
} from '../../src/exif'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SAMPLES_DIR = path.resolve(__dirname, '../../../../apps/web/public/samples')

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0xff
  }
  return out
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      c ^= part[i]
      for (let bit = 0; bit < 8; bit++) {
        c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      }
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = asciiBytes(type)
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  out.set(typeBytes, 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32([typeBytes, data]), false)
  return out
}

function buildMinimalPng(extraChunks: Array<{ type: string; data: Uint8Array }> = []): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = new Uint8Array(13)
  const ihdrView = new DataView(ihdr.buffer)
  ihdrView.setUint32(0, 640, false)
  ihdrView.setUint32(4, 480, false)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB

  const chunks = [
    sig,
    makePngChunk('IHDR', ihdr),
    ...extraChunks.map((c) => makePngChunk(c.type, c.data)),
    makePngChunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01])),
    makePngChunk('IEND', new Uint8Array(0)),
  ]
  return concat(chunks)
}

function parsePngChunks(bytes: Uint8Array): Array<{ type: string; data: Uint8Array; crcValid: boolean }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: Array<{ type: string; data: Uint8Array; crcValid: boolean }> = []
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const len = view.getUint32(offset, false)
    const typeBytes = bytes.subarray(offset + 4, offset + 8)
    const type = String.fromCharCode(...typeBytes)
    const data = bytes.subarray(offset + 8, offset + 8 + len)
    const actualCrc = view.getUint32(offset + 8 + len, false)
    const expectedCrc = crc32([typeBytes, data])
    chunks.push({ type, data, crcValid: actualCrc === expectedCrc })
    offset += 12 + len
    if (type === 'IEND') {
      break
    }
  }
  return chunks
}

function makeJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const len = 2 + payload.length
  const out = new Uint8Array(2 + len)
  out[0] = 0xff
  out[1] = marker
  out[2] = (len >>> 8) & 0xff
  out[3] = len & 0xff
  out.set(payload, 4)
  return out
}

function buildMinimalJpeg(extraSegments: Uint8Array[] = []): Uint8Array {
  const jfifPayload = new Uint8Array([
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const sof0Payload = new Uint8Array([
    0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
  ])
  const sosPayload = new Uint8Array([0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00])
  return concat([
    new Uint8Array([0xff, 0xd8]),
    makeJpegSegment(0xe0, jfifPayload),
    ...extraSegments,
    makeJpegSegment(0xc0, sof0Payload),
    makeJpegSegment(0xda, sosPayload),
    new Uint8Array([0x12, 0x34, 0xff, 0xd9]),
  ])
}

function listJpegMarkers(bytes: Uint8Array): Array<{ marker: number; prefix: string }> {
  const out: Array<{ marker: number; prefix: string }> = []
  let offset = 2
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      break
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++
    }
    const marker = bytes[offset++]
    if (marker === 0xda || marker === 0xd9) {
      out.push({ marker, prefix: '' })
      break
    }
    const len = (bytes[offset] << 8) | bytes[offset + 1]
    const payload = bytes.subarray(offset + 2, offset + len)
    const prefix = String.fromCharCode(...payload.subarray(0, Math.min(12, payload.length)))
    out.push({ marker, prefix })
    offset += len
  }
  return out
}

function makeWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const paddedLen = payload.length + (payload.length & 1)
  const out = new Uint8Array(8 + paddedLen)
  out.set(asciiBytes(fourCC), 0)
  new DataView(out.buffer).setUint32(4, payload.length, true)
  out.set(payload, 8)
  return out
}

function wrapRiffWebp(chunks: Uint8Array[]): Uint8Array {
  const body = concat(chunks)
  const out = new Uint8Array(12 + body.length)
  out.set(asciiBytes('RIFF'), 0)
  new DataView(out.buffer).setUint32(4, out.length - 8, true)
  out.set(asciiBytes('WEBP'), 8)
  out.set(body, 12)
  return out
}

function buildMinimalWebpVp8(width = 800, height = 600): Uint8Array {
  const vp8Payload = new Uint8Array(14)
  vp8Payload[0] = 0x00 // keyframe
  vp8Payload[3] = 0x9d
  vp8Payload[4] = 0x01
  vp8Payload[5] = 0x2a
  vp8Payload[6] = width & 0xff
  vp8Payload[7] = (width >>> 8) & 0x3f
  vp8Payload[8] = height & 0xff
  vp8Payload[9] = (height >>> 8) & 0x3f
  return wrapRiffWebp([makeWebpChunk('VP8 ', vp8Payload)])
}

function buildMinimalWebpVp8l(width = 1024, height = 768, alpha = true): Uint8Array {
  const vp8lPayload = new Uint8Array(9)
  vp8lPayload[0] = 0x2f
  const bits =
    ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14) | ((alpha ? 1 : 0) << 28)
  vp8lPayload[1] = bits & 0xff
  vp8lPayload[2] = (bits >>> 8) & 0xff
  vp8lPayload[3] = (bits >>> 16) & 0xff
  vp8lPayload[4] = (bits >>> 24) & 0xff
  return wrapRiffWebp([makeWebpChunk('VP8L', vp8lPayload)])
}

function parseWebpChunks(bytes: Uint8Array): {
  riffSize: number
  chunks: Array<{ fourCC: string; payload: Uint8Array; paddedCorrectly: boolean }>
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const riffSize = view.getUint32(4, true)
  const chunks: Array<{ fourCC: string; payload: Uint8Array; paddedCorrectly: boolean }> = []
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const fourCC = String.fromCharCode(...bytes.subarray(offset, offset + 4))
    const size = view.getUint32(offset + 4, true)
    const payload = bytes.subarray(offset + 8, offset + 8 + size)
    const hasPad = (size & 1) === 1
    const paddedCorrectly = !hasPad || bytes[offset + 8 + size] === 0x00
    chunks.push({ fourCC, payload, paddedCorrectly })
    offset += 8 + size + (size & 1)
  }
  return { riffSize, chunks }
}

/**
 * Builds a complete APP1 EXIF payload ("Exif\0\0" + TIFF) in either Little-Endian ("II")
 * or Big-Endian ("MM") byte order with Orientation=6, Make, Model, ExifIFD
 * (ExposureTime, FNumber, ISO, PixelXDimension, PixelYDimension), GPS IFD
 * (Latitude, Longitude, Altitude), and IFD1 (Orientation=6).
 */
function buildSyntheticExifPayload(littleEndian: boolean): Uint8Array {
  const buf = new Uint8Array(1024)
  const view = new DataView(buf.buffer)
  buf.set(asciiBytes('Exif\0\0'), 0)

  const tiff = 6
  buf[tiff] = littleEndian ? 0x49 : 0x4d
  buf[tiff + 1] = littleEndian ? 0x49 : 0x4d
  view.setUint16(tiff + 2, 42, littleEndian)
  view.setUint32(tiff + 4, 8, littleEndian) // IFD0 at tiff + 8

  let cursor = tiff + 512 // out-of-line data area
  const allocData = (bytes: Uint8Array): number => {
    const rel = cursor - tiff
    buf.set(bytes, cursor)
    cursor += bytes.length + (bytes.length & 1)
    return rel
  }

  const writeRational = (num: number, den: number): Uint8Array => {
    const r = new Uint8Array(8)
    const rv = new DataView(r.buffer)
    rv.setUint32(0, num, littleEndian)
    rv.setUint32(4, den, littleEndian)
    return r
  }

  const writeEntry = (
    pos: number,
    tag: number,
    type: number,
    count: number,
    valueOrOffset: number,
    isShortInline = false,
  ) => {
    view.setUint16(pos, tag, littleEndian)
    view.setUint16(pos + 2, type, littleEndian)
    view.setUint32(pos + 4, count, littleEndian)
    if (isShortInline) {
      view.setUint16(pos + 8, valueOrOffset, littleEndian)
    } else {
      view.setUint32(pos + 8, valueOrOffset, littleEndian)
    }
  }

  const makeRel = allocData(asciiBytes('FUJIFILM\0'))
  const modelRel = allocData(asciiBytes('X-T5\0'))

  const exifIfdRel = 160
  const gpsIfdRel = 280
  const ifd1Rel = 400

  // IFD0: 5 entries (Make, Model, Orientation=6, ExifIFDPointer, GPSInfoIFDPointer) -> IFD1
  const ifd0 = tiff + 8
  view.setUint16(ifd0, 5, littleEndian)
  writeEntry(ifd0 + 2 + 0 * 12, 0x010f, 2, 9, makeRel) // Make
  writeEntry(ifd0 + 2 + 1 * 12, 0x0110, 2, 5, modelRel) // Model
  writeEntry(ifd0 + 2 + 2 * 12, 0x0112, 3, 1, 6, true) // Orientation = 6
  writeEntry(ifd0 + 2 + 3 * 12, 0x8769, 4, 1, exifIfdRel) // ExifIFDPointer
  writeEntry(ifd0 + 2 + 4 * 12, 0x8825, 4, 1, gpsIfdRel) // GPSInfoIFDPointer
  view.setUint32(ifd0 + 2 + 5 * 12, ifd1Rel, littleEndian)

  // Exif IFD: 5 entries
  const expRel = allocData(writeRational(1, 500))
  const fnumRel = allocData(writeRational(28, 10))
  const exifIfd = tiff + exifIfdRel
  view.setUint16(exifIfd, 5, littleEndian)
  writeEntry(exifIfd + 2 + 0 * 12, 0x829a, 5, 1, expRel) // ExposureTime
  writeEntry(exifIfd + 2 + 1 * 12, 0x829d, 5, 1, fnumRel) // FNumber
  writeEntry(exifIfd + 2 + 2 * 12, 0x8827, 3, 1, 400, true) // ISO
  writeEntry(exifIfd + 2 + 3 * 12, 0xa002, 3, 1, 1000, true) // PixelXDimension (SHORT)
  writeEntry(exifIfd + 2 + 4 * 12, 0xa003, 4, 1, 1500) // PixelYDimension (LONG)
  view.setUint32(exifIfd + 2 + 5 * 12, 0, littleEndian)

  // GPS IFD: 5 entries (N 37°46'30", W 122°25'10", 50m)
  const latData = concat([writeRational(37, 1), writeRational(46, 1), writeRational(30, 1)])
  const lonData = concat([writeRational(122, 1), writeRational(25, 1), writeRational(10, 1)])
  const altData = writeRational(50, 1)
  const latRel = allocData(latData)
  const lonRel = allocData(lonData)
  const altRel = allocData(altData)

  const gpsIfd = tiff + gpsIfdRel
  view.setUint16(gpsIfd, 5, littleEndian)
  // Inline ASCII 'N\0' and 'W\0'
  view.setUint16(gpsIfd + 2 + 0 * 12, 0x0001, littleEndian)
  view.setUint16(gpsIfd + 2 + 0 * 12 + 2, 2, littleEndian)
  view.setUint32(gpsIfd + 2 + 0 * 12 + 4, 2, littleEndian)
  buf[gpsIfd + 2 + 0 * 12 + 8] = 0x4e // 'N'

  writeEntry(gpsIfd + 2 + 1 * 12, 0x0002, 5, 3, latRel) // GPSLatitude

  view.setUint16(gpsIfd + 2 + 2 * 12, 0x0003, littleEndian)
  view.setUint16(gpsIfd + 2 + 2 * 12 + 2, 2, littleEndian)
  view.setUint32(gpsIfd + 2 + 2 * 12 + 4, 2, littleEndian)
  buf[gpsIfd + 2 + 2 * 12 + 8] = 0x57 // 'W'

  writeEntry(gpsIfd + 2 + 3 * 12, 0x0004, 5, 3, lonRel) // GPSLongitude
  writeEntry(gpsIfd + 2 + 4 * 12, 0x0006, 5, 1, altRel) // GPSAltitude
  view.setUint32(gpsIfd + 2 + 5 * 12, 0, littleEndian)

  // IFD1: Orientation = 6
  const ifd1 = tiff + ifd1Rel
  view.setUint16(ifd1, 1, littleEndian)
  writeEntry(ifd1 + 2, 0x0112, 3, 1, 6, true)
  view.setUint32(ifd1 + 2 + 12, 0, littleEndian)

  return buf.slice(0, cursor)
}

/**
 * Builds a minimal valid ICC v2 ('desc') or v4 ('mluc') profile buffer.
 */
function buildSyntheticIccProfile(
  description: string,
  format: 'desc' | 'mluc' = 'desc',
  extraPaddingBytes = 0,
): Uint8Array {
  let tagPayload: Uint8Array
  if (format === 'desc') {
    const textBytes = asciiBytes(`${description}\0`)
    tagPayload = new Uint8Array(12 + textBytes.length + 67)
    tagPayload.set(asciiBytes('desc'), 0)
    new DataView(tagPayload.buffer).setUint32(8, textBytes.length, false)
    tagPayload.set(textBytes, 12)
  } else {
    // 'mluc' UTF-16BE
    const utf16 = new Uint8Array(description.length * 2)
    for (let i = 0; i < description.length; i++) {
      const code = description.charCodeAt(i)
      utf16[i * 2] = (code >>> 8) & 0xff
      utf16[i * 2 + 1] = code & 0xff
    }
    const strOffset = 28
    tagPayload = new Uint8Array(strOffset + utf16.length)
    const tv = new DataView(tagPayload.buffer)
    tagPayload.set(asciiBytes('mluc'), 0)
    tv.setUint32(8, 1, false) // 1 record
    tv.setUint32(12, 12, false) // record size
    tagPayload.set(asciiBytes('enUS'), 16)
    tv.setUint32(20, utf16.length, false)
    tv.setUint32(24, strOffset, false)
    tagPayload.set(utf16, strOffset)
  }

  const tagOffset = 132 + 12
  const totalSize = tagOffset + tagPayload.length + extraPaddingBytes
  const icc = new Uint8Array(totalSize)
  const view = new DataView(icc.buffer)
  view.setUint32(0, totalSize, false)
  icc.set(asciiBytes('acsp'), 36)
  view.setUint32(128, 1, false) // 1 tag
  icc.set(asciiBytes('desc'), 132)
  view.setUint32(136, tagOffset, false)
  view.setUint32(140, tagPayload.length, false)
  icc.set(tagPayload, tagOffset)

  // Inject 'P3' bytes into extra LUT padding area to verify sRGB profiles do not false-positive
  if (extraPaddingBytes >= 4) {
    icc[tagOffset + tagPayload.length] = 0x50 // 'P'
    icc[tagOffset + tagPayload.length + 1] = 0x33 // '3'
  }
  return icc
}

function buildApp2IccChunk(iccSlice: Uint8Array, seq: number, total: number): Uint8Array {
  const payload = new Uint8Array(14 + iccSlice.length)
  payload.set(asciiBytes('ICC_PROFILE\0'), 0)
  payload[12] = seq
  payload[13] = total
  payload.set(iccSlice, 14)
  return makeJpegSegment(0xe2, payload)
}

describe('extractJpegMetadata & sanitizeTiffExif', () => {
  it('extracts EXIF from all real repo sample JPEGs and detects non-wide-gamut when ICC absent', async () => {
    const samples = [
      { file: 'sample-sunset-sony.jpg', make: 'SONY', model: 'ILCE-7M4' },
      { file: 'sample-portrait-canon.jpg', make: 'Canon', model: 'Canon EOS R5' },
      { file: 'sample-night-nikon.jpg', make: 'NIKON CORPORATION', model: 'NIKON Z 6_2' },
    ]

    for (const sample of samples) {
      const bytes = new Uint8Array(await fs.readFile(path.join(SAMPLES_DIR, sample.file)))
      const meta = extractJpegMetadata(bytes)
      expect(meta.exifPayload).not.toBeNull()
      expect(meta.iccPayloads).toEqual([])
      expect(meta.iccProfile).toBeNull()
      expect(meta.isWideGamut).toBe(false)

      const sanitized = sanitizeTiffExif(meta.exifPayload!)
      const parsed = await exifr.parse(sanitized.subarray(6), {
        tiff: true,
        exif: true,
        translateValues: false,
      })
      expect(parsed.Make).toBe(sample.make)
      expect(parsed.Model).toBe(sample.model)
      expect(parsed.Orientation).toBe(1)
    }
  })

  it('ignores XMP APP1, sorts out-of-order APP2 ICC chunks, and detects Display P3 wide gamut', () => {
    const exif = buildSyntheticExifPayload(true)
    const p3Icc = buildSyntheticIccProfile('Display P3', 'mluc')
    const splitAt = Math.floor(p3Icc.length / 2)

    const xmpPayload = asciiBytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')
    const sourceJpeg = buildMinimalJpeg([
      makeJpegSegment(0xe1, xmpPayload), // XMP before Exif
      makeJpegSegment(0xe1, exif),
      buildApp2IccChunk(p3Icc.subarray(splitAt), 2, 2), // intentionally out of order
      buildApp2IccChunk(p3Icc.subarray(0, splitAt), 1, 2),
    ])

    const meta = extractJpegMetadata(sourceJpeg)
    expect(meta.exifPayload).toEqual(exif)
    expect(meta.iccPayloads).toHaveLength(2)
    expect(meta.iccPayloads[0][12]).toBe(1)
    expect(meta.iccPayloads[1][12]).toBe(2)
    expect(meta.iccProfile).toEqual(p3Icc)
    expect(meta.isWideGamut).toBe(true)
  })

  it('does not false-positive on sRGB ICC profiles containing binary P3 bytes outside text tags', () => {
    const srgbIcc = buildSyntheticIccProfile('sRGB IEC61966-2.1', 'desc', 16)
    const jpeg = buildMinimalJpeg([buildApp2IccChunk(srgbIcc, 1, 1)])
    const meta = extractJpegMetadata(jpeg)
    expect(meta.iccProfile).toEqual(srgbIcc)
    expect(meta.isWideGamut).toBe(false)
  })

  it.each([
    { label: 'Little-Endian ("II")', littleEndian: true },
    { label: 'Big-Endian ("MM")', littleEndian: false },
  ])(
    'sanitizes $label EXIF: resets IFD0 & IFD1 Orientation=1, updates dimensions, and strips GPS without mutating input',
    async ({ littleEndian }) => {
      const original = buildSyntheticExifPayload(littleEndian)
      const originalCopy = original.slice()

      const stripped = sanitizeTiffExif(original, {
        resetOrientation: true,
        stripGps: true,
        width: 2400,
        height: 1600,
      })

      // Input must never be mutated
      expect(original).toEqual(originalCopy)
      expect(stripped.length).toBe(original.length)

      const parsed = await exifr.parse(stripped.subarray(6), {
        tiff: true,
        exif: true,
        gps: true,
        ifd1: true,
        translateValues: false,
      })

      expect(parsed.Make).toBe('FUJIFILM')
      expect(parsed.Model).toBe('X-T5')
      expect(parsed.Orientation).toBe(1)
      expect(parsed.FNumber).toBe(2.8)
      expect(parsed.ISO).toBe(400)
      expect(parsed.ExposureTime).toBeCloseTo(1 / 500, 6)
      expect(parsed.ExifImageWidth ?? parsed.PixelXDimension).toBe(2400)
      expect(parsed.ExifImageHeight ?? parsed.PixelYDimension).toBe(1600)
      expect(parsed.latitude).toBeUndefined()
      expect(parsed.longitude).toBeUndefined()
      expect(parsed.GPSLatitude).toBeUndefined()

      const parsedUnmerged = await exifr.parse(stripped.subarray(6), {
        tiff: true,
        exif: true,
        gps: true,
        ifd1: true,
        mergeOutput: false,
        translateValues: false,
      })
      expect(parsedUnmerged.ifd1?.Orientation).toBe(1)

      // When stripGps=false, GPS coordinates remain intact
      const keptGps = sanitizeTiffExif(original, {
        resetOrientation: true,
        stripGps: false,
      })
      const parsedWithGps = await exifr.parse(keptGps.subarray(6), {
        tiff: true,
        exif: true,
        gps: true,
        translateValues: false,
      })
      expect(parsedWithGps.Orientation).toBe(1)
      expect(parsedWithGps.latitude).toBeCloseTo(37.775, 3)
      expect(parsedWithGps.longitude).toBeCloseTo(-122.4194, 3)
    },
  )

  it('handles non-JPEG, empty, and truncated inputs gracefully without throwing', async () => {
    expect(extractJpegMetadata(new Uint8Array(0))).toEqual({
      exifPayload: null,
      iccPayloads: [],
      iccProfile: null,
      isWideGamut: false,
    })
    expect(extractJpegMetadata(asciiBytes('not a jpeg'))).toEqual({
      exifPayload: null,
      iccPayloads: [],
      iccProfile: null,
      isWideGamut: false,
    })
    // Truncated APP1 segment length
    expect(extractJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x50, 0x45]))).toEqual({
      exifPayload: null,
      iccPayloads: [],
      iccProfile: null,
      isWideGamut: false,
    })

    const badTiff = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x00, 0x99])
    expect(sanitizeTiffExif(badTiff)).toEqual(badTiff)

    const validSource = buildMinimalJpeg([makeJpegSegment(0xe1, buildSyntheticExifPayload(true))])
    const truncatedEncoded = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x20])
    expect(
      await injectMetadataIntoBytes(truncatedEncoded, validSource, { format: 'image/jpeg' }),
    ).toBe(truncatedEncoded)

    const badPng = asciiBytes('not a png')
    expect(await injectMetadataIntoBytes(badPng, validSource, { format: 'image/png' })).toBe(badPng)

    const badWebp = asciiBytes('RIFF\x00\x00\x00\x00NOPE')
    expect(await injectMetadataIntoBytes(badWebp, validSource, { format: 'image/webp' })).toBe(
      badWebp,
    )

    for (const label of ['Adobe RGB (1998)', 'DCI-P3', 'Rec.2020', 'BT.2020']) {
      const icc = buildSyntheticIccProfile(label, 'desc')
      const jpeg = buildMinimalJpeg([buildApp2IccChunk(icc, 1, 1)])
      expect(extractJpegMetadata(jpeg).isWideGamut).toBe(true)
    }
  })
})

describe('injectMetadataIntoBytes & injectMetadataIntoBlob round-trips', () => {
  it('performs JPEG round-trip on real sample photo + Display P3 ICC (preserving exposure, Orientation=1, GPS strip/keep)', async () => {
    const sampleBytes = new Uint8Array(
      await fs.readFile(path.join(SAMPLES_DIR, 'sample-sunset-sony.jpg')),
    )
    const sampleMeta = extractJpegMetadata(sampleBytes)
    const p3Icc = buildSyntheticIccProfile('Display P3', 'desc')

    // Build a synthetic source JPEG with synthetic EXIF (Orientation=6 + GPS) + Display P3 ICC
    const syntheticExif = buildSyntheticExifPayload(false) // Big-Endian MM
    const sourceJpeg = buildMinimalJpeg([
      makeJpegSegment(0xe1, syntheticExif),
      buildApp2IccChunk(p3Icc, 1, 1),
    ])

    // Encoded JPEG that already has stale APP1 Exif and stale APP2 ICC
    const staleExif = buildSyntheticExifPayload(true)
    const staleIcc = buildSyntheticIccProfile('sRGB IEC61966-2.1', 'desc')
    const encodedJpeg = buildMinimalJpeg([
      makeJpegSegment(0xe1, staleExif),
      buildApp2IccChunk(staleIcc, 1, 1),
    ])

    // 1) stripGps: true (default)
    const outStripped = await injectMetadataIntoBytes(encodedJpeg, sourceJpeg, {
      format: 'image/jpeg',
      width: 3000,
      height: 2000,
      preserveExif: true,
      stripGps: true,
      preserveIccProfile: true,
    })

    const markers = listJpegMarkers(outStripped)
    expect(markers[0].marker).toBe(0xe0) // APP0 stays first after SOI
    expect(markers[1].marker).toBe(0xe1)
    expect(markers[1].prefix.startsWith('Exif')).toBe(true)
    expect(markers[2].marker).toBe(0xe2)
    expect(markers[2].prefix.startsWith('ICC_PROFILE')).toBe(true)

    const parsedStripped = await exifr.parse(outStripped, {
      tiff: true,
      exif: true,
      gps: true,
      translateValues: false,
    })
    expect(parsedStripped.Make).toBe('FUJIFILM')
    expect(parsedStripped.Model).toBe('X-T5')
    expect(parsedStripped.FNumber).toBe(2.8)
    expect(parsedStripped.ISO).toBe(400)
    expect(parsedStripped.Orientation).toBe(1)
    expect(parsedStripped.latitude).toBeUndefined()

    const extractedOut = extractJpegMetadata(outStripped)
    expect(extractedOut.iccProfile).toEqual(p3Icc)
    expect(extractedOut.isWideGamut).toBe(true)

    // 2) stripGps: false preserves GPS
    const outWithGps = await injectMetadataIntoBytes(encodedJpeg, sourceJpeg, {
      format: 'image/jpeg',
      stripGps: false,
    })
    const parsedWithGps = await exifr.parse(outWithGps, {
      tiff: true,
      exif: true,
      gps: true,
      translateValues: false,
    })
    expect(parsedWithGps.Orientation).toBe(1)
    expect(parsedWithGps.latitude).toBeCloseTo(37.775, 3)
    expect(parsedWithGps.longitude).toBeCloseTo(-122.4194, 3)

    // 3) Real Sony sample round-trip
    expect(sampleMeta.exifPayload).not.toBeNull()
    const sonyOut = await injectMetadataIntoBytes(buildMinimalJpeg(), sampleBytes, {
      format: 'image/jpeg',
    })
    const parsedSony = await exifr.parse(sonyOut, {
      tiff: true,
      exif: true,
      translateValues: false,
    })
    expect(parsedSony.Make).toBe('SONY')
    expect(parsedSony.Model).toBe('ILCE-7M4')
    expect(parsedSony.FNumber).toBe(1.4)
    expect(parsedSony.ISO).toBe(100)
    expect(parsedSony.ExposureTime).toBeCloseTo(1 / 1250, 6)
    expect(parsedSony.Orientation).toBe(1)
  })

  it('chunks large ICC profiles (> 65519 bytes) across multiple APP2 segments in JPEG', async () => {
    const baseIcc = buildSyntheticIccProfile('ProPhoto RGB', 'desc', 70_000)
    expect(baseIcc.length).toBeGreaterThan(65519)

    const out = await injectMetadataIntoBytes(buildMinimalJpeg(), new Uint8Array(0), {
      format: 'image/jpeg',
      preserveExif: false,
      preserveIccProfile: true,
      overrideIccProfile: baseIcc,
    })

    const meta = extractJpegMetadata(out)
    expect(meta.iccPayloads).toHaveLength(2)
    expect(meta.iccPayloads[0][12]).toBe(1)
    expect(meta.iccPayloads[0][13]).toBe(2)
    expect(meta.iccPayloads[1][12]).toBe(2)
    expect(meta.iccPayloads[1][13]).toBe(2)
    expect(meta.iccProfile).toEqual(baseIcc)
    expect(meta.isWideGamut).toBe(true)
  })

  it('performs PNG round-trip with valid CRC32 eXIf + iCCP chunks readable by exifr', async () => {
    const p3Icc = buildSyntheticIccProfile('Display P3', 'desc')
    const sourceJpeg = buildMinimalJpeg([
      makeJpegSegment(0xe1, buildSyntheticExifPayload(true)),
      buildApp2IccChunk(p3Icc, 1, 1),
    ])

    // Encoded PNG with stale eXIf and iCCP chunks
    const stalePng = buildMinimalPng([
      { type: 'iCCP', data: asciiBytes('Old\0\0\x78\x9c') },
      { type: 'eXIf', data: new Uint8Array([1, 2, 3, 4]) },
    ])

    const outPng = await injectMetadataIntoBytes(stalePng, sourceJpeg, {
      format: 'image/png',
      width: 1920,
      height: 1280,
    })

    const chunks = parsePngChunks(outPng)
    expect(chunks.every((c) => c.crcValid)).toBe(true)
    expect(chunks[0].type).toBe('IHDR')
    expect(chunks[1].type).toBe('iCCP')
    expect(chunks[2].type).toBe('eXIf')
    expect(chunks.filter((c) => c.type === 'iCCP')).toHaveLength(1)
    expect(chunks.filter((c) => c.type === 'eXIf')).toHaveLength(1)

    // Verify iCCP profile prefix
    expect(String.fromCharCode(...chunks[1].data.subarray(0, 15))).toBe('SilverFix ICC\0\0')

    const parsed = await exifr.parse(outPng, {
      tiff: true,
      exif: true,
      icc: true,
      translateValues: false,
    })
    expect(parsed.Make).toBe('FUJIFILM')
    expect(parsed.Model).toBe('X-T5')
    expect(parsed.Orientation).toBe(1)
    expect(parsed.ProfileDescription).toBe('Display P3')
    expect(new Uint8Array(inflateSync(chunks[1].data.subarray(15)))).toEqual(p3Icc)

    // Verify graceful iCCP skip when CompressionStream is unavailable
    const origCompressionStream = globalThis.CompressionStream
    try {
      // @ts-expect-error testing missing CompressionStream runtime fallback
      globalThis.CompressionStream = undefined
      const noZlibPng = await injectMetadataIntoBytes(buildMinimalPng(), sourceJpeg, {
        format: 'image/png',
      })
      const noZlibChunks = parsePngChunks(noZlibPng)
      expect(noZlibChunks.some((c) => c.type === 'iCCP')).toBe(false)
      expect(noZlibChunks.some((c) => c.type === 'eXIf')).toBe(true)
      const parsedNoZlib = await exifr.parse(noZlibPng, {
        tiff: true,
        exif: true,
        translateValues: false,
      })
      expect(parsedNoZlib.Make).toBe('FUJIFILM')
      expect(parsedNoZlib.Orientation).toBe(1)
    } finally {
      globalThis.CompressionStream = origCompressionStream
    }
  })

  it('performs WebP round-trip upgrading simple VP8 / VP8L and updating VP8X with RIFF padding', async () => {
    // Use an odd-length ICC profile to specifically exercise RIFF odd-byte 0x00 padding
    const oddP3Icc = buildSyntheticIccProfile('Display P3', 'desc', 1)
    expect(oddP3Icc.length % 2).toBe(1)

    const sourceJpeg = buildMinimalJpeg([
      makeJpegSegment(0xe1, buildSyntheticExifPayload(false)), // BE MM
      buildApp2IccChunk(oddP3Icc, 1, 1),
    ])

    // 1) Upgrade simple VP8 lossy WebP (dimensions read from bitstream)
    const vp8Out = await injectMetadataIntoBytes(buildMinimalWebpVp8(1200, 900), sourceJpeg, {
      format: 'image/webp',
    })
    const vp8Parsed = parseWebpChunks(vp8Out)
    expect(vp8Parsed.riffSize).toBe(vp8Out.length - 8)
    expect(vp8Parsed.chunks.map((c) => c.fourCC)).toEqual(['VP8X', 'ICCP', 'VP8 ', 'EXIF'])
    expect(vp8Parsed.chunks.every((c) => c.paddedCorrectly)).toBe(true)

    const vp8x = vp8Parsed.chunks[0].payload
    expect(vp8x[0] & 0x28).toBe(0x28) // ICCP (0x20) + EXIF (0x08)
    const vp8xW = (vp8x[4] | (vp8x[5] << 8) | (vp8x[6] << 16)) + 1
    const vp8xH = (vp8x[7] | (vp8x[8] << 8) | (vp8x[9] << 16)) + 1
    expect(vp8xW).toBe(1200)
    expect(vp8xH).toBe(900)
    expect(vp8Parsed.chunks[1].payload).toEqual(oddP3Icc)

    const vp8ExifParsed = await exifr.parse(vp8Parsed.chunks[3].payload, {
      tiff: true,
      exif: true,
      translateValues: false,
    })
    expect(vp8ExifParsed.Make).toBe('FUJIFILM')
    expect(vp8ExifParsed.Model).toBe('X-T5')
    expect(vp8ExifParsed.Orientation).toBe(1)

    // 2) Upgrade simple VP8L lossless WebP with alpha bit
    const vp8lOut = await injectMetadataIntoBytes(
      buildMinimalWebpVp8l(1024, 768, true),
      sourceJpeg,
      { format: 'image/webp' },
    )
    const vp8lParsed = parseWebpChunks(vp8lOut)
    expect(vp8lParsed.riffSize).toBe(vp8lOut.length - 8)
    expect(vp8lParsed.chunks.map((c) => c.fourCC)).toEqual(['VP8X', 'ICCP', 'VP8L', 'EXIF'])
    expect(vp8lParsed.chunks[0].payload[0] & 0x38).toBe(0x38) // ICCP + Alpha + EXIF

    // 3) Existing VP8X container strips stale ICCP/EXIF while preserving XMP flag and chunk
    const existingVp8xPayload = new Uint8Array(10)
    existingVp8xPayload[0] = 0x20 | 0x08 | 0x04 // ICCP + EXIF + XMP
    existingVp8xPayload[4] = 99
    existingVp8xPayload[7] = 99
    const existingVp8xWebp = wrapRiffWebp([
      makeWebpChunk('VP8X', existingVp8xPayload),
      makeWebpChunk('ICCP', asciiBytes('old-icc')),
      makeWebpChunk('VP8 ', new Uint8Array(14)),
      makeWebpChunk('EXIF', asciiBytes('old-exif')),
      makeWebpChunk('XMP ', asciiBytes('<x:xmpmeta/>')),
    ])

    const updatedVp8xOut = await injectMetadataIntoBytes(existingVp8xWebp, sourceJpeg, {
      format: 'image/webp',
      preserveIccProfile: false,
      preserveExif: true,
    })
    const updatedParsed = parseWebpChunks(updatedVp8xOut)
    expect(updatedParsed.riffSize).toBe(updatedVp8xOut.length - 8)
    expect(updatedParsed.chunks.map((c) => c.fourCC)).toEqual(['VP8X', 'VP8 ', 'EXIF', 'XMP '])
    expect(updatedParsed.chunks[0].payload[0]).toBe(0x08 | 0x04) // ICCP bit cleared, EXIF & XMP kept
  })

  it('injectMetadataIntoBlob returns Blob with injected metadata and no-ops cleanly', async () => {
    const sampleBytes = new Uint8Array(
      await fs.readFile(path.join(SAMPLES_DIR, 'sample-portrait-canon.jpg')),
    )
    const jpegCopy = new Uint8Array(buildMinimalJpeg())
    const encodedBlob = new Blob([jpegCopy], { type: 'image/jpeg' })
    const outBlob = await injectMetadataIntoBlob(encodedBlob, sampleBytes, {
      format: 'image/jpeg',
    })
    expect(outBlob.type).toBe('image/jpeg')

    const parsed = await exifr.parse(new Uint8Array(await outBlob.arrayBuffer()), {
      tiff: true,
      exif: true,
      translateValues: false,
    })
    expect(parsed.Make).toBe('Canon')
    expect(parsed.Model).toBe('Canon EOS R5')
    expect(parsed.Orientation).toBe(1)

    // No metadata in empty source -> returns same Blob reference
    const noopBlob = await injectMetadataIntoBlob(encodedBlob, new Uint8Array(0), {
      format: 'image/jpeg',
    })
    expect(noopBlob).toBe(encodedBlob)
  })
})

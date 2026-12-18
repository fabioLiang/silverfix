import { describe, expect, it } from 'vitest'
import { extractRawEmbeddedPreview, isRawCameraFileName } from '../../src/exif'

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0xff
  }
  return out
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const p of parts) {
    total += p.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

function makeMockJpeg(payloadSize: number, fillByte: number): Uint8Array {
  const app0Payload = new Uint8Array(payloadSize)
  app0Payload.fill(fillByte)
  const segLen = 2 + app0Payload.length
  const out = new Uint8Array(2 + 2 + segLen + 2)
  out[0] = 0xff
  out[1] = 0xd8
  out[2] = 0xff
  out[3] = 0xe0
  out[4] = (segLen >>> 8) & 0xff
  out[5] = segLen & 0xff
  out.set(app0Payload, 6)
  out[out.length - 2] = 0xff
  out[out.length - 1] = 0xd9
  return out
}

function makeIsobmffBox(type: string, payload: Uint8Array, use64BitSize = false): Uint8Array {
  const headerLen = use64BitSize ? 16 : 8
  const totalLen = headerLen + payload.length
  const out = new Uint8Array(totalLen)
  const view = new DataView(out.buffer)
  if (use64BitSize) {
    view.setUint32(0, 1, false)
    out.set(asciiBytes(type), 4)
    view.setBigUint64(8, BigInt(totalLen), false)
  } else {
    view.setUint32(0, totalLen, false)
    out.set(asciiBytes(type), 4)
  }
  out.set(payload, headerLen)
  return out
}

describe('isRawCameraFileName & extractRawEmbeddedPreview', () => {
  it('detects supported RAW camera extensions case-insensitively', () => {
    for (const name of [
      'DSC01234.ARW',
      'IMG_001.cr2',
      'IMG_002.CR3',
      'DSC_999.nef',
      'L10001.DNG',
      'DSCF001.raf',
      'P10001.RW2',
      'PA01.orf',
      'IMGP001.pef',
      'SAM_001.srw',
    ]) {
      expect(isRawCameraFileName(name)).toBe(true)
    }

    for (const name of ['photo.jpg', 'photo.jpeg', 'frame.png', 'pic.webp', 'hdr.heic', '']) {
      expect(isRawCameraFileName(name)).toBe(false)
    }
  })

  it('extracts embedded JPEG preview from synthetic Fujifilm .RAF container', () => {
    const jpeg = makeMockJpeg(256, 0x3a)
    const offset = 128
    const raf = new Uint8Array(offset + jpeg.length + 32)
    raf.set(asciiBytes('FUJIFILMCCD-RAW '), 0)
    const view = new DataView(raf.buffer)
    view.setUint32(84, offset, false)
    view.setUint32(88, jpeg.length, false)
    raf.set(jpeg, offset)

    const extracted = extractRawEmbeddedPreview(raf, 'DSCF1024.RAF')
    expect(extracted).toEqual(jpeg)
  })

  it('extracts the largest JPEG preview across TIFF IFD1 thumbnail and SubIFD full preview', () => {
    const thumbJpeg = makeMockJpeg(48, 0x11)
    const fullJpeg = makeMockJpeg(512, 0x22)

    const thumbOffset = 256
    const fullOffset = thumbOffset + thumbJpeg.length + 16
    const buf = new Uint8Array(fullOffset + fullJpeg.length + 16)
    const view = new DataView(buf.buffer)

    // Little-endian TIFF header
    buf[0] = 0x49
    buf[1] = 0x49
    view.setUint16(2, 42, true)
    view.setUint32(4, 8, true)

    // IFD0 at 8: 1 entry (SubIFDs 0x014A) + nextIFD -> IFD1 at 64
    view.setUint16(8, 1, true)
    view.setUint16(10, 0x014a, true)
    view.setUint16(12, 4, true)
    view.setUint32(14, 1, true)
    view.setUint32(18, 128, true) // SubIFD at 128
    view.setUint32(22, 64, true) // IFD1 at 64

    // IFD1 at 64: small thumbnail (0x0201 + 0x0202)
    view.setUint16(64, 2, true)
    view.setUint16(66, 0x0201, true)
    view.setUint16(68, 4, true)
    view.setUint32(70, 1, true)
    view.setUint32(74, thumbOffset, true)

    view.setUint16(78, 0x0202, true)
    view.setUint16(80, 4, true)
    view.setUint32(82, 1, true)
    view.setUint32(86, thumbJpeg.length, true)
    view.setUint32(90, 0, true)

    // SubIFD at 128: large full preview (0x0201 + 0x0202)
    view.setUint16(128, 2, true)
    view.setUint16(130, 0x0201, true)
    view.setUint16(132, 4, true)
    view.setUint32(134, 1, true)
    view.setUint32(138, fullOffset, true)

    view.setUint16(142, 0x0202, true)
    view.setUint16(144, 4, true)
    view.setUint32(146, 1, true)
    view.setUint32(150, fullJpeg.length, true)
    view.setUint32(154, 0, true)

    buf.set(thumbJpeg, thumbOffset)
    buf.set(fullJpeg, fullOffset)

    const extracted = extractRawEmbeddedPreview(buf, 'SAMPLE.DNG')
    expect(extracted).toEqual(fullJpeg)
  })

  it('extracts largest JPEG from synthetic Canon .CR3 ISOBMFF PRVW box (including 64-bit box size)', () => {
    const smallThumb = makeMockJpeg(40, 0x41)
    const largePreview = makeMockJpeg(384, 0x62)

    const ftyp = makeIsobmffBox('ftyp', concatBytes([asciiBytes('crx '), new Uint8Array(4), asciiBytes('crx isom')]))
    const thmbBox = makeIsobmffBox('THMB', concatBytes([new Uint8Array(12), smallThumb]))
    const prvwBox = makeIsobmffBox('PRVW', concatBytes([new Uint8Array(16), largePreview]), true)
    const uuidPayload = concatBytes([new Uint8Array(16), thmbBox, prvwBox])
    const uuidBox = makeIsobmffBox('uuid', uuidPayload)
    const moovBox = makeIsobmffBox('moov', uuidBox)
    const cr3 = concatBytes([ftyp, moovBox])

    const extracted = extractRawEmbeddedPreview(cr3, 'IMG_0001.CR3')
    expect(extracted).toEqual(largePreview)
  })

  it('returns null gracefully for standard JPEGs, PNGs, empty buffers, and corrupt non-RAW inputs', () => {
    const plainJpeg = makeMockJpeg(128, 0x77)
    expect(extractRawEmbeddedPreview(plainJpeg, 'photo.jpg')).toBeNull()
    expect(extractRawEmbeddedPreview(plainJpeg)).toBeNull()
    expect(extractRawEmbeddedPreview(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull()
    expect(extractRawEmbeddedPreview(new Uint8Array(0))).toBeNull()
    expect(extractRawEmbeddedPreview(asciiBytes('not a raw camera file at all'))).toBeNull()
  })
})

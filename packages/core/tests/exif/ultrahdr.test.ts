import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  assembleUltraHdrJpeg,
  computeNeutralGainMapLevel,
  detectUltraHdrGainMap,
} from '../../src/exif'
import type { UltraHdrInfo } from '../../src/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SAMPLES_DIR = path.resolve(__dirname, '../../../../apps/web/public/samples')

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

function buildSegment(marker: number, payload: Uint8Array): Uint8Array {
  const segLen = 2 + payload.length
  const out = new Uint8Array(2 + segLen)
  out[0] = 0xff
  out[1] = marker & 0xff
  out[2] = (segLen >>> 8) & 0xff
  out[3] = segLen & 0xff
  out.set(payload, 4)
  return out
}

function buildSyntheticJpeg(extraSegments: Uint8Array[] = [], entropySeed = 0x11): Uint8Array {
  const app0 = buildSegment(0xe0, concatBytes([asciiBytes('JFIF\0'), new Uint8Array([1, 1, 0, 0, 1, 0, 1, 0, 0])]))
  const sos = new Uint8Array([
    0xff,
    0xda,
    0x00,
    0x08,
    0x01,
    0x01,
    0x00,
    0x00,
    0x3f,
    0x00,
    // Entropy scan including byte-stuffed 0xFF 0x00 and RST0 marker 0xFF 0xD0
    entropySeed,
    0xff,
    0x00,
    0x42,
    0xff,
    0xd0,
    0x77,
    0xff,
    0xd9,
  ])
  return concatBytes([new Uint8Array([0xff, 0xd8]), app0, ...extraSegments, sos])
}

function extractAppSegments(
  jpegBytes: Uint8Array,
): Array<{ marker: number; payloadStart: number; payload: Uint8Array }> {
  const segments: Array<{ marker: number; payloadStart: number; payload: Uint8Array }> = []
  let pos = 2
  while (pos + 2 < jpegBytes.length && jpegBytes[pos] === 0xff) {
    const marker = jpegBytes[pos + 1]
    if (marker === 0xda || marker === 0xd9) {
      break
    }
    const segLen = (jpegBytes[pos + 2] << 8) | jpegBytes[pos + 3]
    const payloadStart = pos + 4
    const payloadEnd = pos + 2 + segLen
    segments.push({
      marker,
      payloadStart,
      payload: jpegBytes.subarray(payloadStart, payloadEnd),
    })
    pos = payloadEnd
  }
  return segments
}

describe('Ultra HDR GainMap detection & assembly', () => {
  it('computes 0..255 SDR-neutral GainMap pixel levels accurately', () => {
    expect(computeNeutralGainMapLevel({ gainMapMin: 0, gainMapMax: 2.0, gamma: 1.0 })).toBe(0)
    expect(computeNeutralGainMapLevel({ gainMapMin: -1.0, gainMapMax: 1.0, gamma: 1.0 })).toBe(128)
    expect(computeNeutralGainMapLevel({ gainMapMin: 1.5, gainMapMax: 1.5, gamma: 1.0 })).toBe(0)
    expect(computeNeutralGainMapLevel({ gainMapMin: 2.0, gainMapMax: 0.5, gamma: 1.0 })).toBe(0)
    expect(computeNeutralGainMapLevel({ gainMapMin: -2.0, gainMapMax: 2.0, gamma: 2.0 })).toBe(
      Math.round(255 * Math.pow(0.5, 0.5)),
    )
  })

  it('round-trips assembleUltraHdrJpeg and detectUltraHdrGainMap with XMP GContainer, hdrgm, ISO 21496-1, and MPF offsets', () => {
    const exifPayload = concatBytes([asciiBytes('Exif\0\0MM'), new Uint8Array([0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00])])
    const primary = buildSyntheticJpeg([buildSegment(0xe1, exifPayload)], 0x21)
    const oldXmpGainMap = buildSegment(
      0xe1,
      asciiBytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta hdrgm:GainMapMax="9.9"/>'),
    )
    const gainMap = buildSyntheticJpeg([oldXmpGainMap], 0x55)

    const isoPayload = concatBytes([
      asciiBytes('urn:iso:std:iso:ts:21496:-1\0'),
      new Uint8Array([0x00, 0x00, 0x00, 0x01, 0xaa, 0xbb]),
    ])

    const hdrInfo: UltraHdrInfo = {
      gainMapJpegBytes: gainMap,
      metadata: {
        gainMapMin: -0.5,
        gainMapMax: 3.2,
        gamma: 1.2,
        offsetSdr: 0.015625,
        offsetHdr: 0.015625,
        hdrCapacityMin: 0,
        hdrCapacityMax: 3.2,
        baseRenditionIsHdr: false,
      },
      gainMapXmpXml: null,
      isoGainMapPayload: isoPayload,
    }

    const assembled = assembleUltraHdrJpeg(primary, gainMap, hdrInfo)
    const primarySegments = extractAppSegments(assembled)

    // EXIF APP1 is kept intact
    const keptExif = primarySegments.find(
      (s) => s.marker === 0xe1 && new TextDecoder().decode(s.payload.subarray(0, 6)) === 'Exif\0\0',
    )
    expect(keptExif).toBeDefined()

    // Primary XMP APP1 declares GContainer:Directory + Primary & GainMap Container:Item
    const primaryXmpSeg = primarySegments.find(
      (s) =>
        s.marker === 0xe1 &&
        new TextDecoder().decode(s.payload.subarray(0, 29)) === 'http://ns.adobe.com/xap/1.0/\0',
    )
    expect(primaryXmpSeg).toBeDefined()
    const primaryXmpXml = new TextDecoder().decode(primaryXmpSeg!.payload.subarray(29))
    expect(primaryXmpXml).toContain('GContainer:Directory')
    expect(primaryXmpXml).toContain('Container:Item')
    expect(primaryXmpXml).toContain('Item:Semantic="Primary"')
    expect(primaryXmpXml).toContain('Item:Semantic="GainMap"')
    expect(primaryXmpXml).toContain('hdrgm:Version="1.0"')

    // MPF APP2 declares 2 images with exact Big-Endian TIFF offsets
    const mpfSeg = primarySegments.find(
      (s) => s.marker === 0xe2 && new TextDecoder().decode(s.payload.subarray(0, 4)) === 'MPF\0',
    )
    expect(mpfSeg).toBeDefined()
    const mpfTiffStart = mpfSeg!.payloadStart + 4
    const mpfView = new DataView(
      mpfSeg!.payload.buffer,
      mpfSeg!.payload.byteOffset + 4,
      mpfSeg!.payload.length - 4,
    )
    expect(mpfView.getUint16(0, false)).toBe(0x4d4d) // 'MM'
    expect(mpfView.getUint16(2, false)).toBe(0x002a)
    expect(mpfView.getUint32(10 + 12 + 8, false)).toBe(2) // NumberOfImages = 2
    const mp0Attr = mpfView.getUint32(50, false)
    const mp0Size = mpfView.getUint32(54, false)
    const mp0Offset = mpfView.getUint32(58, false)
    const mp1Attr = mpfView.getUint32(66, false)
    const mp1Size = mpfView.getUint32(70, false)
    const mp1Offset = mpfView.getUint32(74, false)

    expect(mp0Attr).toBe(0x030000)
    expect(mp0Offset).toBe(0)
    expect(mp1Attr).toBe(0)
    expect(mp0Size + mp1Size).toBe(assembled.length)
    expect(mpfTiffStart + mp1Offset).toBe(mp0Size)
    expect(primaryXmpXml).toContain(`Item:Length="${mp1Size}"`)

    // Round-trip detection
    const detected = detectUltraHdrGainMap(assembled)
    expect(detected).not.toBeNull()
    expect(detected!.gainMapJpegBytes.length).toBe(mp1Size)
    expect(detected!.gainMapJpegBytes[0]).toBe(0xff)
    expect(detected!.gainMapJpegBytes[1]).toBe(0xd8)
    expect(detected!.gainMapJpegBytes[detected!.gainMapJpegBytes.length - 2]).toBe(0xff)
    expect(detected!.gainMapJpegBytes[detected!.gainMapJpegBytes.length - 1]).toBe(0xd9)

    expect(detected!.metadata).toEqual({
      gainMapMin: -0.5,
      gainMapMax: 3.2,
      gamma: 1.2,
      offsetSdr: 0.015625,
      offsetHdr: 0.015625,
      hdrCapacityMin: 0,
      hdrCapacityMax: 3.2,
      baseRenditionIsHdr: false,
    })
    expect(detected!.gainMapXmpXml).toContain('hdrgm:GainMapMax="3.2"')
    expect(detected!.isoGainMapPayload).toEqual(isoPayload)
  })

  it('parses child-element XMP syntax and rdf:Seq multi-channel hdrgm tags', () => {
    const gainMapXmp = [
      'http://ns.adobe.com/xap/1.0/\0',
      '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
      '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
      '<rdf:Description xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/">',
      '<hdrgm:Version>1.0</hdrgm:Version>',
      '<hdrgm:GainMapMin>-0.25</hdrgm:GainMapMin>',
      '<hdrgm:GainMapMax><rdf:Seq><rdf:li>2.5</rdf:li><rdf:li>2.5</rdf:li><rdf:li>2.5</rdf:li></rdf:Seq></hdrgm:GainMapMax>',
      '<hdrgm:Gamma>1.4</hdrgm:Gamma>',
      '<hdrgm:BaseRenditionIsHDR>True</hdrgm:BaseRenditionIsHDR>',
      '</rdf:Description>',
      '</rdf:RDF>',
      '</x:xmpmeta>',
    ].join('')
    const gainMap = buildSyntheticJpeg([buildSegment(0xe1, asciiBytes(gainMapXmp))], 0x33)

    const primaryXmp = [
      'http://ns.adobe.com/xap/1.0/\0',
      '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
      '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
      '<rdf:Description xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/">',
      '<Container:Directory><rdf:Seq>',
      '<rdf:li><Container:Item><Item:Semantic>Primary</Item:Semantic><Item:Mime>image/jpeg</Item:Mime></Container:Item></rdf:li>',
      `<rdf:li><Container:Item><Item:Semantic>GainMap</Item:Semantic><Item:Mime>image/jpeg</Item:Mime><Item:Length>${gainMap.length}</Item:Length></Container:Item></rdf:li>`,
      '</rdf:Seq></Container:Directory>',
      '</rdf:Description>',
      '</rdf:RDF>',
      '</x:xmpmeta>',
    ].join('')
    const primary = buildSyntheticJpeg([buildSegment(0xe1, asciiBytes(primaryXmp))], 0x44)

    const combined = concatBytes([primary, gainMap])
    const detected = detectUltraHdrGainMap(combined)

    expect(detected).not.toBeNull()
    expect(detected!.gainMapJpegBytes).toEqual(gainMap)
    expect(detected!.metadata).toEqual({
      gainMapMin: -0.25,
      gainMapMax: 2.5,
      gamma: 1.4,
      offsetSdr: 0.015625,
      offsetHdr: 0.015625,
      hdrCapacityMin: 0,
      hdrCapacityMax: 2.0,
      baseRenditionIsHdr: true,
    })
  })

  it('returns null gracefully for standard SDR JPEGs, empty buffers, and non-JPEG bytes', async () => {
    const sampleBuf = new Uint8Array(await fs.readFile(path.join(SAMPLES_DIR, 'sample-sunset-sony.jpg')))
    expect(detectUltraHdrGainMap(sampleBuf)).toBeNull()
    expect(detectUltraHdrGainMap(buildSyntheticJpeg())).toBeNull()
    expect(detectUltraHdrGainMap(new Uint8Array(0))).toBeNull()
    expect(detectUltraHdrGainMap(asciiBytes('not a jpeg stream'))).toBeNull()
    expect(detectUltraHdrGainMap(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull()
  })
})

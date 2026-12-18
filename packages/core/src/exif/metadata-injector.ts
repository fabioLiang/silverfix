import type { ExtractedJpegMetadata, MetadataInjectionOptions } from '../types'

const EXIF_PREFIX = 'Exif\0\0'
const ICC_PROFILE_PREFIX = 'ICC_PROFILE\0'
const PNG_ICCP_PREFIX = 'SilverFix ICC\0\0'
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const MAX_JPEG_APP1_PAYLOAD = 65533
const MAX_JPEG_ICC_CHUNK_DATA = 65519 // 65535 - 2 (len) - 12 ("ICC_PROFILE\0") - 2 (seq, total)
const WIDE_GAMUT_MARKERS = [
  'display p3',
  'dci-p3',
  'p3',
  'adobe rgb',
  'prophoto',
  'rec.2020',
  'bt.2020',
]

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function emptyExtractedMetadata(): ExtractedJpegMetadata {
  return {
    exifPayload: null,
    iccPayloads: [],
    iccProfile: null,
    isWideGamut: false,
  }
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

function matchesAscii(bytes: Uint8Array, offset: number, expected: string): boolean {
  if (offset < 0 || offset + expected.length > bytes.length) {
    return false
  }
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected.charCodeAt(i)) {
      return false
    }
  }
  return true
}

function writeAscii(target: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    target[offset + i] = text.charCodeAt(i) & 0xff
  }
}

function decodeAscii(bytes: Uint8Array, start = 0, end = bytes.length): string {
  const clampedStart = Math.max(0, start)
  const clampedEnd = Math.min(bytes.length, end)
  if (clampedEnd <= clampedStart) {
    return ''
  }
  let out = ''
  const chunkSize = 4096
  for (let i = clampedStart; i < clampedEnd; i += chunkSize) {
    const limit = Math.min(clampedEnd, i + chunkSize)
    const codes: number[] = []
    for (let j = i; j < limit; j++) {
      codes.push(bytes[j])
    }
    out += String.fromCharCode(...codes)
  }
  return out
}

function decodeUtf16Be(bytes: Uint8Array, start: number, end: number): string {
  const clampedStart = Math.max(0, start)
  const clampedEnd = Math.min(bytes.length, end)
  if (clampedEnd - clampedStart < 2) {
    return ''
  }
  const codes: number[] = []
  for (let i = clampedStart; i + 1 < clampedEnd; i += 2) {
    const code = (bytes[i] << 8) | bytes[i + 1]
    if (code !== 0) {
      codes.push(code)
    }
  }
  return codes.length > 0 ? String.fromCharCode(...codes) : ''
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) {
    total += part.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function containsWideGamutMarker(text: string): boolean {
  const normalized = text.toLowerCase()
  return WIDE_GAMUT_MARKERS.some((marker) => normalized.includes(marker))
}

function detectWideGamutIcc(iccProfile: Uint8Array | null): boolean {
  if (!iccProfile || iccProfile.length === 0) {
    return false
  }

  // Try structured ICC tag-table parsing first so binary LUTs in sRGB profiles
  // cannot cause false positives on short markers like "p3".
  if (iccProfile.length >= 132 && matchesAscii(iccProfile, 36, 'acsp')) {
    const view = new DataView(iccProfile.buffer, iccProfile.byteOffset, iccProfile.byteLength)
    const tagCount = view.getUint32(128, false)
    if (tagCount >= 1 && tagCount <= 256 && 132 + tagCount * 12 <= iccProfile.length) {
      const tagTexts: string[] = []
      for (let i = 0; i < tagCount; i++) {
        const entryPos = 132 + i * 12
        const sig = decodeAscii(iccProfile, entryPos, entryPos + 4)
        if (
          sig !== 'desc' &&
          sig !== 'dmdd' &&
          sig !== 'dmnd' &&
          sig !== 'vued' &&
          sig !== 'cprt'
        ) {
          continue
        }
        const tagOffset = view.getUint32(entryPos + 4, false)
        const tagSize = view.getUint32(entryPos + 8, false)
        if (tagOffset < 128 || tagSize < 8 || tagOffset + tagSize > iccProfile.length) {
          continue
        }
        const tagType = decodeAscii(iccProfile, tagOffset, tagOffset + 4)
        if (tagType === 'desc' && tagSize >= 12) {
          const asciiLen = view.getUint32(tagOffset + 8, false)
          const strEnd = Math.min(tagOffset + tagSize, tagOffset + 12 + asciiLen)
          tagTexts.push(decodeAscii(iccProfile, tagOffset + 12, strEnd).replace(/\0+/g, ''))
        } else if (tagType === 'mluc' && tagSize >= 16) {
          const recCount = view.getUint32(tagOffset + 8, false)
          const recSize = view.getUint32(tagOffset + 12, false)
          if (recSize >= 12 && recCount <= 128 && 16 + recCount * recSize <= tagSize) {
            for (let r = 0; r < recCount; r++) {
              const recPos = tagOffset + 16 + r * recSize
              const strLen = view.getUint32(recPos + 4, false)
              const strOff = view.getUint32(recPos + 8, false)
              if (strOff + strLen <= tagSize) {
                tagTexts.push(
                  decodeUtf16Be(iccProfile, tagOffset + strOff, tagOffset + strOff + strLen),
                )
              }
            }
          }
        } else if (tagType === 'text') {
          tagTexts.push(decodeAscii(iccProfile, tagOffset + 8, tagOffset + tagSize).replace(/\0+/g, ''))
        } else {
          tagTexts.push(decodeAscii(iccProfile, tagOffset, tagOffset + tagSize).replace(/\0+/g, ''))
        }
      }

      const combined = tagTexts.join(' ').trim()
      if (combined.length > 0) {
        return containsWideGamutMarker(combined)
      }
    }
  }

  // Fallback for synthetic or headerless ICC buffers.
  const rawAscii = decodeAscii(iccProfile)
  if (containsWideGamutMarker(rawAscii)) {
    return true
  }
  const stripped = rawAscii.replace(/\0+/g, '')
  return containsWideGamutMarker(stripped)
}

/**
 * Extracts raw EXIF APP1 ("Exif\0\0") and reassembled APP2 ICC profile bytes
 * from a JPEG binary stream without decoding pixels or mutating input.
 */
export function extractJpegMetadata(sourceBytes: Uint8Array): ExtractedJpegMetadata {
  try {
    if (!(sourceBytes instanceof Uint8Array) || sourceBytes.length < 4) {
      return emptyExtractedMetadata()
    }
    if (sourceBytes[0] !== 0xff || sourceBytes[1] !== 0xd8) {
      return emptyExtractedMetadata()
    }

    let exifPayload: Uint8Array | null = null
    const iccChunks: Array<{ seq: number; payload: Uint8Array }> = []

    let offset = 2
    while (offset < sourceBytes.length) {
      if (sourceBytes[offset] !== 0xff) {
        break
      }
      while (offset < sourceBytes.length && sourceBytes[offset] === 0xff) {
        offset++
      }
      if (offset >= sourceBytes.length) {
        break
      }

      const marker = sourceBytes[offset++]

      // Standalone / stuffed markers without length
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue
      }
      // SOS (0xDA) or EOI (0xD9) ends header metadata
      if (marker === 0xda || marker === 0xd9) {
        break
      }

      if (offset + 2 > sourceBytes.length) {
        break
      }
      const segmentLength = (sourceBytes[offset] << 8) | sourceBytes[offset + 1]
      if (segmentLength < 2 || offset + segmentLength > sourceBytes.length) {
        break
      }

      const payloadStart = offset + 2
      const payloadEnd = offset + segmentLength
      const payload = sourceBytes.subarray(payloadStart, payloadEnd)

      if (
        marker === 0xe1 &&
        exifPayload === null &&
        payload.length >= 6 &&
        matchesAscii(payload, 0, EXIF_PREFIX)
      ) {
        exifPayload = payload.slice()
      } else if (
        marker === 0xe2 &&
        payload.length >= 14 &&
        matchesAscii(payload, 0, ICC_PROFILE_PREFIX)
      ) {
        iccChunks.push({
          seq: payload[12],
          payload: payload.slice(),
        })
      }

      offset = payloadEnd
    }

    iccChunks.sort((a, b) => a.seq - b.seq)
    const iccPayloads = iccChunks.map((chunk) => chunk.payload)
    const iccParts = iccChunks.map((chunk) => chunk.payload.subarray(14))
    const reassembled = iccParts.length > 0 ? concatBytes(iccParts) : null
    const iccProfile = reassembled && reassembled.length > 0 ? reassembled : null
    const isWideGamut = detectWideGamutIcc(iccProfile)

    return {
      exifPayload,
      iccPayloads,
      iccProfile,
      isWideGamut,
    }
  } catch {
    return emptyExtractedMetadata()
  }
}

function readIfdScalarUint(view: DataView, entryPos: number, le: boolean): number | null {
  const type = view.getUint16(entryPos + 2, le)
  const count = view.getUint32(entryPos + 4, le)
  if (count !== 1) {
    return null
  }
  if (type === 3) {
    return view.getUint16(entryPos + 8, le)
  }
  if (type === 4) {
    return view.getUint32(entryPos + 8, le)
  }
  return null
}

function setOrientationOne(view: DataView, entryPos: number, le: boolean): void {
  view.setUint16(entryPos + 2, 3, le) // SHORT
  view.setUint32(entryPos + 4, 1, le) // count = 1
  view.setUint16(entryPos + 8, 1, le) // Orientation = 1
  view.setUint16(entryPos + 10, 0, le) // clear remaining 2 bytes of slot
}

function setDimensionTag(view: DataView, entryPos: number, value: number, le: boolean): void {
  const type = view.getUint16(entryPos + 2, le)
  const count = view.getUint32(entryPos + 4, le)
  if (count !== 1 || (type !== 3 && type !== 4)) {
    return
  }
  if (type === 3 && value <= 0xffff) {
    view.setUint16(entryPos + 8, value, le)
    view.setUint16(entryPos + 10, 0, le)
  } else {
    view.setUint16(entryPos + 2, 4, le) // LONG
    view.setUint32(entryPos + 8, value, le)
  }
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

function zeroOutRangeSafe(
  buf: Uint8Array,
  start: number,
  end: number,
  protectedRanges: Array<[number, number]>,
): void {
  const clampedStart = Math.max(0, start)
  const clampedEnd = Math.min(buf.length, end)
  if (clampedEnd <= clampedStart) {
    return
  }
  for (const [pStart, pEnd] of protectedRanges) {
    if (rangesOverlap(clampedStart, clampedEnd, pStart, pEnd)) {
      return
    }
  }
  buf.fill(0, clampedStart, clampedEnd)
}

/**
 * Clones and sanitizes an APP1 EXIF payload ("Exif\0\0" + TIFF) in-place without
 * changing buffer size so all TIFF/Exif/IFD1/MakerNote offsets stay valid.
 */
export function sanitizeTiffExif(
  exifPayload: Uint8Array,
  options?: {
    resetOrientation?: boolean
    stripGps?: boolean
    width?: number
    height?: number
  },
): Uint8Array {
  if (!(exifPayload instanceof Uint8Array)) {
    return new Uint8Array(0)
  }
  const out = exifPayload.slice()
  const tiffStart = 6
  if (out.length < tiffStart + 8 || !matchesAscii(out, 0, EXIF_PREFIX)) {
    return out
  }

  let le: boolean
  if (out[tiffStart] === 0x49 && out[tiffStart + 1] === 0x49) {
    le = true
  } else if (out[tiffStart] === 0x4d && out[tiffStart + 1] === 0x4d) {
    le = false
  } else {
    return out
  }

  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  if (view.getUint16(tiffStart + 2, le) !== 42) {
    return out
  }

  const ifd0Rel = view.getUint32(tiffStart + 4, le)
  const ifd0Abs = tiffStart + ifd0Rel
  if (ifd0Rel < 8 || ifd0Abs + 2 > out.length) {
    return out
  }

  const resetOrientation = options?.resetOrientation !== false
  const stripGps = options?.stripGps !== false
  const updateDimensions = isPositiveInt(options?.width) && isPositiveInt(options?.height)

  const initialEntryCount = view.getUint16(ifd0Abs, le)
  const maxReadableIfd0 = Math.floor((out.length - (ifd0Abs + 2)) / 12)
  let entryCount = Math.min(initialEntryCount, maxReadableIfd0)
  const ifd0Complete = ifd0Abs + 2 + initialEntryCount * 12 <= out.length

  // Pre-scan ExifIFD pointer so protected ranges include ExifIFD before any GPS zeroing
  let exifIfdRel: number | null = null
  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifd0Abs + 2 + i * 12
    if (view.getUint16(entryPos, le) === 0x8769) {
      exifIfdRel = readIfdScalarUint(view, entryPos, le)
      break
    }
  }

  const protectedRanges: Array<[number, number]> = [
    [0, tiffStart + 8],
    [ifd0Abs, Math.min(out.length, ifd0Abs + 2 + entryCount * 12 + 4)],
  ]
  if (exifIfdRel !== null && exifIfdRel >= 8) {
    const exifIfdAbs = tiffStart + exifIfdRel
    if (exifIfdAbs + 2 <= out.length) {
      const exifCount = view.getUint16(exifIfdAbs, le)
      protectedRanges.push([exifIfdAbs, Math.min(out.length, exifIfdAbs + 2 + exifCount * 12 + 4)])
    }
  }

  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifd0Abs + 2 + i * 12
    const tag = view.getUint16(entryPos, le)

    if (tag === 0x0112 && resetOrientation) {
      setOrientationOne(view, entryPos, le)
    } else if (tag === 0x8769) {
      exifIfdRel = readIfdScalarUint(view, entryPos, le)
    } else if (tag === 0x8825 && stripGps) {
      const gpsIfdRel = readIfdScalarUint(view, entryPos, le)
      if (gpsIfdRel !== null && gpsIfdRel >= 8) {
        const gpsIfdAbs = tiffStart + gpsIfdRel
        if (gpsIfdAbs + 2 <= out.length && gpsIfdAbs !== ifd0Abs) {
          const rawGpsCount = view.getUint16(gpsIfdAbs, le)
          const maxGpsCount = Math.floor((out.length - (gpsIfdAbs + 2)) / 12)
          const gpsCount = Math.min(rawGpsCount, maxGpsCount)

          for (let j = 0; j < gpsCount; j++) {
            const gPos = gpsIfdAbs + 2 + j * 12
            const gType = view.getUint16(gPos + 2, le)
            const gCount = view.getUint32(gPos + 4, le)
            const elemSize = TIFF_TYPE_SIZES[gType] ?? 0
            const totalBytes = elemSize * gCount
            if (totalBytes > 4 && Number.isFinite(totalBytes)) {
              const valRel = view.getUint32(gPos + 8, le)
              if (valRel >= 8) {
                const valAbs = tiffStart + valRel
                zeroOutRangeSafe(out, valAbs, valAbs + totalBytes, protectedRanges)
              }
            }
          }

          const hasGpsNextIfd = gpsIfdAbs + 2 + gpsCount * 12 + 4 <= out.length
          const gpsTableEnd = gpsIfdAbs + 2 + gpsCount * 12 + (hasGpsNextIfd ? 4 : 0)
          zeroOutRangeSafe(out, gpsIfdAbs, gpsTableEnd, protectedRanges)
        }
      }

      if (ifd0Complete) {
        const nextIfdPos = ifd0Abs + 2 + entryCount * 12
        const hasNextIfd = nextIfdPos + 4 <= out.length
        const blockEnd = hasNextIfd ? nextIfdPos + 4 : nextIfdPos
        if (entryPos + 12 <= blockEnd) {
          out.copyWithin(entryPos, entryPos + 12, blockEnd)
          out.fill(0, blockEnd - 12, blockEnd)
          entryCount -= 1
          view.setUint16(ifd0Abs, entryCount, le)
          i -= 1
        }
      }
    }
  }

  // Update PixelXDimension (0xA002) and PixelYDimension (0xA003) in Exif IFD
  if (updateDimensions && exifIfdRel !== null && exifIfdRel >= 8) {
    const exifIfdAbs = tiffStart + exifIfdRel
    if (exifIfdAbs + 2 <= out.length) {
      const rawExifCount = view.getUint16(exifIfdAbs, le)
      const maxExifCount = Math.floor((out.length - (exifIfdAbs + 2)) / 12)
      const exifCount = Math.min(rawExifCount, maxExifCount)
      for (let i = 0; i < exifCount; i++) {
        const ePos = exifIfdAbs + 2 + i * 12
        const tag = view.getUint16(ePos, le)
        if (tag === 0xa002) {
          setDimensionTag(view, ePos, options.width!, le)
        } else if (tag === 0xa003) {
          setDimensionTag(view, ePos, options.height!, le)
        }
      }
    }
  }

  // Reset Orientation in IFD1 (thumbnail IFD) if present
  if (resetOrientation && ifd0Complete) {
    const nextIfdPos = ifd0Abs + 2 + entryCount * 12
    if (nextIfdPos + 4 <= out.length) {
      const ifd1Rel = view.getUint32(nextIfdPos, le)
      if (ifd1Rel >= 8) {
        const ifd1Abs = tiffStart + ifd1Rel
        if (ifd1Abs + 2 <= out.length) {
          const rawIfd1Count = view.getUint16(ifd1Abs, le)
          const maxIfd1Count = Math.floor((out.length - (ifd1Abs + 2)) / 12)
          const ifd1Count = Math.min(rawIfd1Count, maxIfd1Count)
          for (let i = 0; i < ifd1Count; i++) {
            const ePos = ifd1Abs + 2 + i * 12
            if (view.getUint16(ePos, le) === 0x0112) {
              setOrientationOne(view, ePos, le)
            }
          }
        }
      }
    }
  }

  return out
}

function buildJpegApp1Exif(exifPayload: Uint8Array): Uint8Array | null {
  if (exifPayload.length <= 6 || exifPayload.length > MAX_JPEG_APP1_PAYLOAD) {
    return null
  }
  const segLen = 2 + exifPayload.length
  const out = new Uint8Array(2 + segLen)
  out[0] = 0xff
  out[1] = 0xe1
  out[2] = (segLen >>> 8) & 0xff
  out[3] = segLen & 0xff
  out.set(exifPayload, 4)
  return out
}

function buildJpegApp2IccSegments(iccProfile: Uint8Array): Uint8Array[] {
  if (iccProfile.length === 0) {
    return []
  }
  const totalChunks = Math.ceil(iccProfile.length / MAX_JPEG_ICC_CHUNK_DATA)
  if (totalChunks > 255) {
    return []
  }

  const segments: Uint8Array[] = []
  for (let i = 0; i < totalChunks; i++) {
    const start = i * MAX_JPEG_ICC_CHUNK_DATA
    const end = Math.min(iccProfile.length, start + MAX_JPEG_ICC_CHUNK_DATA)
    const slice = iccProfile.subarray(start, end)
    const segLen = 2 + 14 + slice.length
    const seg = new Uint8Array(2 + segLen)
    seg[0] = 0xff
    seg[1] = 0xe2
    seg[2] = (segLen >>> 8) & 0xff
    seg[3] = segLen & 0xff
    writeAscii(seg, 4, ICC_PROFILE_PREFIX)
    seg[16] = i + 1 // 1-based sequence number
    seg[17] = totalChunks
    seg.set(slice, 18)
    segments.push(seg)
  }
  return segments
}

function injectIntoJpeg(
  encodedBytes: Uint8Array,
  exifPayload: Uint8Array | null,
  iccProfile: Uint8Array | null,
): Uint8Array {
  if (encodedBytes.length < 4 || encodedBytes[0] !== 0xff || encodedBytes[1] !== 0xd8) {
    return encodedBytes
  }

  let app0Segment: Uint8Array | null = null
  const otherSegments: Uint8Array[] = []
  let tailFromSos: Uint8Array | null = null

  let offset = 2
  while (offset < encodedBytes.length) {
    const markerStart = offset
    if (encodedBytes[offset] !== 0xff) {
      return encodedBytes
    }
    while (offset < encodedBytes.length && encodedBytes[offset] === 0xff) {
      offset++
    }
    if (offset >= encodedBytes.length) {
      return encodedBytes
    }

    const marker = encodedBytes[offset++]
    if (marker === 0xda || marker === 0xd9) {
      tailFromSos = encodedBytes.subarray(markerStart)
      break
    }

    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      otherSegments.push(encodedBytes.subarray(markerStart, offset))
      continue
    }

    if (offset + 2 > encodedBytes.length) {
      return encodedBytes
    }
    const segLen = (encodedBytes[offset] << 8) | encodedBytes[offset + 1]
    if (segLen < 2 || offset + segLen > encodedBytes.length) {
      return encodedBytes
    }

    const payload = encodedBytes.subarray(offset + 2, offset + segLen)
    const fullSegment = encodedBytes.subarray(markerStart, offset + segLen)
    offset += segLen

    if (marker === 0xe1 && payload.length >= 6 && matchesAscii(payload, 0, EXIF_PREFIX)) {
      continue
    }
    if (
      marker === 0xe2 &&
      payload.length >= 12 &&
      matchesAscii(payload, 0, ICC_PROFILE_PREFIX)
    ) {
      continue
    }
    if (marker === 0xe0 && app0Segment === null && otherSegments.length === 0) {
      app0Segment = fullSegment
      continue
    }

    otherSegments.push(fullSegment)
  }

  if (tailFromSos === null) {
    return encodedBytes
  }

  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])]
  if (app0Segment) {
    parts.push(app0Segment)
  }
  if (exifPayload) {
    const app1 = buildJpegApp1Exif(exifPayload)
    if (app1) {
      parts.push(app1)
    }
  }
  if (iccProfile) {
    for (const seg of buildJpegApp2IccSegments(iccProfile)) {
      parts.push(seg)
    }
  }
  for (const seg of otherSegments) {
    parts.push(seg)
  }
  parts.push(tailFromSos)

  return concatBytes(parts)
}

function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      c = CRC32_TABLE[(c ^ part[i]) & 0xff] ^ (c >>> 8)
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function buildPngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new Uint8Array(4)
  writeAscii(typeBytes, 0, type)
  const crc = crc32([typeBytes, data])

  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  out.set(typeBytes, 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc, false)
  return out
}

async function deflateZlib(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') {
    return null
  }
  try {
    const cs = new CompressionStream('deflate')
    const writer = cs.writable.getWriter()
    const payload = new Uint8Array(input.byteLength)
    payload.set(input)
    const writePromise = writer.write(payload).then(() => writer.close())

    const reader = cs.readable.getReader()
    const chunks: Uint8Array[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (value) {
        chunks.push(value)
      }
    }
    await writePromise
    const compressed = concatBytes(chunks)
    return compressed.length > 0 ? compressed : null
  } catch {
    return null
  }
}

async function injectIntoPng(
  encodedBytes: Uint8Array,
  exifPayload: Uint8Array | null,
  iccProfile: Uint8Array | null,
): Promise<Uint8Array> {
  if (encodedBytes.length < 8) {
    return encodedBytes
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (encodedBytes[i] !== PNG_SIGNATURE[i]) {
      return encodedBytes
    }
  }

  const view = new DataView(encodedBytes.buffer, encodedBytes.byteOffset, encodedBytes.byteLength)
  const keptChunks: Array<{ type: string; raw: Uint8Array }> = []

  let offset = 8
  while (offset < encodedBytes.length) {
    if (offset + 12 > encodedBytes.length) {
      return encodedBytes
    }
    const chunkLen = view.getUint32(offset, false)
    const chunkEnd = offset + 12 + chunkLen
    if (chunkLen > 0x7fffffff || chunkEnd > encodedBytes.length) {
      return encodedBytes
    }
    const type = decodeAscii(encodedBytes, offset + 4, offset + 8)
    if (type !== 'eXIf' && type !== 'iCCP') {
      keptChunks.push({
        type,
        raw: encodedBytes.subarray(offset, chunkEnd),
      })
    }
    offset = chunkEnd
    if (type === 'IEND') {
      break
    }
  }

  if (keptChunks.length === 0 || keptChunks[0].type !== 'IHDR') {
    return encodedBytes
  }

  const inserted: Uint8Array[] = []
  if (iccProfile && iccProfile.length > 0) {
    const compressed = await deflateZlib(iccProfile)
    if (compressed) {
      const iccpData = new Uint8Array(PNG_ICCP_PREFIX.length + compressed.length)
      writeAscii(iccpData, 0, PNG_ICCP_PREFIX)
      iccpData.set(compressed, PNG_ICCP_PREFIX.length)
      inserted.push(buildPngChunk('iCCP', iccpData))
    }
  }

  if (exifPayload && exifPayload.length > 6 && matchesAscii(exifPayload, 0, EXIF_PREFIX)) {
    inserted.push(buildPngChunk('eXIf', exifPayload.subarray(6)))
  }

  if (inserted.length === 0) {
    return encodedBytes
  }

  const parts: Uint8Array[] = [PNG_SIGNATURE, keptChunks[0].raw, ...inserted]
  for (let i = 1; i < keptChunks.length; i++) {
    parts.push(keptChunks[i].raw)
  }
  return concatBytes(parts)
}

function parseWebpDimensionsFromBitstream(
  chunks: Array<{ fourCC: string; payload: Uint8Array }>,
): { width: number; height: number; hasVp8lAlpha: boolean } | null {
  for (const chunk of chunks) {
    if (chunk.fourCC === 'VP8 ' && chunk.payload.length >= 10) {
      const p = chunk.payload
      if ((p[0] & 1) === 0 && p[3] === 0x9d && p[4] === 0x01 && p[5] === 0x2a) {
        const width = (p[6] | (p[7] << 8)) & 0x3fff
        const height = (p[8] | (p[9] << 8)) & 0x3fff
        if (width > 0 && height > 0) {
          return { width, height, hasVp8lAlpha: false }
        }
      }
    } else if (chunk.fourCC === 'VP8L' && chunk.payload.length >= 5) {
      const p = chunk.payload
      if (p[0] === 0x2f) {
        const bits = (p[1] | (p[2] << 8) | (p[3] << 16) | (p[4] << 24)) >>> 0
        const width = (bits & 0x3fff) + 1
        const height = ((bits >>> 14) & 0x3fff) + 1
        const hasVp8lAlpha = ((bits >>> 28) & 1) === 1
        if (width > 0 && height > 0) {
          return { width, height, hasVp8lAlpha }
        }
      }
    }
  }
  return null
}

function buildWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const paddedLen = payload.length + (payload.length & 1)
  const out = new Uint8Array(8 + paddedLen)
  writeAscii(out, 0, fourCC)
  const view = new DataView(out.buffer)
  view.setUint32(4, payload.length, true)
  out.set(payload, 8)
  // trailing odd pad byte is already 0x00 from Uint8Array zero-initialization
  return out
}

function injectIntoWebp(
  encodedBytes: Uint8Array,
  exifPayload: Uint8Array | null,
  iccProfile: Uint8Array | null,
  options: MetadataInjectionOptions,
): Uint8Array {
  if (
    encodedBytes.length < 12 ||
    !matchesAscii(encodedBytes, 0, 'RIFF') ||
    !matchesAscii(encodedBytes, 8, 'WEBP')
  ) {
    return encodedBytes
  }

  const view = new DataView(encodedBytes.buffer, encodedBytes.byteOffset, encodedBytes.byteLength)
  const parsedChunks: Array<{ fourCC: string; payload: Uint8Array }> = []

  let offset = 12
  while (offset < encodedBytes.length) {
    if (offset + 8 > encodedBytes.length) {
      return encodedBytes
    }
    const fourCC = decodeAscii(encodedBytes, offset, offset + 4)
    const chunkSize = view.getUint32(offset + 4, true)
    const payloadStart = offset + 8
    const payloadEnd = payloadStart + chunkSize
    if (payloadEnd > encodedBytes.length) {
      return encodedBytes
    }
    if (fourCC !== 'ICCP' && fourCC !== 'EXIF') {
      parsedChunks.push({
        fourCC,
        payload: encodedBytes.subarray(payloadStart, payloadEnd),
      })
    }
    const paddedSize = chunkSize + (chunkSize & 1)
    const nextOffset = payloadStart + paddedSize
    offset = nextOffset <= encodedBytes.length ? nextOffset : payloadEnd
  }

  if (parsedChunks.length === 0) {
    return encodedBytes
  }

  const rawTiffExif =
    exifPayload && exifPayload.length > 6 && matchesAscii(exifPayload, 0, EXIF_PREFIX)
      ? exifPayload.subarray(6)
      : null
  const hasIcc = Boolean(iccProfile && iccProfile.length > 0)
  const hasExif = Boolean(rawTiffExif && rawTiffExif.length > 0)

  if (!hasIcc && !hasExif) {
    return encodedBytes
  }

  const existingVp8x = parsedChunks.find((chunk) => chunk.fourCC === 'VP8X')
  let vp8xPayload: Uint8Array

  if (existingVp8x) {
    if (existingVp8x.payload.length < 10) {
      return encodedBytes
    }
    vp8xPayload = existingVp8x.payload.slice()
    vp8xPayload[0] &= ~(0x20 | 0x08)
    if (hasIcc) {
      vp8xPayload[0] |= 0x20
    }
    if (hasExif) {
      vp8xPayload[0] |= 0x08
    }
  } else {
    const bitstream = parseWebpDimensionsFromBitstream(parsedChunks)
    const width = isPositiveInt(options.width) ? options.width : bitstream?.width
    const height = isPositiveInt(options.height) ? options.height : bitstream?.height
    if (!isPositiveInt(width) || !isPositiveInt(height) || width > 0x1000000 || height > 0x1000000) {
      return encodedBytes
    }

    vp8xPayload = new Uint8Array(10)
    let flags = 0
    if (
      parsedChunks.some((chunk) => chunk.fourCC === 'ALPH') ||
      bitstream?.hasVp8lAlpha
    ) {
      flags |= 0x10
    }
    if (parsedChunks.some((chunk) => chunk.fourCC === 'XMP ')) {
      flags |= 0x04
    }
    if (parsedChunks.some((chunk) => chunk.fourCC === 'ANIM' || chunk.fourCC === 'ANMF')) {
      flags |= 0x02
    }
    if (hasIcc) {
      flags |= 0x20
    }
    if (hasExif) {
      flags |= 0x08
    }

    const wMinus1 = width - 1
    const hMinus1 = height - 1
    vp8xPayload[0] = flags
    vp8xPayload[4] = wMinus1 & 0xff
    vp8xPayload[5] = (wMinus1 >>> 8) & 0xff
    vp8xPayload[6] = (wMinus1 >>> 16) & 0xff
    vp8xPayload[7] = hMinus1 & 0xff
    vp8xPayload[8] = (hMinus1 >>> 8) & 0xff
    vp8xPayload[9] = (hMinus1 >>> 16) & 0xff
  }

  const outputChunks: Uint8Array[] = [buildWebpChunk('VP8X', vp8xPayload)]
  if (hasIcc && iccProfile) {
    outputChunks.push(buildWebpChunk('ICCP', iccProfile))
  }

  const xmpChunks: Uint8Array[] = []
  for (const chunk of parsedChunks) {
    if (chunk.fourCC === 'VP8X') {
      continue
    }
    if (chunk.fourCC === 'XMP ') {
      xmpChunks.push(buildWebpChunk(chunk.fourCC, chunk.payload))
      continue
    }
    outputChunks.push(buildWebpChunk(chunk.fourCC, chunk.payload))
  }

  if (hasExif && rawTiffExif) {
    outputChunks.push(buildWebpChunk('EXIF', rawTiffExif))
  }
  for (const xmp of xmpChunks) {
    outputChunks.push(xmp)
  }

  const body = concatBytes(outputChunks)
  const out = new Uint8Array(12 + body.length)
  writeAscii(out, 0, 'RIFF')
  new DataView(out.buffer).setUint32(4, out.length - 8, true)
  writeAscii(out, 8, 'WEBP')
  out.set(body, 12)
  return out
}

/**
 * Losslessly injects sanitized EXIF (Orientation=1, optional GPS stripping) and/or
 * ICC color profile extracted from `sourceBytes` into encoded JPEG, PNG, or WebP bytes.
 */
export async function injectMetadataIntoBytes(
  encodedBytes: Uint8Array,
  sourceBytes: Uint8Array,
  options: MetadataInjectionOptions,
): Promise<Uint8Array> {
  try {
    if (!(encodedBytes instanceof Uint8Array) || encodedBytes.length === 0) {
      return encodedBytes
    }

    const preserveExif = options.preserveExif !== false
    const preserveIcc = options.preserveIccProfile !== false
    const stripGps = options.stripGps ?? true

    const meta = extractJpegMetadata(sourceBytes)

    const exifPayload =
      preserveExif && meta.exifPayload
        ? sanitizeTiffExif(meta.exifPayload, {
            resetOrientation: true,
            stripGps,
            width: options.width,
            height: options.height,
          })
        : null

    const candidateIcc = preserveIcc ? (options.overrideIccProfile ?? meta.iccProfile) : null
    const iccProfile = candidateIcc && candidateIcc.length > 0 ? candidateIcc : null

    if (!exifPayload && !iccProfile) {
      return encodedBytes
    }

    if (options.format === 'image/jpeg') {
      return injectIntoJpeg(encodedBytes, exifPayload, iccProfile)
    }
    if (options.format === 'image/png') {
      return await injectIntoPng(encodedBytes, exifPayload, iccProfile)
    }
    if (options.format === 'image/webp') {
      return injectIntoWebp(encodedBytes, exifPayload, iccProfile, options)
    }

    return encodedBytes
  } catch {
    return encodedBytes
  }
}

/**
 * Convenience Blob wrapper over `injectMetadataIntoBytes`.
 */
export async function injectMetadataIntoBlob(
  encodedBlob: Blob,
  sourceBytes: Uint8Array,
  options: MetadataInjectionOptions,
): Promise<Blob> {
  const encodedBytes = new Uint8Array(await encodedBlob.arrayBuffer())
  const injected = await injectMetadataIntoBytes(encodedBytes, sourceBytes, options)
  if (injected === encodedBytes) {
    return encodedBlob
  }
  const safeBytes = new Uint8Array(injected.byteLength)
  safeBytes.set(injected)
  return new Blob([safeBytes], { type: options.format })
}

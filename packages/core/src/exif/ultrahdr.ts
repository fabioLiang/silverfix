import type { UltraHdrGainMapMetadata, UltraHdrInfo } from '../types'

const XMP_APP1_PREFIX = 'http://ns.adobe.com/xap/1.0/\0'
const MPF_APP2_PREFIX = 'MPF\0'
const ISO_GAINMAP_APP2_PREFIX = 'urn:iso:std:iso:ts:21496:-1\0'
const EXIF_APP1_PREFIX = 'Exif\0\0'
const ICC_APP2_PREFIX = 'ICC_PROFILE\0'
const MAX_JPEG_SEGMENT_PAYLOAD = 65533

const DEFAULT_GAIN_MAP_METADATA: UltraHdrGainMapMetadata = {
  gainMapMin: 0,
  gainMapMax: 2.0,
  gamma: 1.0,
  offsetSdr: 0.015625,
  offsetHdr: 0.015625,
  hdrCapacityMin: 0,
  hdrCapacityMax: 2.0,
  baseRenditionIsHdr: false,
}

interface JpegHeaderSegment {
  marker: number
  markerStart: number
  payloadStart: number
  payloadEnd: number
  payload: Uint8Array
  fullSegment: Uint8Array
}

interface ParsedJpegLayout {
  app0Segment: Uint8Array | null
  headerSegments: JpegHeaderSegment[]
  firstSosStart: number | null
  eoiEnd: number
  tailFromSos: Uint8Array | null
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

const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null
const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null

function decodeUtf8(bytes: Uint8Array): string {
  if (textDecoder) {
    return textDecoder.decode(bytes)
  }
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i])
  }
  return out
}

function encodeUtf8(text: string): Uint8Array {
  if (textEncoder) {
    return textEncoder.encode(text)
  }
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0xff
  }
  return out
}

/**
 * Walks a JPEG stream starting at `start` (must begin with `0xFF 0xD8`),
 * extracting header segments and locating the exact end of its primary EOI (`0xFF 0xD9`).
 */
function parseJpegLayout(bytes: Uint8Array, start = 0): ParsedJpegLayout | null {
  if (
    !(bytes instanceof Uint8Array) ||
    start < 0 ||
    start + 4 > bytes.length ||
    bytes[start] !== 0xff ||
    bytes[start + 1] !== 0xd8
  ) {
    return null
  }

  let app0Segment: Uint8Array | null = null
  const headerSegments: JpegHeaderSegment[] = []
  let firstSosStart: number | null = null
  let eoiEnd = -1
  let inEntropyScan = false
  let pos = start + 2

  while (pos < bytes.length) {
    if (inEntropyScan) {
      if (bytes[pos] !== 0xff) {
        pos++
        continue
      }
      while (pos < bytes.length && bytes[pos] === 0xff) {
        pos++
      }
      if (pos >= bytes.length) {
        break
      }
      const marker = bytes[pos++]
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue
      }
      if (marker === 0xd9) {
        eoiEnd = pos
        break
      }
      if (marker === 0x01 || marker === 0xd8) {
        continue
      }
      if (pos + 2 > bytes.length) {
        break
      }
      const segLen = (bytes[pos] << 8) | bytes[pos + 1]
      if (segLen < 2 || pos + segLen > bytes.length) {
        break
      }
      pos += segLen
      // Remain in entropy mode for SOS or inter-scan tables inside progressive JPEG
      inEntropyScan = marker === 0xda || marker === 0xc4 || marker === 0xdb || marker === 0xdd || (marker >= 0xe0 && marker <= 0xef)
      continue
    }

    const markerStart = pos
    if (bytes[pos] !== 0xff) {
      break
    }
    while (pos < bytes.length && bytes[pos] === 0xff) {
      pos++
    }
    if (pos >= bytes.length) {
      break
    }

    const marker = bytes[pos++]
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue
    }
    if (marker === 0xd9) {
      if (firstSosStart === null) {
        firstSosStart = markerStart
      }
      eoiEnd = pos
      break
    }

    if (pos + 2 > bytes.length) {
      break
    }
    const segLen = (bytes[pos] << 8) | bytes[pos + 1]
    if (segLen < 2 || pos + segLen > bytes.length) {
      break
    }

    const payloadStart = pos + 2
    const payloadEnd = pos + segLen

    if (marker === 0xda) {
      if (firstSosStart === null) {
        firstSosStart = markerStart
      }
      pos = payloadEnd
      inEntropyScan = true
      continue
    }

    const payload = bytes.subarray(payloadStart, payloadEnd)
    const fullSegment = bytes.subarray(markerStart, payloadEnd)
    if (marker === 0xe0 && app0Segment === null && headerSegments.length === 0) {
      app0Segment = fullSegment
    }
    headerSegments.push({
      marker,
      markerStart,
      payloadStart,
      payloadEnd,
      payload,
      fullSegment,
    })

    pos = payloadEnd
  }

  if (eoiEnd === -1) {
    return null
  }

  const tailFromSos =
    firstSosStart !== null && firstSosStart < eoiEnd
      ? bytes.subarray(firstSosStart, eoiEnd)
      : null

  return {
    app0Segment,
    headerSegments,
    firstSosStart,
    eoiEnd,
    tailFromSos,
  }
}

function extractPrimaryGContainerInfo(xmpXml: string): {
  hasGainMapItem: boolean
  gainMapLength: number | null
  hasHdrgmVersion: boolean
} {
  const hasHdrgmVersion =
    /hdrgm:Version\s*=/.test(xmpXml) || /<hdrgm:Version\b/.test(xmpXml)

  const dirMatch = xmpXml.match(
    /<(?:GContainer|Container):Directory\b[\s\S]*?<\/(?:GContainer|Container):Directory>/i,
  )
  const searchScope = dirMatch ? dirMatch[0] : xmpXml

  const itemBlocks: string[] = []
  const liRegex = /<rdf:li\b[\s\S]*?(?:<\/rdf:li>|\/>)/gi
  let match: RegExpExecArray | null
  while ((match = liRegex.exec(searchScope)) !== null) {
    itemBlocks.push(match[0])
  }

  const itemTagRegex = /<(?:GContainer|Container):Item\b[\s\S]*?(?:<\/(?:GContainer|Container):Item>|\/>)/gi
  while ((match = itemTagRegex.exec(searchScope)) !== null) {
    itemBlocks.push(match[0])
  }

  for (const block of itemBlocks) {
    const isGainMapAttr =
      /(?:GContainer:ItemSemantic|Container:ItemSemantic|Item:Semantic)\s*=\s*["']GainMap["']/i.test(
        block,
      )
    const isGainMapElem =
      /<(?:GContainer:ItemSemantic|Container:ItemSemantic|Item:Semantic)\b[^>]*>\s*GainMap\s*<\/(?:GContainer:ItemSemantic|Container:ItemSemantic|Item:Semantic)>/i.test(
        block,
      )

    if (!isGainMapAttr && !isGainMapElem) {
      continue
    }

    const lenAttrMatch = block.match(
      /(?:GContainer:ItemLength|Container:ItemLength|Item:Length)\s*=\s*["'](\d+)["']/i,
    )
    const lenElemMatch = block.match(
      /<(?:GContainer:ItemLength|Container:ItemLength|Item:Length)\b[^>]*>\s*(\d+)\s*<\/(?:GContainer:ItemLength|Container:ItemLength|Item:Length)>/i,
    )
    const lenRaw = lenAttrMatch?.[1] ?? lenElemMatch?.[1] ?? null
    const parsedLen = lenRaw !== null ? Number.parseInt(lenRaw, 10) : NaN
    const gainMapLength = Number.isInteger(parsedLen) && parsedLen > 0 ? parsedLen : null

    return {
      hasGainMapItem: true,
      gainMapLength,
      hasHdrgmVersion,
    }
  }

  return {
    hasGainMapItem: false,
    gainMapLength: null,
    hasHdrgmVersion,
  }
}

function parseMpfCandidates(
  jpegBytes: Uint8Array,
  mpfSegment: JpegHeaderSegment,
  minOffset: number,
): Uint8Array[] {
  const payload = mpfSegment.payload
  if (payload.length < 12 || !matchesAscii(payload, 0, MPF_APP2_PREFIX)) {
    return []
  }

  const mpfTiffStart = mpfSegment.payloadStart + MPF_APP2_PREFIX.length
  const tiffLen = payload.length - MPF_APP2_PREFIX.length
  if (tiffLen < 8) {
    return []
  }

  let le: boolean
  if (payload[4] === 0x49 && payload[5] === 0x49) {
    le = true
  } else if (payload[4] === 0x4d && payload[5] === 0x4d) {
    le = false
  } else {
    return []
  }

  const view = new DataView(jpegBytes.buffer, jpegBytes.byteOffset + mpfTiffStart, tiffLen)
  if (view.getUint16(2, le) !== 42) {
    return []
  }

  const ifd0Rel = view.getUint32(4, le)
  if (ifd0Rel < 8 || ifd0Rel + 2 > tiffLen) {
    return []
  }

  const rawCount = view.getUint16(ifd0Rel, le)
  const maxEntries = Math.floor((tiffLen - (ifd0Rel + 2)) / 12)
  const entryCount = Math.min(rawCount, maxEntries)

  let numImages = 0
  let mpEntryOffsetRel: number | null = null
  let mpEntryBytesLen = 0

  for (let i = 0; i < entryCount; i++) {
    const pos = ifd0Rel + 2 + i * 12
    const tag = view.getUint16(pos, le)
    const count = view.getUint32(pos + 4, le)
    if (tag === 0xb001) {
      numImages = view.getUint32(pos + 8, le)
    } else if (tag === 0xb002) {
      mpEntryBytesLen = count
      mpEntryOffsetRel = view.getUint32(pos + 8, le)
    }
  }

  if (mpEntryOffsetRel === null || mpEntryOffsetRel < 8) {
    return []
  }

  const entryCapacity = Math.floor((tiffLen - mpEntryOffsetRel) / 16)
  const countFromBytes = Math.floor(mpEntryBytesLen / 16)
  const totalImages = Math.min(numImages > 0 ? numImages : countFromBytes, countFromBytes, entryCapacity)

  const candidates: Uint8Array[] = []
  for (let i = 1; i < totalImages; i++) {
    const entryPos = mpEntryOffsetRel + i * 16
    const size = view.getUint32(entryPos + 4, le)
    const offset = view.getUint32(entryPos + 8, le)
    if (offset === 0 || size < 4) {
      continue
    }

    const absStart = mpfTiffStart + offset
    const absEnd = absStart + size
    if (
      absStart >= minOffset &&
      absEnd <= jpegBytes.length &&
      jpegBytes[absStart] === 0xff &&
      jpegBytes[absStart + 1] === 0xd8
    ) {
      candidates.push(jpegBytes.subarray(absStart, absEnd))
    }
  }

  return candidates
}

function readXmpScalarText(xmpXml: string, localName: string): string | null {
  const attrRegex = new RegExp(`hdrgm:${localName}\\s*=\\s*["']([^"']+)["']`, 'i')
  const attrMatch = xmpXml.match(attrRegex)
  if (attrMatch && attrMatch[1].trim().length > 0) {
    return attrMatch[1].trim()
  }

  const elemRegex = new RegExp(`<hdrgm:${localName}\\b[^>]*>([\\s\\S]*?)<\\/hdrgm:${localName}>`, 'i')
  const elemMatch = xmpXml.match(elemRegex)
  if (!elemMatch) {
    return null
  }

  const inner = elemMatch[1].trim()
  if (!inner) {
    return null
  }

  // Handle multi-channel <rdf:Seq><rdf:li>...</rdf:li></rdf:Seq>
  const liValues: string[] = []
  const liRegex = /<rdf:li\b[^>]*>([^<]+)<\/rdf:li>/gi
  let liMatch: RegExpExecArray | null
  while ((liMatch = liRegex.exec(inner)) !== null) {
    const val = liMatch[1].trim()
    if (val) {
      liValues.push(val)
    }
  }
  if (liValues.length > 0) {
    const nums = liValues.map((v) => Number(v)).filter((n) => Number.isFinite(n))
    if (nums.length > 0) {
      const avg = nums.reduce((sum, n) => sum + n, 0) / nums.length
      return String(avg)
    }
    return liValues[0]
  }

  const stripped = inner.replace(/<[^>]+>/g, '').trim()
  return stripped.length > 0 ? stripped : null
}

function readXmpNumber(xmpXml: string, localName: string, fallback: number): number {
  const raw = readXmpScalarText(xmpXml, localName)
  if (raw === null) {
    return fallback
  }
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

function readXmpBoolean(xmpXml: string, localName: string, fallback: boolean): boolean {
  const raw = readXmpScalarText(xmpXml, localName)
  if (raw === null) {
    return fallback
  }
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') {
    return true
  }
  if (normalized === 'false' || normalized === '0') {
    return false
  }
  return fallback
}

function parseHdrgmMetadataFromXmp(xmpXml: string): {
  metadata: UltraHdrGainMapMetadata
  hasHdrgmTags: boolean
} {
  const hasHdrgmTags =
    /hdrgm:(?:Version|GainMapMin|GainMapMax|Gamma|OffsetSDR|OffsetHDR|HDRCapacityMin|HDRCapacityMax|BaseRenditionIsHDR)\b/i.test(
      xmpXml,
    )

  const metadata: UltraHdrGainMapMetadata = {
    gainMapMin: readXmpNumber(xmpXml, 'GainMapMin', DEFAULT_GAIN_MAP_METADATA.gainMapMin),
    gainMapMax: readXmpNumber(xmpXml, 'GainMapMax', DEFAULT_GAIN_MAP_METADATA.gainMapMax),
    gamma: readXmpNumber(xmpXml, 'Gamma', DEFAULT_GAIN_MAP_METADATA.gamma),
    offsetSdr: readXmpNumber(xmpXml, 'OffsetSDR', DEFAULT_GAIN_MAP_METADATA.offsetSdr),
    offsetHdr: readXmpNumber(xmpXml, 'OffsetHDR', DEFAULT_GAIN_MAP_METADATA.offsetHdr),
    hdrCapacityMin: readXmpNumber(
      xmpXml,
      'HDRCapacityMin',
      DEFAULT_GAIN_MAP_METADATA.hdrCapacityMin,
    ),
    hdrCapacityMax: readXmpNumber(
      xmpXml,
      'HDRCapacityMax',
      DEFAULT_GAIN_MAP_METADATA.hdrCapacityMax,
    ),
    baseRenditionIsHdr: readXmpBoolean(
      xmpXml,
      'BaseRenditionIsHDR',
      DEFAULT_GAIN_MAP_METADATA.baseRenditionIsHdr,
    ),
  }

  return { metadata, hasHdrgmTags }
}

function inspectGainMapJpeg(candidate: Uint8Array): {
  layout: ParsedJpegLayout
  metadata: UltraHdrGainMapMetadata
  gainMapXmpXml: string | null
  isoGainMapPayload: Uint8Array | null
  hasHdrgmTags: boolean
} | null {
  const layout = parseJpegLayout(candidate, 0)
  if (!layout) {
    return null
  }

  let gainMapXmpXml: string | null = null
  let isoGainMapPayload: Uint8Array | null = null

  for (const seg of layout.headerSegments) {
    if (
      seg.marker === 0xe1 &&
      gainMapXmpXml === null &&
      matchesAscii(seg.payload, 0, XMP_APP1_PREFIX)
    ) {
      gainMapXmpXml = decodeUtf8(seg.payload.subarray(XMP_APP1_PREFIX.length))
    } else if (
      seg.marker === 0xe2 &&
      isoGainMapPayload === null &&
      matchesAscii(seg.payload, 0, ISO_GAINMAP_APP2_PREFIX)
    ) {
      isoGainMapPayload = seg.payload.slice()
    }
  }

  const parsedMeta = gainMapXmpXml
    ? parseHdrgmMetadataFromXmp(gainMapXmpXml)
    : { metadata: { ...DEFAULT_GAIN_MAP_METADATA }, hasHdrgmTags: false }

  return {
    layout,
    metadata: parsedMeta.metadata,
    gainMapXmpXml,
    isoGainMapPayload,
    hasHdrgmTags: parsedMeta.hasHdrgmTags,
  }
}

function findNextJpegAfter(bytes: Uint8Array, startOffset: number): Uint8Array | null {
  const searchLimit = Math.min(bytes.length - 4, startOffset + 1024 * 1024)
  for (let i = Math.max(0, startOffset); i <= searchLimit; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      const layout = parseJpegLayout(bytes, i)
      if (layout) {
        return bytes.subarray(i, layout.eoiEnd)
      }
    }
  }
  return null
}

/**
 * Detects an Ultra HDR / ISO 21496-1 Gain Map JPEG inside a JPEG byte buffer.
 * Returns `null` gracefully for standard SDR JPEGs, non-JPEGs, or corrupted inputs.
 */
export function detectUltraHdrGainMap(jpegBytes: Uint8Array): UltraHdrInfo | null {
  try {
    if (!(jpegBytes instanceof Uint8Array) || jpegBytes.length < 8) {
      return null
    }
    const primaryLayout = parseJpegLayout(jpegBytes, 0)
    if (!primaryLayout) {
      return null
    }

    let hasGContainerGainMap = false
    let gContainerLength: number | null = null
    let hasPrimaryHdrgm = false
    const mpfCandidates: Uint8Array[] = []

    for (const seg of primaryLayout.headerSegments) {
      if (seg.marker === 0xe1 && matchesAscii(seg.payload, 0, XMP_APP1_PREFIX)) {
        const xml = decodeUtf8(seg.payload.subarray(XMP_APP1_PREFIX.length))
        const info = extractPrimaryGContainerInfo(xml)
        if (info.hasGainMapItem) {
          hasGContainerGainMap = true
          if (info.gainMapLength !== null) {
            gContainerLength = info.gainMapLength
          }
        }
        if (info.hasHdrgmVersion) {
          hasPrimaryHdrgm = true
        }
      } else if (seg.marker === 0xe2 && matchesAscii(seg.payload, 0, MPF_APP2_PREFIX)) {
        const found = parseMpfCandidates(jpegBytes, seg, primaryLayout.eoiEnd)
        for (const c of found) {
          mpfCandidates.push(c)
        }
      }
    }

    if (primaryLayout.eoiEnd >= jpegBytes.length) {
      return null
    }

    // Collect candidate GainMap slices in priority order
    const candidates: Uint8Array[] = [...mpfCandidates]

    if (gContainerLength !== null) {
      const fromEoiEnd = primaryLayout.eoiEnd + gContainerLength
      if (
        fromEoiEnd <= jpegBytes.length &&
        jpegBytes[primaryLayout.eoiEnd] === 0xff &&
        jpegBytes[primaryLayout.eoiEnd + 1] === 0xd8
      ) {
        candidates.push(jpegBytes.subarray(primaryLayout.eoiEnd, fromEoiEnd))
      }

      const fromTailStart = jpegBytes.length - gContainerLength
      if (
        fromTailStart >= primaryLayout.eoiEnd &&
        fromTailStart + 4 <= jpegBytes.length &&
        jpegBytes[fromTailStart] === 0xff &&
        jpegBytes[fromTailStart + 1] === 0xd8
      ) {
        candidates.push(jpegBytes.subarray(fromTailStart, jpegBytes.length))
      }
    }

    const scannedNext = findNextJpegAfter(jpegBytes, primaryLayout.eoiEnd)
    if (scannedNext) {
      candidates.push(scannedNext)
    }

    let fallbackCandidate: ReturnType<typeof inspectGainMapJpeg> & { slice: Uint8Array } | null = null

    for (const candidate of candidates) {
      const inspected = inspectGainMapJpeg(candidate)
      if (!inspected) {
        continue
      }

      const cleanSlice = candidate.subarray(0, inspected.layout.eoiEnd)
      if (inspected.hasHdrgmTags || inspected.isoGainMapPayload !== null) {
        return {
          gainMapJpegBytes: cleanSlice.slice(),
          metadata: inspected.metadata,
          gainMapXmpXml: inspected.gainMapXmpXml,
          isoGainMapPayload: inspected.isoGainMapPayload,
        }
      }

      if (fallbackCandidate === null && (hasGContainerGainMap || hasPrimaryHdrgm)) {
        fallbackCandidate = { ...inspected, slice: cleanSlice }
      }
    }

    if (fallbackCandidate !== null && (hasGContainerGainMap || hasPrimaryHdrgm)) {
      return {
        gainMapJpegBytes: fallbackCandidate.slice.slice(),
        metadata: fallbackCandidate.metadata,
        gainMapXmpXml: fallbackCandidate.gainMapXmpXml,
        isoGainMapPayload: fallbackCandidate.isoGainMapPayload,
      }
    }

    return null
  } catch {
    return null
  }
}

/**
 * Computes the 0..255 SDR-neutral GainMap pixel value corresponding to gain = 0 EV (1x linear).
 */
export function computeNeutralGainMapLevel(
  meta: Pick<UltraHdrGainMapMetadata, 'gainMapMin' | 'gainMapMax' | 'gamma'>,
): number {
  const min = Number.isFinite(meta.gainMapMin) ? meta.gainMapMin : 0
  const max = Number.isFinite(meta.gainMapMax) ? meta.gainMapMax : 0
  const gamma = Number.isFinite(meta.gamma) ? meta.gamma : 1

  if (max <= min) {
    return 0
  }

  const t = Math.min(1, Math.max(0, (0 - min) / (max - min)))
  return Math.round(255 * Math.pow(t, 1 / Math.max(0.01, gamma)))
}

function formatXmpFloat(value: number, fallback: number): string {
  const safe = Number.isFinite(value) ? value : fallback
  const normalized = Object.is(safe, -0) ? 0 : safe
  return String(Number(normalized.toFixed(6)))
}

function buildApp1XmpSegment(xmpXml: string): Uint8Array | null {
  const xmlBytes = encodeUtf8(xmpXml)
  const payloadLen = XMP_APP1_PREFIX.length + xmlBytes.length
  if (payloadLen > MAX_JPEG_SEGMENT_PAYLOAD) {
    return null
  }
  const segLen = 2 + payloadLen
  const seg = new Uint8Array(2 + segLen)
  seg[0] = 0xff
  seg[1] = 0xe1
  seg[2] = (segLen >>> 8) & 0xff
  seg[3] = segLen & 0xff
  writeAscii(seg, 4, XMP_APP1_PREFIX)
  seg.set(xmlBytes, 4 + XMP_APP1_PREFIX.length)
  return seg
}

function buildGainMapXmpXml(metadata: UltraHdrGainMapMetadata): string {
  const gainMapMin = formatXmpFloat(metadata.gainMapMin, DEFAULT_GAIN_MAP_METADATA.gainMapMin)
  const gainMapMax = formatXmpFloat(metadata.gainMapMax, DEFAULT_GAIN_MAP_METADATA.gainMapMax)
  const gamma = formatXmpFloat(metadata.gamma, DEFAULT_GAIN_MAP_METADATA.gamma)
  const offsetSdr = formatXmpFloat(metadata.offsetSdr, DEFAULT_GAIN_MAP_METADATA.offsetSdr)
  const offsetHdr = formatXmpFloat(metadata.offsetHdr, DEFAULT_GAIN_MAP_METADATA.offsetHdr)
  const hdrCapacityMin = formatXmpFloat(
    metadata.hdrCapacityMin,
    DEFAULT_GAIN_MAP_METADATA.hdrCapacityMin,
  )
  const hdrCapacityMax = formatXmpFloat(
    metadata.hdrCapacityMax,
    DEFAULT_GAIN_MAP_METADATA.hdrCapacityMax,
  )
  const baseIsHdr = metadata.baseRenditionIsHdr ? 'True' : 'False'

  return [
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about=""',
    '    xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"',
    '    hdrgm:Version="1.0"',
    `    hdrgm:GainMapMin="${gainMapMin}"`,
    `    hdrgm:GainMapMax="${gainMapMax}"`,
    `    hdrgm:Gamma="${gamma}"`,
    `    hdrgm:OffsetSDR="${offsetSdr}"`,
    `    hdrgm:OffsetHDR="${offsetHdr}"`,
    `    hdrgm:HDRCapacityMin="${hdrCapacityMin}"`,
    `    hdrgm:HDRCapacityMax="${hdrCapacityMax}"`,
    `    hdrgm:BaseRenditionIsHDR="${baseIsHdr}"/>`,
    ' </rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n')
}

function buildPrimaryXmpXml(gainMapByteLength: number): string {
  return [
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about=""',
    '    xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"',
    '    xmlns:GContainer="http://ns.google.com/photos/1.0/container/"',
    '    xmlns:Container="http://ns.google.com/photos/1.0/container/"',
    '    xmlns:Item="http://ns.google.com/photos/1.0/container/item/"',
    '    hdrgm:Version="1.0">',
    '   <GContainer:Directory>',
    '    <rdf:Seq>',
    '     <rdf:li rdf:parseType="Resource">',
    '      <Container:Item',
    '        Item:Semantic="Primary"',
    '        Item:Mime="image/jpeg"/>',
    '     </rdf:li>',
    '     <rdf:li rdf:parseType="Resource">',
    '      <Container:Item',
    '        Item:Semantic="GainMap"',
    '        Item:Mime="image/jpeg"',
    `        Item:Length="${gainMapByteLength}"/>`,
    '     </rdf:li>',
    '    </rdf:Seq>',
    '   </GContainer:Directory>',
    '  </rdf:Description>',
    ' </rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n')
}

function buildIsoGainMapApp2Segment(isoGainMapPayload: Uint8Array): Uint8Array | null {
  if (!(isoGainMapPayload instanceof Uint8Array) || isoGainMapPayload.length === 0) {
    return null
  }
  const hasPrefix = matchesAscii(isoGainMapPayload, 0, ISO_GAINMAP_APP2_PREFIX)
  const fullPayload = hasPrefix
    ? isoGainMapPayload
    : concatBytes([encodeUtf8(ISO_GAINMAP_APP2_PREFIX), isoGainMapPayload])

  if (fullPayload.length > MAX_JPEG_SEGMENT_PAYLOAD) {
    return null
  }

  const segLen = 2 + fullPayload.length
  const seg = new Uint8Array(2 + segLen)
  seg[0] = 0xff
  seg[1] = 0xe2
  seg[2] = (segLen >>> 8) & 0xff
  seg[3] = segLen & 0xff
  seg.set(fullPayload, 4)
  return seg
}

function buildMpfApp2Segment(
  primaryTotalLen: number,
  gainMapLen: number,
  mpfTiffStart: number,
): Uint8Array {
  // 2 (marker) + 2 (segLen) + 4 ("MPF\0") + 8 (TIFF header) + 2 (count) + 3*12 (entries) + 4 (nextIFD) + 32 (2 MPEntries) = 90 bytes
  const segLen = 88
  const seg = new Uint8Array(2 + segLen)
  const view = new DataView(seg.buffer)

  seg[0] = 0xff
  seg[1] = 0xe2
  view.setUint16(2, segLen, false)
  writeAscii(seg, 4, MPF_APP2_PREFIX)

  // Big-Endian TIFF header starts at byte 8 inside segment
  const tiff = 8
  writeAscii(seg, tiff, 'MM')
  view.setUint16(tiff + 2, 0x002a, false)
  view.setUint32(tiff + 4, 8, false) // IFD0 offset = 8

  // MP Index IFD at TIFF + 8
  const ifd = tiff + 8
  view.setUint16(ifd, 3, false) // 3 tags: 0xB000, 0xB001, 0xB002

  // Tag 0xB000: MPFVersion = "0100" (UNDEFINED, count 4)
  const e0 = ifd + 2
  view.setUint16(e0, 0xb000, false)
  view.setUint16(e0 + 2, 7, false)
  view.setUint32(e0 + 4, 4, false)
  writeAscii(seg, e0 + 8, '0100')

  // Tag 0xB001: NumberOfImages = 2 (LONG, count 1)
  const e1 = ifd + 2 + 12
  view.setUint16(e1, 0xb001, false)
  view.setUint16(e1 + 2, 4, false)
  view.setUint32(e1 + 4, 1, false)
  view.setUint32(e1 + 8, 2, false)

  // Tag 0xB002: MPEntry (UNDEFINED, count 32, offset = 50 relative to TIFF header)
  const e2 = ifd + 2 + 24
  view.setUint16(e2, 0xb002, false)
  view.setUint16(e2 + 2, 7, false)
  view.setUint32(e2 + 4, 32, false)
  view.setUint32(e2 + 8, 50, false)

  // Next IFD offset = 0
  view.setUint32(ifd + 2 + 36, 0, false)

  // MPEntry 0: Primary JPEG
  const mp0 = tiff + 50
  view.setUint32(mp0, 0x030000, false)
  view.setUint32(mp0 + 4, primaryTotalLen >>> 0, false)
  view.setUint32(mp0 + 8, 0, false)
  view.setUint16(mp0 + 12, 0, false)
  view.setUint16(mp0 + 14, 0, false)

  // MPEntry 1: GainMap JPEG
  const mp1 = mp0 + 16
  const gainMapOffsetFromMpfTiff = Math.max(0, primaryTotalLen - mpfTiffStart)
  view.setUint32(mp1, 0x000000, false)
  view.setUint32(mp1 + 4, gainMapLen >>> 0, false)
  view.setUint32(mp1 + 8, gainMapOffsetFromMpfTiff >>> 0, false)
  view.setUint16(mp1 + 12, 0, false)
  view.setUint16(mp1 + 14, 0, false)

  return seg
}

function prepareFinalGainMap(framedGainMapJpegBytes: Uint8Array, hdrInfo: UltraHdrInfo): Uint8Array | null {
  const layout = parseJpegLayout(framedGainMapJpegBytes, 0)
  if (!layout || !layout.tailFromSos) {
    return null
  }

  const otherSegments: Uint8Array[] = []
  for (const seg of layout.headerSegments) {
    if (layout.app0Segment && seg.fullSegment === layout.app0Segment) {
      continue
    }
    if (seg.marker === 0xe1 && matchesAscii(seg.payload, 0, XMP_APP1_PREFIX)) {
      continue
    }
    if (seg.marker === 0xe2 && matchesAscii(seg.payload, 0, ISO_GAINMAP_APP2_PREFIX)) {
      continue
    }
    otherSegments.push(seg.fullSegment)
  }

  const hdrgmXml = buildGainMapXmpXml(hdrInfo.metadata)
  const hdrgmApp1 = buildApp1XmpSegment(hdrgmXml)
  const isoApp2 = hdrInfo.isoGainMapPayload
    ? buildIsoGainMapApp2Segment(hdrInfo.isoGainMapPayload)
    : null

  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])]
  if (layout.app0Segment) {
    parts.push(layout.app0Segment)
  }
  if (hdrgmApp1) {
    parts.push(hdrgmApp1)
  }
  if (isoApp2) {
    parts.push(isoApp2)
  }
  for (const seg of otherSegments) {
    parts.push(seg)
  }
  parts.push(layout.tailFromSos)

  return concatBytes(parts)
}

/**
 * Combines a framed SDR primary JPEG and a framed GainMap JPEG into a spec-compliant
 * Ultra HDR JPEG containing GContainer XMP, hdrgm XMP, optional ISO 21496-1 APP2,
 * and Big-Endian MPF APP2 directory offsets.
 */
export function assembleUltraHdrJpeg(
  primaryJpegBytes: Uint8Array,
  framedGainMapJpegBytes: Uint8Array,
  hdrInfo: UltraHdrInfo,
): Uint8Array {
  const primaryLayout = parseJpegLayout(primaryJpegBytes, 0)
  if (!primaryLayout || !primaryLayout.tailFromSos) {
    return primaryJpegBytes
  }

  const finalGainMap = prepareFinalGainMap(framedGainMapJpegBytes, hdrInfo)
  if (!finalGainMap) {
    return primaryJpegBytes
  }

  const primaryXmpXml = buildPrimaryXmpXml(finalGainMap.length)
  const primaryXmpApp1 = buildApp1XmpSegment(primaryXmpXml)

  const exifSegments: Uint8Array[] = []
  const iccSegments: Uint8Array[] = []
  const remainingSegments: Uint8Array[] = []

  for (const seg of primaryLayout.headerSegments) {
    if (primaryLayout.app0Segment && seg.fullSegment === primaryLayout.app0Segment) {
      continue
    }
    if (seg.marker === 0xe1 && matchesAscii(seg.payload, 0, XMP_APP1_PREFIX)) {
      continue
    }
    if (seg.marker === 0xe2 && matchesAscii(seg.payload, 0, MPF_APP2_PREFIX)) {
      continue
    }
    if (seg.marker === 0xe1 && matchesAscii(seg.payload, 0, EXIF_APP1_PREFIX)) {
      exifSegments.push(seg.fullSegment)
      continue
    }
    if (seg.marker === 0xe2 && matchesAscii(seg.payload, 0, ICC_APP2_PREFIX)) {
      iccSegments.push(seg.fullSegment)
      continue
    }
    remainingSegments.push(seg.fullSegment)
  }

  const prefixParts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])]
  if (primaryLayout.app0Segment) {
    prefixParts.push(primaryLayout.app0Segment)
  }
  for (const seg of exifSegments) {
    prefixParts.push(seg)
  }
  if (primaryXmpApp1) {
    prefixParts.push(primaryXmpApp1)
  }
  for (const seg of iccSegments) {
    prefixParts.push(seg)
  }

  let bytesBeforeMpf = 0
  for (const part of prefixParts) {
    bytesBeforeMpf += part.length
  }

  let bytesAfterMpf = primaryLayout.tailFromSos.length
  for (const seg of remainingSegments) {
    bytesAfterMpf += seg.length
  }

  const mpfSegLength = 90
  const primaryTotalLen = bytesBeforeMpf + mpfSegLength + bytesAfterMpf
  const mpfTiffStart = bytesBeforeMpf + 8
  const mpfSegment = buildMpfApp2Segment(primaryTotalLen, finalGainMap.length, mpfTiffStart)

  const updatedPrimary = concatBytes([
    ...prefixParts,
    mpfSegment,
    ...remainingSegments,
    primaryLayout.tailFromSos,
  ])

  return concatBytes([updatedPrimary, finalGainMap])
}

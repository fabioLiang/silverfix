const RAW_FILE_EXT_PATTERN = /\.(arw|cr2|cr3|nef|dng|raf|rw2|orf|pef|srw)$/i
const RAF_MAGIC = 'FUJIFILMCCD-RAW '
const MAX_FALLBACK_SCAN_BYTES = 4 * 1024 * 1024

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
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

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  const s = Math.max(0, start)
  const e = Math.min(bytes.length, end)
  let out = ''
  for (let i = s; i < e; i++) {
    out += String.fromCharCode(bytes[i])
  }
  return out
}

function isJpegStart(bytes: Uint8Array, offset: number): boolean {
  return (
    offset >= 0 &&
    offset + 3 < bytes.length &&
    bytes[offset] === 0xff &&
    bytes[offset + 1] === 0xd8 &&
    bytes[offset + 2] === 0xff &&
    bytes[offset + 3] !== 0x00
  )
}

/**
 * Finds the EOI (`0xFF 0xD9`) end offset of a JPEG starting at `start` within `[start, maxEnd]`.
 */
function findJpegEnd(bytes: Uint8Array, start: number, maxEnd = bytes.length): number | null {
  if (!isJpegStart(bytes, start)) {
    return null
  }
  const limit = Math.min(bytes.length, maxEnd)
  let pos = start + 2
  let inEntropyScan = false

  while (pos < limit) {
    if (inEntropyScan) {
      if (bytes[pos] !== 0xff) {
        pos++
        continue
      }
      while (pos < limit && bytes[pos] === 0xff) {
        pos++
      }
      if (pos >= limit) {
        break
      }
      const marker = bytes[pos++]
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue
      }
      if (marker === 0xd9) {
        return pos
      }
      if (marker === 0x01 || marker === 0xd8) {
        continue
      }
      if (pos + 2 > limit) {
        break
      }
      const segLen = (bytes[pos] << 8) | bytes[pos + 1]
      if (segLen < 2 || pos + segLen > limit) {
        break
      }
      pos += segLen
      inEntropyScan =
        marker === 0xda ||
        marker === 0xc4 ||
        marker === 0xdb ||
        marker === 0xdd ||
        (marker >= 0xe0 && marker <= 0xef)
      continue
    }

    if (bytes[pos] !== 0xff) {
      break
    }
    while (pos < limit && bytes[pos] === 0xff) {
      pos++
    }
    if (pos >= limit) {
      break
    }
    const marker = bytes[pos++]
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue
    }
    if (marker === 0xd9) {
      return pos
    }
    if (pos + 2 > limit) {
      break
    }
    const segLen = (bytes[pos] << 8) | bytes[pos + 1]
    if (segLen < 2 || pos + segLen > limit) {
      break
    }
    pos += segLen
    if (marker === 0xda) {
      inEntropyScan = true
    }
  }

  return null
}

function extractCleanJpegCandidate(
  bytes: Uint8Array,
  start: number,
  hintedLength?: number,
): Uint8Array | null {
  if (!isJpegStart(bytes, start)) {
    return null
  }
  if (
    typeof hintedLength === 'number' &&
    Number.isInteger(hintedLength) &&
    hintedLength >= 4 &&
    start + hintedLength <= bytes.length
  ) {
    const end = start + hintedLength
    if (bytes[end - 2] === 0xff && bytes[end - 1] === 0xd9) {
      return bytes.slice(start, end)
    }
  }

  const end = findJpegEnd(bytes, start)
  if (end !== null && end > start + 3) {
    return bytes.slice(start, end)
  }

  return null
}

function pickLargestCandidate(candidates: Uint8Array[]): Uint8Array | null {
  let best: Uint8Array | null = null
  for (const candidate of candidates) {
    if (candidate.length >= 4 && (!best || candidate.length > best.length)) {
      best = candidate
    }
  }
  return best
}

function extractRafPreview(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 92 || !matchesAscii(bytes, 0, RAF_MAGIC)) {
    return null
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jpegOffset = view.getUint32(84, false)
  const jpegLength = view.getUint32(88, false)
  if (jpegOffset < 92 || jpegLength < 4 || jpegOffset + jpegLength > bytes.length) {
    return null
  }
  return extractCleanJpegCandidate(bytes, jpegOffset, jpegLength)
}

function isIsobmffCr3Header(bytes: Uint8Array, fileName?: string): boolean {
  if (bytes.length < 16) {
    return false
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const firstSize = view.getUint32(0, false)
  const firstType = readAscii(bytes, 4, 8)
  if (firstType === 'ftyp' && firstSize >= 12 && firstSize <= bytes.length) {
    const majorBrand = readAscii(bytes, 8, 12)
    if (majorBrand === 'crx ') {
      return true
    }
    for (let p = 16; p + 4 <= Math.min(firstSize, 64); p += 4) {
      if (readAscii(bytes, p, p + 4) === 'crx ') {
        return true
      }
    }
    if (fileName && /\.cr3$/i.test(fileName.trim())) {
      return true
    }
  }
  if (firstType === 'moov' && firstSize >= 8 && firstSize <= bytes.length) {
    return Boolean(fileName && /\.cr3$/i.test(fileName.trim()))
  }
  return false
}

const ISOBMFF_CONTAINER_BOXES = new Set([
  'moov',
  'trak',
  'mdia',
  'minf',
  'stbl',
  'udta',
  'meta',
])

function looksLikeIsobmffBox(bytes: Uint8Array, offset: number, limit: number): boolean {
  if (offset + 8 > limit) {
    return false
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const size = view.getUint32(offset, false)
  if (size !== 0 && size !== 1 && (size < 8 || offset + size > limit)) {
    return false
  }
  for (let i = 4; i < 8; i++) {
    const code = bytes[offset + i]
    if (code < 0x20 || code > 0x7e) {
      return false
    }
  }
  return true
}

function extractCr3Preview(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const candidates: Uint8Array[] = []

  const walkBoxes = (
    start: number,
    end: number,
    depth: number,
    stblState?: { chunkOffsets: number[]; sampleSizes: number[] },
  ): void => {
    if (depth > 16) {
      return
    }
    let pos = start
    while (pos + 8 <= end) {
      const size32 = view.getUint32(pos, false)
      const boxType = readAscii(bytes, pos + 4, pos + 8)
      let headerSize = 8
      let boxSize = size32

      if (size32 === 1) {
        if (pos + 16 > end) {
          break
        }
        const size64 = Number(view.getBigUint64(pos + 8, false))
        if (!Number.isSafeInteger(size64) || size64 < 16) {
          break
        }
        boxSize = size64
        headerSize = 16
      } else if (size32 === 0) {
        boxSize = end - pos
      }

      if (boxSize < headerSize || pos + boxSize > end) {
        break
      }

      const payloadStart = pos + headerSize
      const boxEnd = pos + boxSize

      if (boxType === 'PRVW' || boxType === 'THMB') {
        const scanEnd = Math.min(boxEnd - 3, payloadStart + 64)
        for (let j = payloadStart; j <= scanEnd; j++) {
          if (isJpegStart(bytes, j)) {
            const subEnd = findJpegEnd(bytes, j, boxEnd)
            if (subEnd !== null) {
              candidates.push(bytes.slice(j, subEnd))
            }
            break
          }
        }
      } else if (boxType === 'stco' && stblState && payloadStart + 8 <= boxEnd) {
        const count = view.getUint32(payloadStart + 4, false)
        const maxEntries = Math.floor((boxEnd - (payloadStart + 8)) / 4)
        const safeCount = Math.min(count, maxEntries, 4096)
        for (let i = 0; i < safeCount; i++) {
          stblState.chunkOffsets.push(view.getUint32(payloadStart + 8 + i * 4, false))
        }
      } else if (boxType === 'co64' && stblState && payloadStart + 8 <= boxEnd) {
        const count = view.getUint32(payloadStart + 4, false)
        const maxEntries = Math.floor((boxEnd - (payloadStart + 8)) / 8)
        const safeCount = Math.min(count, maxEntries, 4096)
        for (let i = 0; i < safeCount; i++) {
          const offset64 = Number(view.getBigUint64(payloadStart + 8 + i * 8, false))
          if (Number.isSafeInteger(offset64)) {
            stblState.chunkOffsets.push(offset64)
          }
        }
      } else if (boxType === 'stsz' && stblState && payloadStart + 12 <= boxEnd) {
        const sampleSize = view.getUint32(payloadStart + 4, false)
        const sampleCount = view.getUint32(payloadStart + 8, false)
        if (sampleSize > 0) {
          for (let i = 0; i < Math.min(sampleCount, 4096); i++) {
            stblState.sampleSizes.push(sampleSize)
          }
        } else {
          const maxEntries = Math.floor((boxEnd - (payloadStart + 12)) / 4)
          const safeCount = Math.min(sampleCount, maxEntries, 4096)
          for (let i = 0; i < safeCount; i++) {
            stblState.sampleSizes.push(view.getUint32(payloadStart + 12 + i * 4, false))
          }
        }
      } else if (boxType === 'uuid') {
        const childStart = payloadStart + 16
        if (childStart + 8 <= boxEnd && looksLikeIsobmffBox(bytes, childStart, boxEnd)) {
          walkBoxes(childStart, boxEnd, depth + 1, stblState)
        }
      } else if (ISOBMFF_CONTAINER_BOXES.has(boxType)) {
        if (boxType === 'stbl') {
          const trackStbl = { chunkOffsets: [] as number[], sampleSizes: [] as number[] }
          walkBoxes(payloadStart, boxEnd, depth + 1, trackStbl)
          const pairCount = Math.min(trackStbl.chunkOffsets.length, trackStbl.sampleSizes.length)
          for (let i = 0; i < pairCount; i++) {
            const off = trackStbl.chunkOffsets[i]
            const sz = trackStbl.sampleSizes[i]
            if (off > 0 && sz >= 4 && off + sz <= bytes.length && isJpegStart(bytes, off)) {
              const candidate = extractCleanJpegCandidate(bytes, off, sz)
              if (candidate) {
                candidates.push(candidate)
              }
            }
          }
        } else if (boxType === 'meta') {
          const childStart =
            payloadStart + 12 <= boxEnd && looksLikeIsobmffBox(bytes, payloadStart + 4, boxEnd)
              ? payloadStart + 4
              : payloadStart
          walkBoxes(childStart, boxEnd, depth + 1, stblState)
        } else {
          walkBoxes(payloadStart, boxEnd, depth + 1, stblState)
        }
      }

      pos += boxSize
    }
  }

  walkBoxes(0, bytes.length, 0)
  return pickLargestCandidate(candidates)
}

function isTiffRawHeader(bytes: Uint8Array): { le: boolean; ifd0Offset: number } | null {
  if (bytes.length < 12) {
    return null
  }
  let le: boolean
  if (bytes[0] === 0x49 && bytes[1] === 0x49) {
    le = true
  } else if (bytes[0] === 0x4d && bytes[1] === 0x4d) {
    le = false
  } else {
    return null
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const magic = view.getUint16(2, le)
  // Standard TIFF (42), Olympus ORF (0x4F52 / 0x5352), Panasonic RW2 (0x0055)
  if (magic !== 42 && magic !== 0x4f52 && magic !== 0x5352 && magic !== 0x0055) {
    return null
  }
  const ifd0Offset = view.getUint32(4, le)
  if (ifd0Offset < 8 || ifd0Offset + 2 > bytes.length) {
    return null
  }
  return { le, ifd0Offset }
}

function readTiffUintArray(
  view: DataView,
  bytesLen: number,
  entryPos: number,
  type: number,
  count: number,
  le: boolean,
): number[] {
  if (count <= 0 || count > 65536) {
    return []
  }
  const elemSize = TIFF_TYPE_SIZES[type]
  if (!elemSize) {
    return []
  }

  const readScalar = (pos: number): number | null => {
    if (type === 1 && pos + 1 <= bytesLen) {
      return view.getUint8(pos)
    }
    if (type === 3 && pos + 2 <= bytesLen) {
      return view.getUint16(pos, le)
    }
    if ((type === 4 || type === 13) && pos + 4 <= bytesLen) {
      return view.getUint32(pos, le)
    }
    return null
  }

  const totalBytes = elemSize * count
  if (totalBytes <= 4) {
    const out: number[] = []
    for (let i = 0; i < count; i++) {
      const val = readScalar(entryPos + 8 + i * elemSize)
      if (val !== null) {
        out.push(val)
      }
    }
    return out
  }

  const valueOffset = view.getUint32(entryPos + 8, le)
  if (valueOffset < 8 || valueOffset + totalBytes > bytesLen) {
    return []
  }

  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const val = readScalar(valueOffset + i * elemSize)
    if (val !== null) {
      out.push(val)
    }
  }
  return out
}

function extractTiffPreview(bytes: Uint8Array, le: boolean, ifd0Offset: number): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const visited = new Set<number>()
  const candidates: Uint8Array[] = []

  const walkIfdChain = (startOffset: number, depth: number): void => {
    if (depth > 8) {
      return
    }
    let ifdOffset = startOffset

    while (ifdOffset >= 8 && ifdOffset + 2 <= bytes.length && !visited.has(ifdOffset)) {
      visited.add(ifdOffset)
      const rawCount = view.getUint16(ifdOffset, le)
      const maxEntries = Math.floor((bytes.length - (ifdOffset + 2)) / 12)
      const entryCount = Math.min(rawCount, maxEntries)

      let jpegOffset: number | null = null
      let jpegLength: number | null = null
      let stripOffsets: number[] = []
      let stripByteCounts: number[] = []
      const childIfds: number[] = []

      for (let i = 0; i < entryCount; i++) {
        const entryPos = ifdOffset + 2 + i * 12
        const tag = view.getUint16(entryPos, le)
        const type = view.getUint16(entryPos + 2, le)
        const count = view.getUint32(entryPos + 4, le)

        if (tag === 0x0201) {
          const vals = readTiffUintArray(view, bytes.length, entryPos, type, count, le)
          if (vals.length > 0) {
            jpegOffset = vals[0]
          }
        } else if (tag === 0x0202) {
          const vals = readTiffUintArray(view, bytes.length, entryPos, type, count, le)
          if (vals.length > 0) {
            jpegLength = vals[0]
          }
        } else if (tag === 0x0111) {
          stripOffsets = readTiffUintArray(view, bytes.length, entryPos, type, count, le)
        } else if (tag === 0x0117) {
          stripByteCounts = readTiffUintArray(view, bytes.length, entryPos, type, count, le)
        } else if (tag === 0x002e) {
          // Panasonic RW2 JpgFromRaw
          const elemSize = TIFF_TYPE_SIZES[type] ?? 1
          const totalBytes = elemSize * count
          if (totalBytes > 4) {
            const valOffset = view.getUint32(entryPos + 8, le)
            if (valOffset >= 8 && valOffset + totalBytes <= bytes.length) {
              const candidate = extractCleanJpegCandidate(bytes, valOffset, totalBytes)
              if (candidate) {
                candidates.push(candidate)
              }
            }
          }
        } else if (tag === 0x8769) {
          const vals = readTiffUintArray(view, bytes.length, entryPos, type, count, le)
          for (const v of vals) {
            childIfds.push(v)
          }
        } else if (tag === 0x014a) {
          // SubIFDs can store LONG (type 4) or IFD (type 13)
          const subType = type === 13 ? 4 : type
          const vals = readTiffUintArray(view, bytes.length, entryPos, subType, count, le)
          for (const v of vals) {
            childIfds.push(v)
          }
        }
      }

      if (jpegOffset !== null && jpegOffset >= 8 && jpegOffset < bytes.length) {
        const candidate = extractCleanJpegCandidate(bytes, jpegOffset, jpegLength ?? undefined)
        if (candidate) {
          candidates.push(candidate)
        }
      }

      if (stripOffsets.length === 1 && stripOffsets[0] >= 8 && stripOffsets[0] < bytes.length) {
        const byteCount = stripByteCounts.length === 1 ? stripByteCounts[0] : undefined
        const candidate = extractCleanJpegCandidate(bytes, stripOffsets[0], byteCount)
        if (candidate) {
          candidates.push(candidate)
        }
      } else if (
        stripOffsets.length > 1 &&
        stripOffsets.length === stripByteCounts.length &&
        isJpegStart(bytes, stripOffsets[0])
      ) {
        const stripParts: Uint8Array[] = []
        let total = 0
        let valid = true
        for (let s = 0; s < stripOffsets.length; s++) {
          const off = stripOffsets[s]
          const len = stripByteCounts[s]
          if (off < 8 || len <= 0 || off + len > bytes.length) {
            valid = false
            break
          }
          stripParts.push(bytes.subarray(off, off + len))
          total += len
        }
        if (valid && total >= 4) {
          const joined = new Uint8Array(total)
          let cursor = 0
          for (const part of stripParts) {
            joined.set(part, cursor)
            cursor += part.length
          }
          const candidate = extractCleanJpegCandidate(joined, 0, joined.length)
          if (candidate) {
            candidates.push(candidate)
          }
        }
      }

      for (const childOffset of childIfds) {
        walkIfdChain(childOffset, depth + 1)
      }

      const nextIfdPos = ifdOffset + 2 + entryCount * 12
      if (nextIfdPos + 4 > bytes.length) {
        break
      }
      const nextIfdOffset = view.getUint32(nextIfdPos, le)
      if (nextIfdOffset === 0 || nextIfdOffset === ifdOffset) {
        break
      }
      ifdOffset = nextIfdOffset
    }
  }

  walkIfdChain(ifd0Offset, 0)
  return pickLargestCandidate(candidates)
}

function scanBoundedJpegFallback(bytes: Uint8Array): Uint8Array | null {
  const limit = Math.min(bytes.length, MAX_FALLBACK_SCAN_BYTES)
  const candidates: Uint8Array[] = []
  let pos = 0

  while (pos + 4 <= limit) {
    if (isJpegStart(bytes, pos)) {
      const end = findJpegEnd(bytes, pos)
      if (end !== null && end > pos + 3) {
        candidates.push(bytes.slice(pos, end))
        pos = end
        continue
      }
    }
    pos++
  }

  return pickLargestCandidate(candidates)
}

export function isRawCameraFileName(fileName: string): boolean {
  if (typeof fileName !== 'string') {
    return false
  }
  return RAW_FILE_EXT_PATTERN.test(fileName.trim())
}

/**
 * Extracts the largest embedded JPEG preview from a RAW camera buffer
 * (.RAF, .CR3, .CR2, .NEF, .ARW, .DNG, .ORF, .RW2, .PEF, .SRW) without WASM.
 * Returns `null` cleanly for non-RAW or corrupted inputs.
 */
export function extractRawEmbeddedPreview(
  rawBytes: Uint8Array,
  fileName?: string,
): Uint8Array | null {
  try {
    if (!(rawBytes instanceof Uint8Array) || rawBytes.length < 16) {
      return null
    }

    // Never misclassify a plain JPEG or PNG as a RAW camera container
    if (
      (rawBytes[0] === 0xff && rawBytes[1] === 0xd8) ||
      (rawBytes[0] === 0x89 && rawBytes[1] === 0x50 && rawBytes[2] === 0x4e && rawBytes[3] === 0x47)
    ) {
      return null
    }

    let isRecognizedRawContainer = false

    if (matchesAscii(rawBytes, 0, RAF_MAGIC)) {
      isRecognizedRawContainer = true
      const rafPreview = extractRafPreview(rawBytes)
      if (rafPreview) {
        return rafPreview
      }
    }

    if (isIsobmffCr3Header(rawBytes, fileName)) {
      isRecognizedRawContainer = true
      const cr3Preview = extractCr3Preview(rawBytes)
      if (cr3Preview) {
        return cr3Preview
      }
    }

    const tiffHeader = isTiffRawHeader(rawBytes)
    if (tiffHeader) {
      isRecognizedRawContainer = true
      const tiffPreview = extractTiffPreview(rawBytes, tiffHeader.le, tiffHeader.ifd0Offset)
      if (tiffPreview) {
        return tiffPreview
      }
    }

    if (isRecognizedRawContainer || (fileName !== undefined && isRawCameraFileName(fileName))) {
      return scanBoundedJpegFallback(rawBytes)
    }

    return null
  } catch {
    return null
  }
}

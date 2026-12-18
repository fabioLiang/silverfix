const LOCAL_FILE_HEADER_SIG = 0x04034b50
const CENTRAL_DIR_HEADER_SIG = 0x02014b50
const END_OF_CENTRAL_DIR_SIG = 0x06054b50

const LOCAL_HEADER_FIXED_SIZE = 30
const CENTRAL_HEADER_FIXED_SIZE = 46
const EOCD_MIN_SIZE = 22
const MAX_EOCD_SEARCH_BYTES = 65557

const STORE_COMPRESSION_METHOD = 0
const DEFLATE_COMPRESSION_METHOD = 8
const ENCRYPTED_ENTRY_FLAG = 0x0001

const MAX_EXTRACTED_IMAGE_ENTRIES = 200
const MAX_DECOMPRESSED_BYTES = 500 * 1024 * 1024

const ZIP_MIME_TYPES = new Set(['application/zip', 'application/x-zip-compressed'])

const textDecoder = new TextDecoder('utf-8')

function getImageMimeType(fileName: string): string | null {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg'
  }
  if (lower.endsWith('.png')) {
    return 'image/png'
  }
  if (lower.endsWith('.webp')) {
    return 'image/webp'
  }
  return null
}

function parseEntryImageInfo(rawName: string): { leafName: string; mimeType: string } | null {
  if (!rawName) {
    return null
  }

  const normalized = rawName.replace(/\\/g, '/')
  if (normalized.endsWith('/')) {
    return null
  }

  const segments = normalized.split('/').filter((segment) => segment.length > 0)
  if (segments.length === 0) {
    return null
  }

  if (segments.some((segment) => segment === '__MACOSX')) {
    return null
  }

  const leafName = segments[segments.length - 1]
  if (!leafName || leafName === '.' || leafName === '..' || leafName.startsWith('._')) {
    return null
  }

  const mimeType = getImageMimeType(leafName)
  if (!mimeType) {
    return null
  }

  return { leafName, mimeType }
}

interface EocdRecord {
  totalEntries: number
  centralDirSize: number
  centralDirOffset: number
}

function findEocdRecord(bytes: Uint8Array, view: DataView): EocdRecord | null {
  if (bytes.length < EOCD_MIN_SIZE) {
    return null
  }

  const minPos = Math.max(0, bytes.length - MAX_EOCD_SEARCH_BYTES)
  let fallbackCandidate: EocdRecord | null = null

  for (let pos = bytes.length - EOCD_MIN_SIZE; pos >= minPos; pos--) {
    if (view.getUint32(pos, true) !== END_OF_CENTRAL_DIR_SIG) {
      continue
    }

    const totalEntries = view.getUint16(pos + 10, true)
    const centralDirSize = view.getUint32(pos + 12, true)
    const centralDirOffset = view.getUint32(pos + 16, true)
    const commentLen = view.getUint16(pos + 20, true)

    if (pos + EOCD_MIN_SIZE + commentLen > bytes.length) {
      continue
    }

    if (centralDirOffset + centralDirSize > pos) {
      continue
    }

    if (
      totalEntries > 0 &&
      centralDirSize >= CENTRAL_HEADER_FIXED_SIZE &&
      view.getUint32(centralDirOffset, true) !== CENTRAL_DIR_HEADER_SIG
    ) {
      continue
    }

    const record: EocdRecord = {
      totalEntries,
      centralDirSize,
      centralDirOffset,
    }

    if (pos + EOCD_MIN_SIZE + commentLen === bytes.length) {
      return record
    }

    if (!fallbackCandidate) {
      fallbackCandidate = record
    }
  }

  return fallbackCandidate
}

async function inflateRawWithLimit(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | 'limit-exceeded' | null> {
  if (typeof DecompressionStream === 'undefined' || maxBytes <= 0) {
    return null
  }

  try {
    const ds = new DecompressionStream('deflate-raw')
    const writer = ds.writable.getWriter()
    const payload = new Uint8Array(compressed.byteLength)
    payload.set(compressed)

    const writePromise = writer
      .write(payload)
      .then(() => writer.close())
      .catch(() => {
        // Ignore writer aborts if reader cancels early or deflate stream is corrupt
      })

    const reader = ds.readable.getReader()
    const chunks: Uint8Array[] = []
    let totalBytes = 0

    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (value && value.byteLength > 0) {
        totalBytes += value.byteLength
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {})
          await writePromise
          return 'limit-exceeded'
        }
        chunks.push(value)
      }
    }

    await writePromise

    if (totalBytes === 0) {
      return null
    }

    const out = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      out.set(chunk, offset)
      offset += chunk.byteLength
    }
    return out
  } catch {
    return null
  }
}

/**
 * Checks whether a File represents a PKZIP archive by extension or MIME type.
 */
export function isZipFile(file: File): boolean {
  if (!file) {
    return false
  }
  const lowerName = (file.name || '').toLowerCase()
  if (lowerName.endsWith('.zip')) {
    return true
  }
  const mime = (file.type || '').toLowerCase().trim()
  return ZIP_MIME_TYPES.has(mime)
}

/**
 * Extracts supported image files (.jpg, .jpeg, .png, .webp) from a PKZIP archive
 * in pure TypeScript with zip-bomb and AppleDouble safeguards.
 */
export async function extractImageFilesFromZip(file: File | Blob): Promise<File[]> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)

  const eocd = findEocdRecord(bytes, view)
  if (!eocd || eocd.totalEntries === 0 || eocd.centralDirSize === 0) {
    return []
  }

  const cdEnd = Math.min(bytes.length, eocd.centralDirOffset + eocd.centralDirSize)
  const extracted: File[] = []
  let offset = eocd.centralDirOffset
  let cumulativeBytes = 0

  for (
    let entryIndex = 0;
    entryIndex < eocd.totalEntries && offset + CENTRAL_HEADER_FIXED_SIZE <= cdEnd;
    entryIndex++
  ) {
    if (
      extracted.length >= MAX_EXTRACTED_IMAGE_ENTRIES ||
      cumulativeBytes >= MAX_DECOMPRESSED_BYTES
    ) {
      break
    }

    if (view.getUint32(offset, true) !== CENTRAL_DIR_HEADER_SIG) {
      break
    }

    const flags = view.getUint16(offset + 8, true)
    const compressionMethod = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const uncompressedSize = view.getUint32(offset + 24, true)
    const fileNameLen = view.getUint16(offset + 28, true)
    const extraLen = view.getUint16(offset + 30, true)
    const commentLen = view.getUint16(offset + 32, true)
    const localHeaderOffset = view.getUint32(offset + 42, true)

    const nameStart = offset + CENTRAL_HEADER_FIXED_SIZE
    const nameEnd = nameStart + fileNameLen
    const nextOffset = nameEnd + extraLen + commentLen
    if (nextOffset > bytes.length) {
      break
    }

    offset = nextOffset

    if ((flags & ENCRYPTED_ENTRY_FLAG) !== 0) {
      continue
    }

    if (
      compressionMethod !== STORE_COMPRESSION_METHOD &&
      compressionMethod !== DEFLATE_COMPRESSION_METHOD
    ) {
      continue
    }

    const rawName = textDecoder.decode(bytes.subarray(nameStart, nameEnd))
    const imageInfo = parseEntryImageInfo(rawName)
    if (!imageInfo) {
      continue
    }

    const remainingBudget = MAX_DECOMPRESSED_BYTES - cumulativeBytes
    if (uncompressedSize > remainingBudget) {
      break
    }

    if (localHeaderOffset + LOCAL_HEADER_FIXED_SIZE > bytes.length) {
      continue
    }
    if (view.getUint32(localHeaderOffset, true) !== LOCAL_FILE_HEADER_SIG) {
      continue
    }

    const localFileNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + LOCAL_HEADER_FIXED_SIZE + localFileNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize

    if (compressedSize === 0 || dataStart < 0 || dataEnd > bytes.length) {
      continue
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd)

    if (compressionMethod === STORE_COMPRESSION_METHOD) {
      if (compressedSlice.byteLength > remainingBudget) {
        break
      }
      const out = new Uint8Array(compressedSlice.byteLength)
      out.set(compressedSlice)
      cumulativeBytes += out.byteLength
      extracted.push(new File([out], imageInfo.leafName, { type: imageInfo.mimeType }))
      continue
    }

    const decompressed = await inflateRawWithLimit(compressedSlice, remainingBudget)
    if (decompressed === 'limit-exceeded') {
      break
    }
    if (!decompressed || decompressed.byteLength === 0) {
      continue
    }

    cumulativeBytes += decompressed.byteLength
    extracted.push(new File([decompressed], imageInfo.leafName, { type: imageInfo.mimeType }))
  }

  return extracted
}

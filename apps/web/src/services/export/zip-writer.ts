const UTF8_FILENAME_FLAG = 0x0800
const STORE_COMPRESSION_METHOD = 0
const VERSION_NEEDED_20 = 20
const VERSION_MADE_BY_20 = 20

const LOCAL_FILE_HEADER_SIG = 0x04034b50
const CENTRAL_DIR_HEADER_SIG = 0x02014b50
const END_OF_CENTRAL_DIR_SIG = 0x06054b50

const LOCAL_HEADER_FIXED_SIZE = 30
const CENTRAL_HEADER_FIXED_SIZE = 46
const EOCD_SIZE = 22

const textEncoder = new TextEncoder()

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let bit = 0; bit < 8; bit++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

/**
 * Computes the standard IEEE 802.3 CRC-32 checksum for a byte buffer.
 */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function getDosTimestamp(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear())
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = date.getSeconds()

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | ((seconds >> 1) & 0x1f)
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f)

  return { dosTime, dosDate }
}

interface PreparedZipEntry {
  nameBytes: Uint8Array
  data: Uint8Array
  crc: number
  localHeaderOffset: number
}

/**
 * Packages raw file entries into a standard PKZIP (STORE method 0) Blob with UTF-8 filenames.
 */
export function createZipBlob(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const { dosTime, dosDate } = getDosTimestamp()
  const prepared: PreparedZipEntry[] = []

  let localSectionSize = 0
  let centralDirSize = 0

  for (const entry of entries) {
    const sanitizedName = (entry.name || 'file').replace(/^[/\\]+/, '') || 'file'
    const nameBytes = textEncoder.encode(sanitizedName)
    const data = entry.data
    const crc = crc32(data)

    prepared.push({
      nameBytes,
      data,
      crc,
      localHeaderOffset: localSectionSize,
    })

    localSectionSize += LOCAL_HEADER_FIXED_SIZE + nameBytes.byteLength + data.byteLength
    centralDirSize += CENTRAL_HEADER_FIXED_SIZE + nameBytes.byteLength
  }

  const centralDirOffset = localSectionSize
  const totalSize = localSectionSize + centralDirSize + EOCD_SIZE

  const out = new Uint8Array(totalSize)
  const view = new DataView(out.buffer)

  let offset = 0

  // 1. Write Local File Headers + raw STORE file payloads
  for (const item of prepared) {
    view.setUint32(offset, LOCAL_FILE_HEADER_SIG, true)
    view.setUint16(offset + 4, VERSION_NEEDED_20, true)
    view.setUint16(offset + 6, UTF8_FILENAME_FLAG, true)
    view.setUint16(offset + 8, STORE_COMPRESSION_METHOD, true)
    view.setUint16(offset + 10, dosTime, true)
    view.setUint16(offset + 12, dosDate, true)
    view.setUint32(offset + 14, item.crc, true)
    view.setUint32(offset + 18, item.data.byteLength, true)
    view.setUint32(offset + 22, item.data.byteLength, true)
    view.setUint16(offset + 26, item.nameBytes.byteLength, true)
    view.setUint16(offset + 28, 0, true) // extra field length
    offset += LOCAL_HEADER_FIXED_SIZE

    out.set(item.nameBytes, offset)
    offset += item.nameBytes.byteLength

    out.set(item.data, offset)
    offset += item.data.byteLength
  }

  // 2. Write Central Directory Headers
  for (const item of prepared) {
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIG, true)
    view.setUint16(offset + 4, VERSION_MADE_BY_20, true)
    view.setUint16(offset + 6, VERSION_NEEDED_20, true)
    view.setUint16(offset + 8, UTF8_FILENAME_FLAG, true)
    view.setUint16(offset + 10, STORE_COMPRESSION_METHOD, true)
    view.setUint16(offset + 12, dosTime, true)
    view.setUint16(offset + 14, dosDate, true)
    view.setUint32(offset + 16, item.crc, true)
    view.setUint32(offset + 20, item.data.byteLength, true)
    view.setUint32(offset + 24, item.data.byteLength, true)
    view.setUint16(offset + 28, item.nameBytes.byteLength, true)
    view.setUint16(offset + 30, 0, true) // extra field length
    view.setUint16(offset + 32, 0, true) // file comment length
    view.setUint16(offset + 34, 0, true) // disk number start
    view.setUint16(offset + 36, 0, true) // internal file attributes
    view.setUint32(offset + 38, 0, true) // external file attributes
    view.setUint32(offset + 42, item.localHeaderOffset, true)
    offset += CENTRAL_HEADER_FIXED_SIZE

    out.set(item.nameBytes, offset)
    offset += item.nameBytes.byteLength
  }

  // 3. Write End of Central Directory Record
  view.setUint32(offset, END_OF_CENTRAL_DIR_SIG, true)
  view.setUint16(offset + 4, 0, true) // number of this disk
  view.setUint16(offset + 6, 0, true) // disk where central directory starts
  view.setUint16(offset + 8, prepared.length, true) // entries on this disk
  view.setUint16(offset + 10, prepared.length, true) // total entries
  view.setUint32(offset + 12, centralDirSize, true)
  view.setUint32(offset + 16, centralDirOffset, true)
  view.setUint16(offset + 20, 0, true) // comment length

  return new Blob([out], { type: 'application/zip' })
}

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
}

const IMAGE_EXTENSION_RE = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?|svg)$/i

function isImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase()
  if (mime.startsWith('image/')) {
    return true
  }
  if (!mime && file.name && IMAGE_EXTENSION_RE.test(file.name)) {
    return true
  }
  return false
}

function getExtensionForMime(mime: string): string {
  const normalized = (mime || '').toLowerCase().trim()
  if (MIME_EXTENSION_MAP[normalized]) {
    return MIME_EXTENSION_MAP[normalized]
  }
  if (normalized.startsWith('image/')) {
    const rawSub = normalized.slice('image/'.length).split('+')[0].replace(/[^a-z0-9]/g, '')
    if (rawSub === 'jpeg') {
      return 'jpg'
    }
    if (rawSub) {
      return rawSub
    }
  }
  return 'png'
}

function ensureFileName(file: File, timestamp: number, index: number): File {
  if (file.name && file.name.trim().length > 0) {
    return file
  }
  const ext = getExtensionForMime(file.type)
  const suffix = index === 0 ? '' : `-${index + 1}`
  const fallbackName = `pasted-image-${timestamp}${suffix}.${ext}`
  return new File([file], fallbackName, {
    type: file.type || 'image/png',
    lastModified: file.lastModified || timestamp,
  })
}

/**
 * Extracts image `File` objects from a paste `ClipboardEvent` (`clipboardData.items` with
 * `clipboardData.files` fallback), assigning `pasted-image-<timestamp>.<ext>` if unnamed.
 */
export function extractImagesFromClipboard(event: ClipboardEvent): File[] {
  const data = event?.clipboardData
  if (!data) {
    return []
  }

  const timestamp = Date.now()
  const rawFiles: File[] = []

  if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i]
      if (!item || item.kind !== 'file') {
        continue
      }
      const file = item.getAsFile()
      if (file && isImageFile(file)) {
        rawFiles.push(file)
      }
    }
  }

  if (rawFiles.length === 0 && data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i++) {
      const file = data.files[i]
      if (file && isImageFile(file)) {
        rawFiles.push(file)
      }
    }
  }

  return rawFiles.map((file, idx) => ensureFileName(file, timestamp, idx))
}

async function convertBlobToPng(blob: Blob): Promise<Blob | null> {
  if (blob.type.toLowerCase() === 'image/png') {
    return blob
  }

  if (typeof document === 'undefined') {
    return null
  }

  let bitmap: ImageBitmap | null = null
  let objectUrl: string | null = null

  try {
    let source: ImageBitmap | HTMLImageElement
    let width: number
    let height: number

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(blob)
        source = bitmap
        width = bitmap.width
        height = bitmap.height
      } catch {
        bitmap = null
      }
    }

    if (!bitmap) {
      if (typeof Image === 'undefined' || typeof URL === 'undefined') {
        return null
      }
      objectUrl = URL.createObjectURL(blob)
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Failed to decode image blob for clipboard PNG'))
        el.src = objectUrl!
      })
      source = img
      width = img.naturalWidth || img.width
      height = img.naturalHeight || img.height
    }

    const safeW = Math.max(1, Math.round(width!))
    const safeH = Math.max(1, Math.round(height!))
    const canvas = document.createElement('canvas')
    canvas.width = safeW
    canvas.height = safeH

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }
    ctx.drawImage(source!, 0, 0, safeW, safeH)

    return await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((png) => resolve(png), 'image/png')
      } catch {
        resolve(null)
      }
    })
  } catch {
    return null
  } finally {
    if (bitmap) {
      try {
        bitmap.close()
      } catch {
        // Ignore already-closed bitmap
      }
    }
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl)
      } catch {
        // Ignore revoke error
      }
    }
  }
}

/**
 * Copies an image `Blob` to the system clipboard as `image/png` (converting non-PNG blobs via
 * `<canvas>` for cross-browser `ClipboardItem` compatibility). Never throws on permission or
 * feature errors.
 */
export async function copyBlobToClipboard(
  blob: Blob,
): Promise<{ ok: boolean; reason?: 'unsupported' | 'denied' }> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return { ok: false, reason: 'unsupported' }
  }

  try {
    const pngBlob = await convertBlobToPng(blob)
    if (!pngBlob) {
      return { ok: false, reason: 'unsupported' }
    }

    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
    return { ok: true }
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : ''
    if (name === 'NotSupportedError' || name === 'TypeError') {
      return { ok: false, reason: 'unsupported' }
    }
    return { ok: false, reason: 'denied' }
  }
}

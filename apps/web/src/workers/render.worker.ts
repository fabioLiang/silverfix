import { renderWatermark, type RenderResult } from '@silverfix/core'
import ibmPlexMono400Url from '../assets/fonts/ibm-plex-mono-latin-400-normal.woff2?url'
import ibmPlexMono500Url from '../assets/fonts/ibm-plex-mono-latin-500-normal.woff2?url'
import ibmPlexMono600Url from '../assets/fonts/ibm-plex-mono-latin-600-normal.woff2?url'
import ibmPlexSans400Url from '../assets/fonts/ibm-plex-sans-latin-400-normal.woff2?url'
import ibmPlexSans500Url from '../assets/fonts/ibm-plex-sans-latin-500-normal.woff2?url'
import ibmPlexSans600Url from '../assets/fonts/ibm-plex-sans-latin-600-normal.woff2?url'
import type {
  ColorSpaceMode,
  ExifData,
  ExportFormat,
  FrameConfig,
  WorkerCustomFontPayload,
} from '../types/studio'

export interface WorkerRenderOptions {
  format: ExportFormat
  quality: number
  maxPreviewEdge?: number
  colorSpace?: ColorSpaceMode
  customFonts?: WorkerCustomFontPayload[]
  paletteOverride?: string[] | null
}

export interface WorkerRenderRequest {
  id: number
  sourceBlob: Blob
  exif: ExifData
  config: FrameConfig
  assetBaseUrl: string
  assetBlobs: Record<string, Blob>
  options: WorkerRenderOptions
}

export type WorkerRenderResponse =
  | { id: number; ok: true; result: RenderResult }
  | { id: number; ok: false; error: string }

interface BuiltinFontSpec {
  family: string
  url: string
  weight: string
}

const BUILTIN_FONT_SPECS: BuiltinFontSpec[] = [
  { family: 'IBM Plex Sans', url: ibmPlexSans400Url, weight: '400' },
  { family: 'IBM Plex Sans', url: ibmPlexSans500Url, weight: '500' },
  { family: 'IBM Plex Sans', url: ibmPlexSans600Url, weight: '600' },
  { family: 'IBM Plex Mono', url: ibmPlexMono400Url, weight: '400' },
  { family: 'IBM Plex Mono', url: ibmPlexMono500Url, weight: '500' },
  { family: 'IBM Plex Mono', url: ibmPlexMono600Url, weight: '600' },
]

const EXTERNAL_OR_INLINE_URL_RE = /^(data:|blob:|https?:\/\/)/i

let builtinFontsPromise: Promise<void> | null = null
const registeredCustomFonts = new Map<string, Promise<void>>()

function getWorkerFontSet(): FontFaceSet | undefined {
  return (self as unknown as { fonts?: FontFaceSet }).fonts
}

function ensureBuiltinFonts(): Promise<void> {
  if (builtinFontsPromise) {
    return builtinFontsPromise
  }

  builtinFontsPromise = (async () => {
    const fontSet = getWorkerFontSet()
    if (!fontSet || typeof FontFace === 'undefined') {
      return
    }

    await Promise.all(
      BUILTIN_FONT_SPECS.map(async ({ family, url, weight }) => {
        try {
          const face = new FontFace(family, `url("${url}")`, {
            weight,
            style: 'normal',
          })
          const loaded = await face.load()
          fontSet.add(loaded)
        } catch {
          // Ignore unavailable font weight so rendering never fails
        }
      }),
    )
  })()

  return builtinFontsPromise
}

async function ensureCustomFonts(customFonts?: WorkerCustomFontPayload[]): Promise<void> {
  if (!customFonts || customFonts.length === 0) {
    return
  }

  const fontSet = getWorkerFontSet()
  if (!fontSet || typeof FontFace === 'undefined') {
    return
  }

  await Promise.all(
    customFonts.map((font) => {
      const family = font.family?.trim().replace(/^['"]+|['"]+$/g, '').trim()
      if (!family || !font.buffer || font.buffer.byteLength === 0) {
        return Promise.resolve()
      }

      const existing = registeredCustomFonts.get(family)
      if (existing) {
        return existing
      }

      const task = (async () => {
        try {
          const face = new FontFace(family, font.buffer)
          const loaded = await face.load()
          fontSet.add(loaded)
        } catch {
          // Keep worker rendering resilient if a user custom font fails to decode
        }
      })()

      registeredCustomFonts.set(family, task)
      return task
    }),
  )
}

function findAssetBlob(
  assetBlobs: Record<string, Blob>,
  assetBaseUrl: string,
  url: string,
): Blob | undefined {
  if (!url) {
    return undefined
  }

  const trimmed = url.trim()
  if (!trimmed) {
    return undefined
  }

  const direct = assetBlobs[url] ?? assetBlobs[trimmed]
  if (direct) {
    return direct
  }

  if (EXTERNAL_OR_INLINE_URL_RE.test(trimmed)) {
    return undefined
  }

  const stripped = trimmed.replace(/^\/+/, '')
  if (assetBlobs[stripped]) {
    return assetBlobs[stripped]
  }

  const withLeadingSlash = `/${stripped}`
  if (assetBlobs[withLeadingSlash]) {
    return assetBlobs[withLeadingSlash]
  }

  const trimmedBase = (assetBaseUrl || '/').trim().replace(/\/+$/, '')
  const normalizedBase = trimmedBase ? `${trimmedBase}/` : '/'

  const joined = `${normalizedBase}${stripped}`
  if (assetBlobs[joined]) {
    return assetBlobs[joined]
  }

  const joinedStripped = joined.replace(/^\/+/, '')
  if (assetBlobs[joinedStripped]) {
    return assetBlobs[joinedStripped]
  }

  if (trimmed.startsWith(normalizedBase)) {
    const relative = trimmed.slice(normalizedBase.length)
    if (assetBlobs[relative]) {
      return assetBlobs[relative]
    }
  }

  return undefined
}

const workerScope = self as unknown as {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<WorkerRenderRequest>) => void,
  ) => void
  postMessage: (message: WorkerRenderResponse) => void
}

async function handleRenderRequest(request: WorkerRenderRequest): Promise<void> {
  const { id, sourceBlob, exif, config, assetBaseUrl, assetBlobs, options } = request
  const bitmapsToClose: ImageBitmap[] = []
  const decodedAssetCache = new Map<Blob, Promise<ImageBitmap | null>>()

  try {
    await Promise.all([ensureBuiltinFonts(), ensureCustomFonts(options.customFonts)])

    const sourceBitmap = await createImageBitmap(sourceBlob, {
      imageOrientation: 'from-image',
    })
    bitmapsToClose.push(sourceBitmap)

    const assetLoader = (url: string): Promise<ImageBitmap | null> => {
      const blob = findAssetBlob(assetBlobs, assetBaseUrl, url)
      if (!blob) {
        return Promise.resolve(null)
      }

      const existing = decodedAssetCache.get(blob)
      if (existing) {
        return existing
      }

      const task = (async (): Promise<ImageBitmap | null> => {
        try {
          const bitmap = await createImageBitmap(blob)
          bitmapsToClose.push(bitmap)
          return bitmap
        } catch {
          return null
        }
      })()

      decodedAssetCache.set(blob, task)
      return task
    }

    const result = await renderWatermark(sourceBitmap, exif, config, {
      format: options.format,
      quality: options.quality,
      maxPreviewEdge: options.maxPreviewEdge,
      colorSpace: options.colorSpace,
      paletteOverride: options.paletteOverride,
      assetBaseUrl,
      canvasFactory: (w, h) =>
        new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))),
      assetLoader,
    })

    workerScope.postMessage({ id, ok: true, result })
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    workerScope.postMessage({ id, ok: false, error })
  } finally {
    for (const bitmap of bitmapsToClose) {
      try {
        bitmap.close()
      } catch {
        // Ignore already-closed bitmap
      }
    }
  }
}

workerScope.addEventListener('message', (event: MessageEvent<WorkerRenderRequest>) => {
  void handleRenderRequest(event.data)
})

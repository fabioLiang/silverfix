import {
  BRAND_REGISTRY,
  createDefaultAssetLoader,
  createDefaultCanvasFactory,
  injectMetadataIntoBlob,
  renderWatermark,
  type FieldOverride,
  type RenderResult,
} from '@silverfix/core'
import type {
  ColorSpaceMode,
  ExifData,
  ExportFormat,
  FrameConfig,
  PhotoItem,
  PreviewRenderOutput,
  RenderRequestOptions,
  WorkerCustomFontPayload,
} from '../types/studio'
import type {
  WorkerRenderRequest,
  WorkerRenderResponse,
} from '../workers/render.worker'
import { collectReferencedAssets } from './logo-rasterizer'

const PREVIEW_DEBOUNCE_MS = 50
const documentCustomFonts = new Map<string, Promise<void>>()

function canUseRenderWorker(): boolean {
  return typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
}

async function ensureDocumentCustomFonts(
  customFonts?: WorkerCustomFontPayload[],
): Promise<void> {
  if (!customFonts || customFonts.length === 0) {
    return
  }
  if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') {
    return
  }

  await Promise.all(
    customFonts.map((font) => {
      const family = font.family?.trim().replace(/^['"]+|['"]+$/g, '').trim()
      if (!family || !font.buffer || font.buffer.byteLength === 0) {
        return Promise.resolve()
      }

      const existing = documentCustomFonts.get(family)
      if (existing) {
        return existing
      }

      const task = (async () => {
        try {
          const face = new FontFace(family, font.buffer)
          const loaded = await face.load()
          document.fonts.add(loaded)
        } catch {
          // Ignore custom font load errors so main-thread fallback still renders
        }
      })()

      documentCustomFonts.set(family, task)
      return task
    }),
  )
}

function cloneFieldOverride(field: FieldOverride): FieldOverride {
  return {
    ...field,
    font: field.font ? { ...field.font } : undefined,
  }
}

function cloneFrameConfig(source: FrameConfig): FrameConfig {
  const clonedFieldOverrides: Record<string, FieldOverride> = {}
  if (source.fieldOverrides) {
    for (const [key, override] of Object.entries(source.fieldOverrides)) {
      if (override) {
        clonedFieldOverrides[key] = cloneFieldOverride(override)
      }
    }
  }

  return {
    ...source,
    aspectRatio: source.aspectRatio ? { ...source.aspectRatio } : { w: 4, h: 5 },
    templates: Array.isArray(source.templates)
      ? source.templates.map((line) => ({
          ...line,
          font: { ...line.font },
        }))
      : [],
    fieldOverrides: clonedFieldOverrides,
    customFields: Array.isArray(source.customFields)
      ? source.customFields.map(cloneFieldOverride)
      : [],
    splitBar: {
      ...source.splitBar,
    },
    paletteBar: source.paletteBar ? { ...source.paletteBar } : undefined,
    colorWalk: source.colorWalk ? { ...source.colorWalk } : undefined,
    filmFrame: source.filmFrame ? { ...source.filmFrame } : undefined,
    liquidGlass: source.liquidGlass ? { ...source.liquidGlass } : undefined,
    cornerMinimal: source.cornerMinimal ? { ...source.cornerMinimal } : undefined,
    freeform: source.freeform
      ? {
          ...source.freeform,
          layers: Array.isArray(source.freeform.layers)
            ? source.freeform.layers.map((layer) => ({
                ...layer,
                font: layer.font ? { ...layer.font } : undefined,
              }))
            : [],
        }
      : undefined,
    lut: source.lut ? { ...source.lut } : undefined,
    seal: source.seal ? { ...source.seal } : undefined,
  }
}

function resolveEffectiveColorSpace(
  photo: PhotoItem,
  colorSpace?: ColorSpaceMode,
): ColorSpaceMode | undefined {
  if (colorSpace === 'auto') {
    return photo.isWideGamut ? 'display-p3' : 'srgb'
  }
  return colorSpace
}

/**
 * Resolves per-photo style, EXIF overrides, and brand/logo overrides into an isolated
 * ExifData and FrameConfig pair without mutating caller objects.
 */
export function resolveEffectivePhotoRender(
  photo: PhotoItem,
  baseConfig: FrameConfig,
): { exif: ExifData; config: FrameConfig } {
  const exif: ExifData = { ...photo.parsedExif.normalized }

  if (photo.exifOverrides) {
    for (const [key, val] of Object.entries(photo.exifOverrides)) {
      exif[key] = (val ?? '').trim()
    }
  }

  const effectiveBase = photo.configOverride ?? baseConfig
  const config = cloneFrameConfig(effectiveBase)

  const baseMakeOverride: FieldOverride = config.fieldOverrides.Make
    ? { ...config.fieldOverrides.Make }
    : {
        key: 'Make',
        label: 'Brand',
        visible: true,
        enabled: false,
        forceOverride: false,
        type: 'text',
        value: '',
      }

  if (photo.customLogoUrl) {
    config.fieldOverrides.Make = {
      ...baseMakeOverride,
      visible: true,
      enabled: true,
      forceOverride: true,
      type: 'image',
      value: photo.customLogoUrl,
      darkImageUrl: photo.customLogoUrl,
      lightImageUrl: photo.customLogoUrl,
    }
    config.splitBar.showBrandLogo = true
  } else if (photo.customBrandKey === 'none') {
    config.fieldOverrides.Make = {
      ...baseMakeOverride,
      visible: false,
    }
    config.splitBar.showBrandLogo = false
  } else if (photo.customBrandKey && BRAND_REGISTRY[photo.customBrandKey]) {
    const brand = BRAND_REGISTRY[photo.customBrandKey]
    config.fieldOverrides.Make = {
      ...baseMakeOverride,
      visible: true,
      enabled: true,
      forceOverride: true,
      type: 'image',
      value: brand.darkLogoPath,
      darkImageUrl: brand.darkLogoPath,
      lightImageUrl: brand.lightLogoPath,
    }
    if (!exif.Make) {
      exif.Make = brand.displayName
    }
  }

  return { exif, config }
}

/**
 * Main-thread HTMLImageElement + Canvas2D fallback when Web Worker or OffscreenCanvas is unavailable or fails.
 */
export async function renderOnMainThread(
  sourceBlob: Blob,
  exif: ExifData,
  config: FrameConfig,
  options: RenderRequestOptions,
): Promise<RenderResult> {
  await ensureDocumentCustomFonts(options.customFonts)

  const baseUrl = import.meta.env.BASE_URL || '/'
  const objectUrl = URL.createObjectURL(sourceBlob)

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Failed to decode source image on main thread'))
      img.src = objectUrl
    })

    return await renderWatermark(image, exif, config, {
      format: options.format,
      quality: options.quality,
      maxPreviewEdge: options.maxPreviewEdge,
      colorSpace: options.colorSpace,
      paletteOverride: options.paletteOverride,
      assetBaseUrl: baseUrl,
      canvasFactory: createDefaultCanvasFactory(),
      assetLoader: createDefaultAssetLoader(baseUrl),
    })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

class WorkerRenderClient {
  private worker: Worker | null = null
  private disabled = false
  private nextRequestId = 1
  private pending = new Map<
    number,
    { resolve: (result: RenderResult) => void; reject: (error: Error) => void }
  >()

  get isAvailable(): boolean {
    return !this.disabled && canUseRenderWorker()
  }

  private ensureWorker(): Worker {
    if (this.worker) {
      return this.worker
    }

    const worker = new Worker(new URL('../workers/render.worker.ts', import.meta.url), {
      type: 'module',
    })

    worker.addEventListener('message', (event: MessageEvent<WorkerRenderResponse>) => {
      const data = event.data
      if (!data || typeof data.id !== 'number') {
        return
      }
      const entry = this.pending.get(data.id)
      if (!entry) {
        return
      }
      this.pending.delete(data.id)
      if (data.ok) {
        entry.resolve(data.result)
      } else {
        entry.reject(new Error(data.error || 'Worker render failed'))
      }
    })

    const handleFatalError = (reason: string): void => {
      this.disabled = true
      this.rejectAllAndReset(new Error(reason))
    }

    worker.addEventListener('error', (event) => {
      handleFatalError(event.message || 'Render worker error')
    })

    worker.addEventListener('messageerror', () => {
      handleFatalError('Render worker message deserialization failed')
    })

    this.worker = worker
    return worker
  }

  private rejectAllAndReset(err: Error): void {
    for (const entry of this.pending.values()) {
      entry.reject(err)
    }
    this.pending.clear()
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
  }

  run(payload: Omit<WorkerRenderRequest, 'id'>): Promise<RenderResult> {
    if (!this.isAvailable) {
      return Promise.reject(new Error('Web Worker / OffscreenCanvas unavailable'))
    }

    return new Promise<RenderResult>((resolve, reject) => {
      let worker: Worker
      try {
        worker = this.ensureWorker()
      } catch (err) {
        this.disabled = true
        reject(err instanceof Error ? err : new Error(String(err)))
        return
      }

      const id = this.nextRequestId++
      this.pending.set(id, { resolve, reject })

      try {
        const message: WorkerRenderRequest = {
          id,
          ...payload,
        }
        worker.postMessage(message)
      } catch (err) {
        this.pending.delete(id)
        this.disabled = true
        this.rejectAllAndReset(err instanceof Error ? err : new Error(String(err)))
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  dispose(): void {
    this.rejectAllAndReset(new Error('Render worker disposed'))
  }
}

let sharedExportWorkerClient: WorkerRenderClient | null = null

function getExportWorkerClient(): WorkerRenderClient {
  if (!sharedExportWorkerClient) {
    sharedExportWorkerClient = new WorkerRenderClient()
  }
  return sharedExportWorkerClient
}

/**
 * Debounced (50ms), latest-wins preview render scheduler using a singleton Worker per instance
 * with automatic fallback to main-thread Canvas2D rendering.
 */
export class PreviewRenderBridge {
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private latestJobId = 0
  private disposed = false
  private workerClient = new WorkerRenderClient()

  schedule(
    photo: PhotoItem,
    config: FrameConfig,
    options: RenderRequestOptions,
    onSuccess: (result: PreviewRenderOutput) => void,
    onError: (error: string) => void,
  ): void {
    if (this.disposed) {
      return
    }

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }

    const jobId = ++this.latestJobId

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.executeJob(jobId, photo, config, options, onSuccess, onError)
    }, PREVIEW_DEBOUNCE_MS)
  }

  cancel(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.latestJobId++
  }

  dispose(): void {
    this.cancel()
    this.disposed = true
    this.workerClient.dispose()
  }

  private isStale(jobId: number): boolean {
    return this.disposed || jobId !== this.latestJobId
  }

  private async executeJob(
    jobId: number,
    photo: PhotoItem,
    baseConfig: FrameConfig,
    options: RenderRequestOptions,
    onSuccess: (result: PreviewRenderOutput) => void,
    onError: (error: string) => void,
  ): Promise<void> {
    if (this.isStale(jobId)) {
      return
    }

    try {
      const { exif, config } = resolveEffectivePhotoRender(photo, baseConfig)
      const baseUrl = import.meta.env.BASE_URL || '/'

      let renderResult: RenderResult | null = null

      const previewOptions: RenderRequestOptions = {
        ...options,
        colorSpace: resolveEffectiveColorSpace(photo, options.colorSpace),
        paletteOverride:
          options.paletteOverride !== undefined ? options.paletteOverride : photo.paletteOverride,
      }

      if (this.workerClient.isAvailable) {
        try {
          const assetBlobs = await collectReferencedAssets(exif, config, baseUrl)
          if (this.isStale(jobId)) {
            return
          }
          renderResult = await this.workerClient.run({
            sourceBlob: photo.file,
            exif,
            config,
            assetBaseUrl: baseUrl,
            assetBlobs,
            options: previewOptions,
          })
        } catch {
          if (this.isStale(jobId)) {
            return
          }
          renderResult = null
        }
      }

      if (!renderResult) {
        renderResult = await renderOnMainThread(photo.file, exif, config, previewOptions)
      }

      if (this.isStale(jobId)) {
        return
      }

      const blobUrl = URL.createObjectURL(renderResult.blob)
      onSuccess({
        blobUrl,
        width: renderResult.width,
        height: renderResult.height,
        originalWidth: renderResult.originalWidth,
        originalHeight: renderResult.originalHeight,
        renderMs: renderResult.renderMs,
        clamped: renderResult.clamped,
        extractedPalette: renderResult.extractedPalette,
      })
    } catch (err) {
      if (this.isStale(jobId)) {
        return
      }
      onError(err instanceof Error ? err.message : String(err))
    }
  }
}

/**
 * Renders a photo at full native resolution (no maxPreviewEdge clamp) via Web Worker
 * or automatic main-thread Canvas2D fallback.
 */
export async function renderFullResolution(
  photo: PhotoItem,
  baseConfig: FrameConfig,
  options: {
    format: ExportFormat
    quality: number
    customFonts?: WorkerCustomFontPayload[]
    colorSpace?: ColorSpaceMode
    preserveExif?: boolean
    stripGps?: boolean
    preserveIccProfile?: boolean
    preserveGainMap?: boolean
    paletteOverride?: string[] | null
  },
): Promise<RenderResult> {
  const { exif, config } = resolveEffectivePhotoRender(photo, baseConfig)
  const baseUrl = import.meta.env.BASE_URL || '/'
  const fullOptions: RenderRequestOptions = {
    format: options.format,
    quality: options.quality,
    maxPreviewEdge: undefined,
    colorSpace: resolveEffectiveColorSpace(photo, options.colorSpace),
    customFonts: options.customFonts,
    paletteOverride:
      options.paletteOverride !== undefined ? options.paletteOverride : photo.paletteOverride,
  }

  let result: RenderResult | null = null

  const workerClient = getExportWorkerClient()
  if (workerClient.isAvailable) {
    try {
      const assetBlobs = await collectReferencedAssets(exif, config, baseUrl)
      result = await workerClient.run({
        sourceBlob: photo.file,
        exif,
        config,
        assetBaseUrl: baseUrl,
        assetBlobs,
        options: fullOptions,
      })
    } catch {
      result = null
    }
  }

  if (!result) {
    result = await renderOnMainThread(photo.file, exif, config, fullOptions)
  }

  const shouldInjectMetadata =
    options.preserveExif !== false || options.preserveIccProfile !== false
  const shouldPreserveGainMap =
    options.format === 'image/jpeg' &&
    options.preserveGainMap !== false &&
    Boolean(photo.hasHdrGainMap) &&
    Boolean(result.mainRect)

  if (shouldInjectMetadata || shouldPreserveGainMap) {
    let sourceBytes: Uint8Array | null = null
    try {
      sourceBytes = new Uint8Array(await photo.file.arrayBuffer())
    } catch {
      sourceBytes = null
    }

    let finalBlob = result.blob

    if (shouldInjectMetadata && sourceBytes) {
      try {
        finalBlob = await injectMetadataIntoBlob(finalBlob, sourceBytes, {
          format: options.format,
          width: result.width,
          height: result.height,
          preserveExif: options.preserveExif ?? true,
          stripGps: options.stripGps ?? true,
          preserveIccProfile: options.preserveIccProfile ?? true,
        })
      } catch {
        // Keep current rendered blob if EXIF/ICC injection fails
      }
    }

    if (shouldPreserveGainMap && sourceBytes) {
      try {
        const { preserveUltraHdrOnExport } = await import('./hdr/ultrahdr-pipeline')
        finalBlob = await preserveUltraHdrOnExport(
          finalBlob,
          sourceBytes,
          result,
          options.quality,
        )
      } catch {
        // Keep primary JPEG blob if Ultra HDR Gain Map preservation fails
      }
    }

    if (finalBlob !== result.blob) {
      return {
        ...result,
        blob: finalBlob,
      }
    }
  }

  return result
}

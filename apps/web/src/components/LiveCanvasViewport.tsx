import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { t } from '../i18n'
import { PreviewRenderBridge } from '../services/render-bridge'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import type { PreviewRenderOutput } from '../types/studio'
import { FreeformOverlay } from './FreeformOverlay'
import { CurtainGripIcon, ImageIcon, UploadIcon } from './Icons'

interface LiveCanvasViewportProps {
  onImportFiles: (files: FileList | File[]) => void | Promise<void>
  onLoadSamples: () => void | Promise<void>
  onInitialRenderComplete?: () => void
  loadingSamples?: boolean
}

export function LiveCanvasViewport({
  onImportFiles,
  onLoadSamples,
  onInitialRenderComplete,
  loadingSamples = false,
}: LiveCanvasViewportProps) {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)
  const exportOptions = useStudioStore((s) => s.exportOptions)
  const photos = useStudioStore((s) => s.photos)
  const selectedPhotoId = useStudioStore((s) => s.selectedPhotoId)
  const zoom = useStudioStore((s) => s.zoom)
  const compareMode = useStudioStore((s) => s.compareMode)
  const compareSplit = useStudioStore((s) => s.compareSplit)
  const holdCompare = useStudioStore((s) => s.holdCompare)
  const customFonts = useStudioStore((s) => s.customFonts)

  const selectedPhoto = useMemo(
    () => photos.find((p) => p.id === selectedPhotoId) ?? null,
    [photos, selectedPhotoId],
  )
  const selectedPhotoRef = useRef(selectedPhoto)
  selectedPhotoRef.current = selectedPhoto

  const bridgeRef = useRef<PreviewRenderBridge | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const viewportRef = useRef<HTMLElement | null>(null)
  const viewportAreaRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const initialReportedRef = useRef(false)
  const previewUrlRef = useRef<string | null>(null)

  const [preview, setPreview] = useState<PreviewRenderOutput | null>(null)
  const previewRef = useRef<PreviewRenderOutput | null>(null)
  previewRef.current = preview
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [draggingPan, setDraggingPan] = useState(false)
  const panStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null)

  // Initialize and dispose PreviewRenderBridge
  useEffect(() => {
    const bridge = new PreviewRenderBridge()
    bridgeRef.current = bridge
    return () => {
      bridge.dispose()
      bridgeRef.current = null
      if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
    }
  }, [])

  // Reset pan when returning to fit mode or switching photo
  useEffect(() => {
    if (zoom === 'fit') {
      setPan({ x: 0, y: 0 })
    }
  }, [zoom, selectedPhotoId])

  const activePhotoId = selectedPhoto?.id ?? null
  const activePhotoFile = selectedPhoto?.file ?? null
  const activePhotoExifOverrides = selectedPhoto?.exifOverrides
  const activePhotoCustomBrandKey = selectedPhoto?.customBrandKey
  const activePhotoCustomLogoUrl = selectedPhoto?.customLogoUrl
  const activePhotoWideGamut = selectedPhoto?.isWideGamut
  const activePhotoPaletteOverride = selectedPhoto?.paletteOverride

  // Schedule preview render whenever active photo inputs, config, or custom fonts change
  useEffect(() => {
    const bridge = bridgeRef.current
    if (!bridge) {
      return
    }

    const photo = selectedPhotoRef.current
    if (!photo || !activePhotoId) {
      bridge.cancel()
      setRendering(false)
      setRenderError(null)
      setPreview((prev) => {
        if (prev?.blobUrl && prev.blobUrl.startsWith('blob:')) {
          URL.revokeObjectURL(prev.blobUrl)
        }
        previewUrlRef.current = null
        return null
      })
      return
    }

    setRendering(true)
    setRenderError(null)

    const customFontPayloads = customFonts.map((f) => ({
      family: f.family,
      buffer: f.buffer,
    }))

    bridge.schedule(
      photo,
      config,
      {
        format: 'image/jpeg',
        quality: 90,
        maxPreviewEdge: 1400,
        colorSpace: exportOptions.colorSpace,
        customFonts: customFontPayloads.length > 0 ? customFontPayloads : undefined,
        paletteOverride: activePhotoPaletteOverride,
      },
      (output) => {
        if (output.extractedPalette && output.extractedPalette.length > 0) {
          studioStore.setPhotoExtractedPalette(photo.id, output.extractedPalette)
        }
        setPreview((prev) => {
          if (prev?.blobUrl && prev.blobUrl !== output.blobUrl && prev.blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.blobUrl)
          }
          previewUrlRef.current = output.blobUrl
          return output
        })
        setRendering(false)
        setRenderError(null)
        if (!initialReportedRef.current) {
          initialReportedRef.current = true
          onInitialRenderComplete?.()
        }
      },
      (errorMsg) => {
        setRendering(false)
        setRenderError(errorMsg)
        if (!initialReportedRef.current) {
          initialReportedRef.current = true
          onInitialRenderComplete?.()
        }
      },
    )
  }, [
    activePhotoId,
    activePhotoFile,
    activePhotoExifOverrides,
    activePhotoCustomBrandKey,
    activePhotoCustomLogoUrl,
    activePhotoWideGamut,
    activePhotoPaletteOverride,
    config,
    customFonts,
    exportOptions.colorSpace,
    onInitialRenderComplete,
  ])

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void onImportFiles(e.target.files)
    }
    e.target.value = ''
  }

  // Attach non-passive wheel listener so preventDefault works cleanly in React 19
  useEffect(() => {
    const el = viewportRef.current
    if (!el) {
      return
    }
    const handleNativeWheel = (e: globalThis.WheelEvent) => {
      const currentPreview = previewRef.current
      if (!selectedPhotoRef.current || !currentPreview) {
        return
      }
      e.preventDefault()

      const currentZoom = zoomRef.current
      let currentScale: number
      if (currentZoom === 'fit') {
        const stageEl = stageRef.current
        if (stageEl && currentPreview.width > 0) {
          const rect = stageEl.getBoundingClientRect()
          currentScale = Math.max(0.1, rect.width / currentPreview.width)
        } else {
          currentScale = 1
        }
      } else {
        currentScale = currentZoom
      }

      const factor = e.deltaY < 0 ? 1.12 : 0.89
      const nextZoom = Math.max(0.15, Math.min(4, currentScale * factor))
      studioStore.setZoom(nextZoom)
    }
    el.addEventListener('wheel', handleNativeWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', handleNativeWheel)
    }
  }, [])

  const handlePanPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (zoom === 'fit' || e.button !== 0) {
      return
    }
    if (
      (e.target as HTMLElement).closest(
        '.sf-curtain-divider, .sf-freeform-box, .sf-freeform-toolbar',
      )
    ) {
      return
    }
    e.preventDefault()
    setDraggingPan(true)
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      originX: pan.x,
      originY: pan.y,
    }
  }

  useEffect(() => {
    if (!draggingPan) {
      return
    }
    const handleMove = (e: PointerEvent) => {
      if (!panStartRef.current) {
        return
      }
      setPan({
        x: panStartRef.current.originX + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.originY + (e.clientY - panStartRef.current.y),
      })
    }
    const handleUp = () => {
      setDraggingPan(false)
      panStartRef.current = null
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [draggingPan])

  const handleCurtainPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.preventDefault()
    const container = stageRef.current
    if (!container) {
      return
    }

    const updateSplitFromClientX = (clientX: number) => {
      const rect = container.getBoundingClientRect()
      if (rect.width <= 0) {
        return
      }
      const pct = ((clientX - rect.left) / rect.width) * 100
      studioStore.setCompareSplit(Math.max(0, Math.min(100, pct)))
    }

    updateSplitFromClientX(e.clientX)

    const onMove = (moveEvent: PointerEvent) => {
      updateSplitFromClientX(moveEvent.clientX)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const displaySrc = preview?.blobUrl || selectedPhoto?.objectUrl || ''

  const stageStyle = useMemo(() => {
    if (zoom === 'fit' || !preview) {
      return {
        transform: `translate(${pan.x}px, ${pan.y}px)`,
      }
    }
    return {
      width: `${Math.round(preview.width * zoom)}px`,
      height: `${Math.round(preview.height * zoom)}px`,
      transform: `translate(${pan.x}px, ${pan.y}px)`,
    }
  }, [zoom, preview, pan])

  return (
    <main
      ref={viewportRef}
      className="sf-viewport"
      aria-label="Live preview viewport"
      onPointerDown={handlePanPointerDown}
      style={{ cursor: zoom !== 'fit' ? (draggingPan ? 'grabbing' : 'grab') : 'default' }}
    >
      {!selectedPhoto ? (
        <div className="sf-viewport-empty">
          <ImageIcon size={24} />
          <h2 className="sf-viewport-empty-title">{t(locale, 'viewport.emptyTitle')}</h2>
          <p className="sf-viewport-empty-desc">{t(locale, 'viewport.emptyDesc')}</p>
          <div className="sf-viewport-empty-actions">
            <button
              type="button"
              className="sf-btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon size={13} />
              <span>{t(locale, 'viewport.emptyImport')}</span>
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              style={{ height: '34px', padding: '0 14px' }}
              disabled={loadingSamples}
              onClick={() => void onLoadSamples()}
            >
              <span>{t(locale, 'viewport.emptySamples')}</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif,.arw,.cr2,.cr3,.nef,.dng,.raf,.rw2,.orf,.pef,.srw,.zip,application/zip"
            multiple
            className="sf-sr-only"
            onChange={handleFileInput}
          />
        </div>
      ) : (
        <>
          <div ref={viewportAreaRef} className="sf-viewport-canvas-area">
            <div ref={stageRef} className="sf-viewport-stage" style={stageStyle}>
              {holdCompare ? (
                <div className="sf-hold-compare-wrap">
                  <img
                    src={selectedPhoto.objectUrl}
                    alt={`${selectedPhoto.fileName} original`}
                    className={`sf-viewport-img${zoom === 'fit' ? ' sf-viewport-img-fit' : ''}`}
                    style={
                      zoom !== 'fit'
                        ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' }
                        : undefined
                    }
                    draggable={false}
                  />
                  <span className="sf-curtain-badge sf-hold-compare-badge">
                    {t(locale, 'viewport.compareHold')}
                  </span>
                </div>
              ) : compareMode && preview ? (
                <div className="sf-curtain-container">
                  <img
                    src={preview.blobUrl}
                    alt={`${selectedPhoto.fileName} watermarked`}
                    className={`sf-viewport-img${zoom === 'fit' ? ' sf-viewport-img-fit' : ''}`}
                    style={
                      zoom !== 'fit'
                        ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' }
                        : undefined
                    }
                    draggable={false}
                  />
                  <img
                    src={selectedPhoto.objectUrl}
                    alt={`${selectedPhoto.fileName} original`}
                    className="sf-curtain-before"
                    style={{
                      clipPath: `inset(0 ${(100 - compareSplit).toFixed(2)}% 0 0)`,
                    }}
                    draggable={false}
                  />
                  <span className="sf-curtain-badge sf-curtain-badge-before">
                    {t(locale, 'viewport.before')}
                  </span>
                  <span className="sf-curtain-badge sf-curtain-badge-after">
                    {t(locale, 'viewport.after')}
                  </span>
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={t(locale, 'header.compare')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(compareSplit)}
                    className="sf-curtain-divider"
                    style={{ left: `${compareSplit}%` }}
                    onPointerDown={handleCurtainPointerDown}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') {
                        e.preventDefault()
                        studioStore.setCompareSplit(compareSplit - 2)
                      } else if (e.key === 'ArrowRight') {
                        e.preventDefault()
                        studioStore.setCompareSplit(compareSplit + 2)
                      }
                    }}
                  >
                    <div className="sf-curtain-grip">
                      <CurtainGripIcon size={12} />
                    </div>
                  </div>
                </div>
              ) : (
                displaySrc && (
                  <>
                    <img
                      src={displaySrc}
                      alt={selectedPhoto.fileName}
                      className={`sf-viewport-img${zoom === 'fit' ? ' sf-viewport-img-fit' : ''}`}
                      style={
                        zoom !== 'fit'
                          ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' }
                          : undefined
                      }
                      draggable={false}
                    />
                    {config.layoutMode === 'freeform' && preview && (
                      <FreeformOverlay previewWidth={preview.width} previewHeight={preview.height} />
                    )}
                  </>
                )
              )}
            </div>
          </div>

          <div className="sf-viewport-hud" role="status" aria-live="polite">
            <span className="sf-hud-dot" data-rendering={rendering} />
            {renderError ? (
              <span style={{ color: 'var(--sf-status-error)' }}>
                {t(locale, 'viewport.renderError', { error: renderError })}
              </span>
            ) : preview ? (
              <>
                <span>
                  {preview.originalWidth}×{preview.originalHeight} → {preview.width}×{preview.height}
                </span>
                <span>·</span>
                <span>{rendering ? t(locale, 'viewport.rendering') : `${preview.renderMs}ms`}</span>
                {preview.clamped && (
                  <span className="sf-hud-pill">{t(locale, 'viewport.clamped')}</span>
                )}
              </>
            ) : (
              <span>
                {selectedPhoto.width}×{selectedPhoto.height} · {t(locale, 'viewport.rendering')}
              </span>
            )}
          </div>
        </>
      )}
    </main>
  )
}

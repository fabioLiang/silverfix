import { useCallback, useEffect, useRef, useState } from 'react'
import { BUILTIN_PRESETS, decodePresetShareHash } from '@silverfix/core'
import { tinykeys } from 'tinykeys'
import { ExifEditorPanel } from './components/ExifEditorPanel'
import { ExportBar } from './components/ExportBar'
import { FilmstripSidebar } from './components/FilmstripSidebar'
import { FontManagerModal } from './components/FontManagerModal'
import { FramePanel } from './components/FramePanel'
import { GridSlicerModal } from './components/GridSlicerModal'
import { HeaderBar } from './components/HeaderBar'
import { CloseIcon, UploadIcon } from './components/Icons'
import { InspectorPanel, PresetSelectorGrid, StyleScopeBar } from './components/InspectorPanel'
import { LiveCanvasViewport } from './components/LiveCanvasViewport'
import { PresetManagerModal } from './components/PresetManagerModal'
import { SharePresetModal } from './components/SharePresetModal'
import { ShortcutsModal } from './components/ShortcutsModal'
import { TemplateEditorPanel } from './components/TemplateEditorPanel'
import { ToastContainer } from './components/ToastContainer'
import { t } from './i18n'
import { extractImagesFromClipboard } from './services/clipboard'
import { isSupportedImportFile } from './services/decode/format-decoder'
import { exportSinglePhoto, getExportFileName } from './services/export/single-export'
import { extractImageFilesFromZip, isZipFile } from './services/import/zip-reader'
import { createPhotoItemFromFile, loadBuiltinSamples } from './services/samples'
import { listLogos, listPresets, loadAndRegisterAllFonts } from './services/storage/asset-db'
import { selectActiveConfig, studioStore, useStudioStore } from './store/useStudioStore'
import type { MobileSheetTab, PhotoItem } from './types/studio'

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true
  }
  return target.isContentEditable
}

export default function App() {
  const locale = useStudioStore((s) => s.locale)
  const mobileSheet = useStudioStore((s) => s.mobileSheet)
  const hasSelectedPhoto = useStudioStore((s) => s.selectedPhotoId !== null)

  const [samplesLoaded, setSamplesLoaded] = useState(false)
  const [initialRenderDone, setInitialRenderDone] = useState(false)
  const [loadingSamples, setLoadingSamples] = useState(false)
  const [globalDragOver, setGlobalDragOver] = useState(false)
  const dragCounterRef = useRef(0)

  const appReady = samplesLoaded && initialRenderDone

  const handleImportFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const rawFiles = Array.from(fileList)
      const candidates: Array<{ file: File; fromZip: boolean }> = []
      let zipCount = 0

      for (const file of rawFiles) {
        if (isZipFile(file)) {
          zipCount++
          try {
            const extracted = await extractImageFilesFromZip(file)
            for (const entryFile of extracted) {
              if (!isZipFile(entryFile) && isSupportedImportFile(entryFile)) {
                candidates.push({ file: entryFile, fromZip: true })
              }
            }
          } catch {
            // Skip unreadable or invalid ZIP archive
          }
        } else if (isSupportedImportFile(file)) {
          candidates.push({ file, fromZip: false })
        }
      }

      if (candidates.length === 0) {
        studioStore.pushToast(
          'error',
          zipCount > 0 ? t(locale, 'toast.zipEmpty') : t(locale, 'toast.importUnsupported'),
        )
        return
      }

      const imported: PhotoItem[] = []
      let zipImportedCount = 0
      let heicUnsupportedCount = 0
      let rawPreviewFailedCount = 0

      for (const entry of candidates) {
        try {
          const item = await createPhotoItemFromFile(entry.file, entry.file.name, false, locale)
          imported.push(item)
          if (entry.fromZip) {
            zipImportedCount++
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          if (msg.includes('HEIC_UNSUPPORTED_BROWSER')) {
            heicUnsupportedCount++
          } else if (msg.includes('RAW_PREVIEW_NOT_FOUND')) {
            rawPreviewFailedCount++
          }
        }
      }

      if (heicUnsupportedCount > 0) {
        studioStore.pushToast('error', t(locale, 'toast.heicUnsupported'))
      }
      if (rawPreviewFailedCount > 0) {
        studioStore.pushToast('error', t(locale, 'toast.rawPreviewFailed'))
      }

      if (imported.length > 0) {
        studioStore.addPhotos(imported, true)
        studioStore.pushToast(
          'success',
          t(locale, zipImportedCount > 0 ? 'toast.zipImported' : 'toast.photosImported', {
            count: imported.length,
          }),
        )
      } else if (heicUnsupportedCount === 0 && rawPreviewFailedCount === 0) {
        studioStore.pushToast(
          'error',
          zipCount > 0 ? t(locale, 'toast.zipEmpty') : t(locale, 'toast.importUnsupported'),
        )
      }
    },
    [locale],
  )

  const handleLoadSamples = useCallback(
    async (silentToast = false): Promise<void> => {
      setLoadingSamples(true)
      try {
        const samples = await loadBuiltinSamples(import.meta.env.BASE_URL || '/')
        if (samples.length > 0) {
          studioStore.addPhotos(samples, studioStore.getState().selectedPhotoId === null)
          if (!silentToast) {
            studioStore.pushToast(
              'success',
              t(studioStore.getState().locale, 'toast.samplesLoaded', { count: samples.length }),
            )
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        studioStore.pushToast(
          'error',
          t(studioStore.getState().locale, 'toast.samplesFailed', { error: msg }),
        )
      } finally {
        setLoadingSamples(false)
      }
    },
    [],
  )

  // Initial mount: auto-load built-in sample photos
  useEffect(() => {
    let cancelled = false

    async function bootstrapSamples() {
      if (studioStore.getState().photos.length === 0) {
        setLoadingSamples(true)
        try {
          const samples = await loadBuiltinSamples(import.meta.env.BASE_URL || '/')
          if (cancelled) {
            for (const item of samples) {
              if (item.objectUrl.startsWith('blob:')) {
                URL.revokeObjectURL(item.objectUrl)
              }
            }
            return
          }
          if (studioStore.getState().photos.length === 0 && samples.length > 0) {
            studioStore.addPhotos(samples, true)
          }
          setSamplesLoaded(true)
          if (samples.length === 0) {
            setInitialRenderDone(true)
          }
        } catch (err) {
          if (!cancelled) {
            const msg = err instanceof Error ? err.message : String(err)
            studioStore.pushToast(
              'error',
              t(studioStore.getState().locale, 'toast.samplesFailed', { error: msg }),
            )
            setSamplesLoaded(true)
            setInitialRenderDone(true)
          }
        } finally {
          if (!cancelled) {
            setLoadingSamples(false)
          }
        }
      } else {
        setSamplesLoaded(true)
      }
    }

    void bootstrapSamples()

    return () => {
      cancelled = true
    }
  }, [])

  // Initial mount: hydrate custom fonts, logos, and user presets from IndexedDB
  useEffect(() => {
    let cancelled = false

    async function hydrateAssets() {
      try {
        const [fonts, logos, presets] = await Promise.all([
          loadAndRegisterAllFonts(),
          listLogos(),
          listPresets(),
        ])
        if (cancelled) {
          return
        }
        studioStore.setCustomFonts(fonts)
        studioStore.setCustomLogos(logos)
        studioStore.setUserPresets(presets)

        const currentPresetId = studioStore.getState().activePresetId
        if (
          currentPresetId &&
          !BUILTIN_PRESETS.some((p) => p.id === currentPresetId) &&
          !presets.some((p) => p.id === currentPresetId)
        ) {
          studioStore.setActivePresetId(null)
        }
      } catch {
        // Ignore IndexedDB failures in restricted browser modes
      }
    }

    void hydrateAssets()

    return () => {
      cancelled = true
    }
  }, [])

  // Initial mount: decode shared preset from URL hash (#preset=...)
  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const rawHash = window.location.hash
    if (!rawHash || !rawHash.startsWith('#preset=')) {
      return
    }

    const decoded = decodePresetShareHash(rawHash)
    const activeLocale = studioStore.getState().locale
    if (!decoded) {
      studioStore.pushToast('error', t(activeLocale, 'toast.sharedPresetInvalid'))
      return
    }

    studioStore.applySharedPresetConfig(decoded.configPatch)
    const label = decoded.name?.trim()
    studioStore.pushToast(
      'success',
      label
        ? t(activeLocale, 'toast.sharedPresetLoaded', { name: label })
        : t(activeLocale, 'toast.sharedPresetLoadedAnon'),
      {
        label: t(activeLocale, 'toast.sharedPresetUndo'),
        onAction: () => {
          if (studioStore.undo()) {
            studioStore.pushToast('info', t(studioStore.getState().locale, 'toast.undone'))
          }
        },
      },
    )

    try {
      const cleanUrl = `${window.location.pathname}${window.location.search}`
      window.history.replaceState(null, '', cleanUrl)
    } catch {
      // Ignore restricted history API environments
    }
  }, [])

  // Global clipboard image paste workflow (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) {
        return
      }
      const files = extractImagesFromClipboard(e)
      if (files.length === 0) {
        return
      }
      e.preventDefault()
      void (async () => {
        const activeLocale = studioStore.getState().locale
        const imported: PhotoItem[] = []
        for (const file of files) {
          try {
            const item = await createPhotoItemFromFile(file, file.name, false, activeLocale)
            imported.push(item)
          } catch {
            // Skip undecodable clipboard images
          }
        }
        if (imported.length > 0) {
          studioStore.addPhotos(imported, true)
          studioStore.pushToast(
            'success',
            t(activeLocale, 'toast.clipboardImported', { count: imported.length }),
          )
        }
      })()
    }

    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [])

  // Safety guard: if photos were cleared before initial render completed
  useEffect(() => {
    if (samplesLoaded && !hasSelectedPhoto && !initialRenderDone) {
      setInitialRenderDone(true)
    }
  }, [samplesLoaded, hasSelectedPhoto, initialRenderDone])

  // Global darkroom keyboard shortcuts via tinykeys + Hold-Space original compare
  useEffect(() => {
    const triggerQuickExport = () => {
      const s = studioStore.getState()
      const photo = s.photos.find((p) => p.id === s.selectedPhotoId)
      if (!photo || s.batchProgress?.active) {
        return
      }
      const activeConfig = selectActiveConfig(s)
      const customFontPayloads = s.customFonts.map((f) => ({
        family: f.family,
        buffer: f.buffer,
      }))
      void exportSinglePhoto(
        photo,
        activeConfig,
        s.exportFormat,
        s.exportQuality,
        customFontPayloads.length > 0 ? customFontPayloads : undefined,
        s.exportOptions,
      )
        .then((result) => {
          const fileName = getExportFileName(photo.fileName, s.exportFormat)
          studioStore.pushToast(
            'success',
            t(studioStore.getState().locale, 'toast.exportDone', {
              fileName,
              width: result.width,
              height: result.height,
              ms: result.renderMs,
            }),
          )
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err)
          studioStore.pushToast(
            'error',
            t(studioStore.getState().locale, 'toast.exportFailed', { error: msg }),
          )
        })
    }

    const doUndo = (e: KeyboardEvent) => {
      e.preventDefault()
      if (studioStore.undo()) {
        studioStore.pushToast('info', t(studioStore.getState().locale, 'toast.undone'))
      }
    }

    const doRedo = (e: KeyboardEvent) => {
      e.preventDefault()
      if (studioStore.redo()) {
        studioStore.pushToast('info', t(studioStore.getState().locale, 'toast.redone'))
      }
    }

    const toggleShortcutsModal = (e: KeyboardEvent) => {
      e.preventDefault()
      const cur = studioStore.getState().activeModal
      studioStore.setActiveModal(cur === 'shortcuts' ? 'none' : 'shortcuts')
    }

    const unsubscribeKeys = tinykeys(
      window,
      {
        '$mod+z': doUndo,
        '$mod+Shift+z': doRedo,
        '$mod+y': doRedo,
        '$mod+s': (e) => {
          e.preventDefault()
          triggerQuickExport()
        },
        ArrowLeft: (e) => {
          if (e.target instanceof HTMLElement && e.target.closest('.sf-freeform-overlay, .sf-curtain-divider')) {
            return
          }
          if (studioStore.getState().activeModal !== 'none') {
            return
          }
          if (studioStore.selectAdjacentPhoto(-1)) {
            e.preventDefault()
          }
        },
        ArrowRight: (e) => {
          if (e.target instanceof HTMLElement && e.target.closest('.sf-freeform-overlay, .sf-curtain-divider')) {
            return
          }
          if (studioStore.getState().activeModal !== 'none') {
            return
          }
          if (studioStore.selectAdjacentPhoto(1)) {
            e.preventDefault()
          }
        },
        'Shift+?': toggleShortcutsModal,
        '\\': (e) => {
          if (studioStore.getState().selectedPhotoId) {
            e.preventDefault()
            studioStore.toggleCompareMode()
          }
        },
        Escape: (e) => {
          if (studioStore.getState().mobileSheet !== 'none') {
            e.preventDefault()
            studioStore.setMobileSheet('none')
          }
        },
      },
      {
        ignore: (event) => isEditableElement(event.target),
      },
    )

    const handleSpaceDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) {
        return
      }
      if (isEditableElement(e.target)) {
        return
      }
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === 'BUTTON' || e.target.tagName === 'A' || e.target.closest('[role="dialog"]'))
      ) {
        return
      }
      const s = studioStore.getState()
      if (!s.selectedPhotoId || s.activeModal !== 'none') {
        return
      }
      e.preventDefault()
      studioStore.setHoldCompare(true)
    }

    const handleSpaceUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && studioStore.getState().holdCompare) {
        studioStore.setHoldCompare(false)
      }
    }

    const handleBlur = () => {
      if (studioStore.getState().holdCompare) {
        studioStore.setHoldCompare(false)
      }
    }

    window.addEventListener('keydown', handleSpaceDown)
    window.addEventListener('keyup', handleSpaceUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      unsubscribeKeys()
      window.removeEventListener('keydown', handleSpaceDown)
      window.removeEventListener('keyup', handleSpaceUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  // Global file drag & drop overlay
  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault()
        dragCounterRef.current += 1
        setGlobalDragOver(true)
      }
    }

    const handleDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault()
      }
    }

    const handleDragLeave = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1)
        if (dragCounterRef.current === 0) {
          setGlobalDragOver(false)
        }
      }
    }

    const handleDrop = (e: DragEvent) => {
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        e.preventDefault()
        dragCounterRef.current = 0
        setGlobalDragOver(false)
        void handleImportFiles(e.dataTransfer.files)
      } else {
        dragCounterRef.current = 0
        setGlobalDragOver(false)
      }
    }

    window.addEventListener('dragenter', handleDragEnter)
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragenter', handleDragEnter)
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('drop', handleDrop)
    }
  }, [handleImportFiles])

  const handleInitialRenderComplete = useCallback(() => {
    setInitialRenderDone(true)
  }, [])

  const mobileTabs: ReadonlyArray<{ id: Exclude<MobileSheetTab, 'none'>; label: string }> = [
    { id: 'presets', label: t(locale, 'mobile.presets') },
    { id: 'frame', label: t(locale, 'mobile.frame') },
    { id: 'templates', label: t(locale, 'mobile.templates') },
    { id: 'exif', label: t(locale, 'mobile.exif') },
    { id: 'export', label: t(locale, 'mobile.export') },
  ]

  return (
    <div className="sf-app-shell" data-app-ready={appReady ? 'true' : 'false'}>
      <HeaderBar />

      <div className="sf-workbench">
        <FilmstripSidebar
          onImportFiles={handleImportFiles}
          onLoadSamples={() => handleLoadSamples(false)}
          loadingSamples={loadingSamples}
        />

        <LiveCanvasViewport
          onImportFiles={handleImportFiles}
          onLoadSamples={() => handleLoadSamples(false)}
          onInitialRenderComplete={handleInitialRenderComplete}
          loadingSamples={loadingSamples}
        />

        <InspectorPanel />
      </div>

      {mobileSheet !== 'none' && (
        <div
          className="sf-mobile-sheet-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              studioStore.setMobileSheet('none')
            }
          }}
        >
          <div className="sf-mobile-sheet" role="dialog" aria-modal="true">
            <div className="sf-dialog-header">
              <span className="sf-eyebrow">
                {mobileTabs.find((tab) => tab.id === mobileSheet)?.label}
              </span>
              <button
                type="button"
                className="sf-icon-btn"
                aria-label={t(locale, 'mobile.close')}
                onClick={() => studioStore.setMobileSheet('none')}
              >
                <CloseIcon size={12} />
              </button>
            </div>
            <div className="sf-inspector-body">
              {mobileSheet === 'presets' && (
                <>
                  <PresetSelectorGrid />
                  <StyleScopeBar includeTestIds={false} />
                </>
              )}
              {mobileSheet === 'frame' && <FramePanel />}
              {mobileSheet === 'templates' && <TemplateEditorPanel />}
              {mobileSheet === 'exif' && <ExifEditorPanel />}
              {mobileSheet === 'export' && <ExportBar />}
            </div>
          </div>
        </div>
      )}

      <nav className="sf-mobile-dock" aria-label="Mobile Studio Controls">
        {mobileTabs.map((tab) => {
          const active = mobileSheet === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              className="sf-mobile-dock-btn"
              data-active={active}
              onClick={() => studioStore.setMobileSheet(active ? 'none' : tab.id)}
            >
              {tab.label}
            </button>
          )
        })}
      </nav>

      {globalDragOver && (
        <div className="sf-drop-overlay" aria-live="polite">
          <div className="sf-drop-overlay-box">
            <UploadIcon size={24} />
            <h2 className="sf-viewport-empty-title" style={{ marginTop: '10px' }}>
              {t(locale, 'viewport.dropTitle')}
            </h2>
            <p className="sf-viewport-empty-desc" style={{ marginTop: '6px' }}>
              {t(locale, 'viewport.dropDesc')}
            </p>
          </div>
        </div>
      )}

      <FontManagerModal />
      <PresetManagerModal />
      <GridSlicerModal />
      <SharePresetModal />
      <ShortcutsModal />
      <ToastContainer />
    </div>
  )
}

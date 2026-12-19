import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../i18n'
import { getExportFileName } from '../services/export/single-export'
import {
  getDesktopInfo,
  isTauriDesktop,
  pickDesktopDirectory,
  readDesktopFileBytes,
  startDesktopWatchFolder,
  stopDesktopWatchFolder,
  writeDesktopExport,
  type DesktopInfo,
  type WatchFileEvent,
} from '../services/platform/desktop-bridge'
import { renderFullResolution } from '../services/render-bridge'
import { createPhotoItemFromFile } from '../services/samples'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import { FolderIcon } from './Icons'
import { Dialog } from './ui/Dialog'

const STORAGE_WATCH_DIRS_KEY = 'silverfix.desktop.watchFolders.v1'
const MAX_RECENT_FILES = 30

interface RecentWatchItem {
  id: string
  filename: string
  status: 'ok' | 'error'
  detail?: string
}

interface WatchFolderModalProps {
  open: boolean
  onClose: () => void
  onWatchingChange?: (watching: boolean) => void
}

function loadSavedDirs(): { inputDir: string; outputDir: string } {
  if (typeof localStorage === 'undefined') {
    return { inputDir: '', outputDir: '' }
  }
  try {
    const raw = localStorage.getItem(STORAGE_WATCH_DIRS_KEY)
    if (!raw) {
      return { inputDir: '', outputDir: '' }
    }
    const parsed = JSON.parse(raw) as Partial<{ inputDir: string; outputDir: string }>
    return {
      inputDir: typeof parsed.inputDir === 'string' ? parsed.inputDir : '',
      outputDir: typeof parsed.outputDir === 'string' ? parsed.outputDir : '',
    }
  } catch {
    return { inputDir: '', outputDir: '' }
  }
}

function persistDirs(inputDir: string, outputDir: string): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(STORAGE_WATCH_DIRS_KEY, JSON.stringify({ inputDir, outputDir }))
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function inferMimeType(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.png')) {
    return 'image/png'
  }
  if (lower.endsWith('.webp')) {
    return 'image/webp'
  }
  if (lower.endsWith('.heic')) {
    return 'image/heic'
  }
  if (lower.endsWith('.heif')) {
    return 'image/heif'
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg'
  }
  return 'application/octet-stream'
}

export function WatchFolderModal({ open, onClose, onWatchingChange }: WatchFolderModalProps) {
  const locale = useStudioStore((s) => s.locale)
  const isDesktop = useMemo(() => isTauriDesktop(), [])

  const initialDirs = useMemo(() => loadSavedDirs(), [])
  const [inputDir, setInputDir] = useState(initialDirs.inputDir)
  const [outputDir, setOutputDir] = useState(initialDirs.outputDir)
  const [watching, setWatching] = useState(false)
  const [processingCount, setProcessingCount] = useState(0)
  const [processedCount, setProcessedCount] = useState(0)
  const [recentFiles, setRecentFiles] = useState<RecentWatchItem[]>([])
  const [starting, setStarting] = useState(false)
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null)

  const stopFnRef = useRef<(() => void) | null>(null)
  const queueRef = useRef<WatchFileEvent[]>([])
  const drainingRef = useRef(false)
  const mountedRef = useRef(true)
  const fallbackOutputDirRef = useRef(outputDir)

  useEffect(() => {
    fallbackOutputDirRef.current = outputDir
  }, [outputDir])

  useEffect(() => {
    onWatchingChange?.(watching)
  }, [watching, onWatchingChange])

  useEffect(() => {
    if (!isDesktop || !open || desktopInfo) {
      return
    }
    let cancelled = false
    void getDesktopInfo()
      .then((info) => {
        if (!cancelled && info) {
          setDesktopInfo(info)
        }
      })
      .catch(() => {
        // Metadata badge is optional
      })
    return () => {
      cancelled = true
    }
  }, [isDesktop, open, desktopInfo])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (stopFnRef.current) {
        const stop = stopFnRef.current
        stopFnRef.current = null
        stop()
      }
    }
  }, [])

  const pushRecent = useCallback((item: RecentWatchItem) => {
    if (!mountedRef.current) {
      return
    }
    setRecentFiles((prev) => [item, ...prev].slice(0, MAX_RECENT_FILES))
  }, [])

  const drainQueue = useCallback(async () => {
    if (drainingRef.current) {
      return
    }
    drainingRef.current = true

    try {
      while (queueRef.current.length > 0 && mountedRef.current) {
        const event = queueRef.current.shift()
        if (!event) {
          continue
        }

        if (mountedRef.current) {
          setProcessingCount(queueRef.current.length + 1)
        }

        const state = studioStore.getState()
        const targetOutputDir = event.outputDir || fallbackOutputDirRef.current.trim()
        const outputFileName = getExportFileName(event.filename, state.exportFormat)
        let photoObjectUrl: string | null = null
        let photoThumbUrl: string | null = null

        try {
          const rawBytes = await readDesktopFileBytes(event.path)
          const copied = new Uint8Array(rawBytes)
          const mimeType = inferMimeType(event.filename)
          const blob = new Blob([copied], { type: mimeType })

          const photo = await createPhotoItemFromFile(blob, event.filename, false, state.locale)
          photoObjectUrl = photo.objectUrl
          photoThumbUrl = photo.thumbnailUrl

          const customFontPayloads =
            state.customFonts.length > 0
              ? state.customFonts.map((f) => ({ family: f.family, buffer: f.buffer }))
              : undefined

          const result = await renderFullResolution(photo, state.config, {
            format: state.exportFormat,
            quality: state.exportQuality,
            customFonts: customFontPayloads,
            colorSpace: state.exportOptions.colorSpace,
            preserveExif: state.exportOptions.preserveExif,
            stripGps: state.exportOptions.stripGps,
            preserveIccProfile: state.exportOptions.preserveIccProfile,
            preserveGainMap: state.exportOptions.preserveGainMap,
          })

          const exportBytes = new Uint8Array(await result.blob.arrayBuffer())
          const savedPath = await writeDesktopExport(targetOutputDir, outputFileName, exportBytes)

          if (mountedRef.current) {
            setProcessedCount((c) => c + 1)
          }
          pushRecent({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            filename: outputFileName,
            status: 'ok',
            detail: savedPath,
          })
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          pushRecent({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            filename: event.filename,
            status: 'error',
            detail: msg,
          })
          studioStore.pushToast(
            'error',
            t(state.locale, 'watchFolder.fileError', { file: event.filename, error: msg }),
          )
        } finally {
          if (photoObjectUrl && photoObjectUrl.startsWith('blob:')) {
            URL.revokeObjectURL(photoObjectUrl)
          }
          if (photoThumbUrl && photoThumbUrl.startsWith('blob:')) {
            URL.revokeObjectURL(photoThumbUrl)
          }
        }
      }
    } finally {
      drainingRef.current = false
      if (mountedRef.current) {
        setProcessingCount(0)
      }
    }
  }, [pushRecent])

  const handleBrowse = async (target: 'input' | 'output') => {
    if (!isDesktop || watching) {
      return
    }
    const title =
      target === 'input'
        ? t(locale, 'watchFolder.inputLabel')
        : t(locale, 'watchFolder.outputLabel')
    const picked = await pickDesktopDirectory(title)
    if (!picked) {
      return
    }
    if (target === 'input') {
      setInputDir(picked)
      persistDirs(picked, outputDir)
    } else {
      setOutputDir(picked)
      persistDirs(inputDir, picked)
    }
  }

  const handleStart = async () => {
    if (!isDesktop || watching || starting) {
      return
    }
    const trimmedIn = inputDir.trim()
    const trimmedOut = outputDir.trim()
    if (!trimmedIn || !trimmedOut) {
      studioStore.pushToast('error', t(locale, 'watchFolder.pathsRequired'))
      return
    }

    persistDirs(trimmedIn, trimmedOut)
    setStarting(true)
    try {
      const stop = await startDesktopWatchFolder(trimmedIn, trimmedOut, (event) => {
        queueRef.current.push(event)
        void drainQueue()
      })
      stopFnRef.current = stop
      setWatching(true)
      studioStore.pushToast('success', t(locale, 'watchFolder.startedToast'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'watchFolder.startError', { error: msg }))
    } finally {
      setStarting(false)
    }
  }

  const handleStop = async () => {
    queueRef.current = []
    if (stopFnRef.current) {
      const stop = stopFnRef.current
      stopFnRef.current = null
      stop()
    } else if (isDesktop) {
      await stopDesktopWatchFolder().catch(() => {
        // Ignore teardown errors
      })
    }
    setWatching(false)
    setProcessingCount(0)
    studioStore.pushToast('info', t(locale, 'watchFolder.stoppedToast'))
  }

  const statusLabel = !watching
    ? t(locale, 'watchFolder.statusIdle')
    : processingCount > 0
      ? t(locale, 'watchFolder.statusProcessing')
      : t(locale, 'watchFolder.statusWatching')

  const dotState = !watching ? 'idle' : processingCount > 0 ? 'processing' : 'watching'

  return (
    <Dialog
      open={open}
      title={t(locale, 'watchFolder.title')}
      maxWidth={500}
      onClose={onClose}
    >
      <div className="sf-manager-stack">
        {!isDesktop ? (
          <div className="sf-notice-banner">{t(locale, 'watchFolder.desktopOnly')}</div>
        ) : (
          <>
            <p className="sf-label-muted" style={{ margin: 0 }}>
              {t(locale, 'watchFolder.desc')}
            </p>

            <div className="sf-manager-section">
              <label htmlFor="sf-watch-input-dir" className="sf-label">
                {t(locale, 'watchFolder.inputLabel')}
              </label>
              <div className="sf-watch-path-row">
                <input
                  id="sf-watch-input-dir"
                  type="text"
                  className="sf-input sf-mono-num"
                  disabled={watching || starting}
                  value={inputDir}
                  placeholder={t(locale, 'watchFolder.inputPlaceholder')}
                  onChange={(e) => {
                    const next = e.target.value
                    setInputDir(next)
                    persistDirs(next, outputDir)
                  }}
                />
                <button
                  type="button"
                  className="sf-btn sf-btn-outline"
                  style={{ height: '28px', flexShrink: 0 }}
                  disabled={watching || starting}
                  onClick={() => void handleBrowse('input')}
                >
                  <FolderIcon size={12} />
                  <span>{t(locale, 'watchFolder.browse')}</span>
                </button>
              </div>
            </div>

            <div className="sf-manager-section">
              <label htmlFor="sf-watch-output-dir" className="sf-label">
                {t(locale, 'watchFolder.outputLabel')}
              </label>
              <div className="sf-watch-path-row">
                <input
                  id="sf-watch-output-dir"
                  type="text"
                  className="sf-input sf-mono-num"
                  disabled={watching || starting}
                  value={outputDir}
                  placeholder={t(locale, 'watchFolder.outputPlaceholder')}
                  onChange={(e) => {
                    const next = e.target.value
                    setOutputDir(next)
                    persistDirs(inputDir, next)
                  }}
                />
                <button
                  type="button"
                  className="sf-btn sf-btn-outline"
                  style={{ height: '28px', flexShrink: 0 }}
                  disabled={watching || starting}
                  onClick={() => void handleBrowse('output')}
                >
                  <FolderIcon size={12} />
                  <span>{t(locale, 'watchFolder.browse')}</span>
                </button>
              </div>
            </div>

            <div className="sf-watch-status-bar">
              <div className="sf-watch-status-group">
                <span className="sf-watch-status-pill">
                  <span
                    className="sf-watch-dot"
                    data-active={watching ? 'true' : 'false'}
                    data-state={dotState}
                  />
                  <span>{statusLabel}</span>
                </span>
                <span className="sf-watch-count sf-mono-num">
                  {t(locale, 'watchFolder.processedCount', { count: processedCount })}
                </span>
              </div>

              {watching ? (
                <button
                  type="button"
                  className="sf-btn sf-btn-outline"
                  data-testid="watch-folder-stop-btn"
                  onClick={() => void handleStop()}
                >
                  {t(locale, 'watchFolder.stop')}
                </button>
              ) : (
                <button
                  type="button"
                  className="sf-btn-primary"
                  style={{ height: '28px', padding: '0 12px' }}
                  disabled={starting}
                  data-testid="watch-folder-start-btn"
                  onClick={() => void handleStart()}
                >
                  {t(locale, 'watchFolder.start')}
                </button>
              )}
            </div>

            <div className="sf-manager-section">
              <div className="sf-watch-actions">
                <span className="sf-eyebrow">{t(locale, 'watchFolder.recentTitle')}</span>
                {desktopInfo && (
                  <span className="sf-watch-meta sf-mono-num">
                    {t(locale, 'watchFolder.desktopMeta', {
                      version: desktopInfo.version,
                      os: desktopInfo.os,
                      arch: desktopInfo.arch,
                    })}
                  </span>
                )}
              </div>

              {recentFiles.length === 0 ? (
                <div className="sf-notice-banner">{t(locale, 'watchFolder.recentEmpty')}</div>
              ) : (
                <div className="sf-watch-recent-list" data-testid="watch-folder-recent-list">
                  {recentFiles.map((item) => (
                    <div key={item.id} className="sf-watch-recent-item" title={item.detail}>
                      <span className="sf-watch-recent-name sf-mono-num">{item.filename}</span>
                      <span className="sf-watch-recent-status" data-status={item.status}>
                        {item.status === 'ok'
                          ? t(locale, 'watchFolder.fileStatusOk')
                          : t(locale, 'watchFolder.fileStatusError')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

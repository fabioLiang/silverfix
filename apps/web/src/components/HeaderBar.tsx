import { useMemo, useState } from 'react'
import { t } from '../i18n'
import { isTauriDesktop } from '../services/platform/desktop-bridge'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import {
  CompareIcon,
  FolderIcon,
  FontIcon,
  GitHubIcon,
  KeyboardIcon,
  MoonIcon,
  RedoIcon,
  ResetIcon,
  ShareIcon,
  SilverFixMark,
  SunIcon,
  UndoIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './Icons'
import { WatchFolderModal } from './WatchFolderModal'

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

function stepZoom(current: 'fit' | number, direction: 1 | -1): number {
  const base = current === 'fit' ? 1 : current
  if (direction > 0) {
    for (const s of ZOOM_STEPS) {
      if (s > base + 0.01) {
        return s
      }
    }
    return ZOOM_STEPS[ZOOM_STEPS.length - 1]
  }
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (ZOOM_STEPS[i] < base - 0.01) {
      return ZOOM_STEPS[i]
    }
  }
  return ZOOM_STEPS[0]
}

export function HeaderBar() {
  const locale = useStudioStore((s) => s.locale)
  const theme = useStudioStore((s) => s.theme)
  const zoom = useStudioStore((s) => s.zoom)
  const compareMode = useStudioStore((s) => s.compareMode)
  const hasPhoto = useStudioStore((s) => s.selectedPhotoId !== null)
  const canUndo = useStudioStore((s) => s.past.length > 0)
  const canRedo = useStudioStore((s) => s.future.length > 0)
  const isDesktop = useMemo(() => isTauriDesktop(), [])
  const [watchModalOpen, setWatchModalOpen] = useState(false)
  const [watchActive, setWatchActive] = useState(false)

  const zoomLabel = zoom === 'fit' ? 'AUTO' : `${Math.round(zoom * 100)}%`

  const handleUndo = () => {
    if (studioStore.undo()) {
      studioStore.pushToast('info', t(locale, 'toast.undone'))
    }
  }

  const handleRedo = () => {
    if (studioStore.redo()) {
      studioStore.pushToast('info', t(locale, 'toast.redone'))
    }
  }

  const handleReset = () => {
    studioStore.resetConfig()
    studioStore.pushToast('info', t(locale, 'toast.configReset'))
  }

  return (
    <header className="sf-header">
      <div className="sf-header-left">
        <div className="sf-brand">
          <span className="sf-brand-mark">
            <SilverFixMark size={18} />
          </span>
          <span className="sf-brand-title">{t(locale, 'app.title')}</span>
          <span className="sf-brand-subtitle">{t(locale, 'app.subtitle')}</span>
        </div>

        <div className="sf-toolbar-group" role="group" aria-label="History">
          <button
            type="button"
            className="sf-icon-btn"
            disabled={!canUndo}
            onClick={handleUndo}
            title={t(locale, 'header.undo')}
            aria-label={t(locale, 'header.undo')}
          >
            <UndoIcon size={14} />
          </button>
          <button
            type="button"
            className="sf-icon-btn"
            disabled={!canRedo}
            onClick={handleRedo}
            title={t(locale, 'header.redo')}
            aria-label={t(locale, 'header.redo')}
          >
            <RedoIcon size={14} />
          </button>
        </div>
      </div>

      <div className="sf-header-center">
        <div className="sf-toolbar-group" role="group" aria-label="Zoom">
          <button
            type="button"
            className={`sf-btn${zoom === 'fit' ? ' is-active' : ''}`}
            onClick={() => studioStore.setZoom('fit')}
            title={t(locale, 'header.zoomFit')}
          >
            {t(locale, 'header.zoomFit')}
          </button>
          <button
            type="button"
            className="sf-icon-btn sf-header-hide-sm"
            onClick={() => studioStore.setZoom(stepZoom(zoom, -1))}
            title={t(locale, 'header.zoomOut')}
            aria-label={t(locale, 'header.zoomOut')}
          >
            <ZoomOutIcon size={13} />
          </button>
          <span className="sf-zoom-readout sf-mono-num sf-header-hide-sm" aria-live="polite">
            {zoomLabel}
          </span>
          <button
            type="button"
            className="sf-icon-btn sf-header-hide-sm"
            onClick={() => studioStore.setZoom(stepZoom(zoom, 1))}
            title={t(locale, 'header.zoomIn')}
            aria-label={t(locale, 'header.zoomIn')}
          >
            <ZoomInIcon size={13} />
          </button>
          <button
            type="button"
            className={`sf-btn sf-mono-num sf-header-hide-sm${zoom === 1 ? ' is-active' : ''}`}
            onClick={() => studioStore.setZoom(1)}
            title={t(locale, 'header.zoom100')}
          >
            {t(locale, 'header.zoom100')}
          </button>
        </div>

        <button
          type="button"
          className={`sf-btn sf-btn-outline${compareMode ? ' is-active' : ''}`}
          disabled={!hasPhoto}
          aria-pressed={compareMode}
          onClick={() => studioStore.toggleCompareMode()}
          title={t(locale, 'header.compare')}
          aria-label={t(locale, 'header.compare')}
        >
          <CompareIcon size={13} />
          <span className="sf-btn-label">{t(locale, 'header.compare')}</span>
        </button>
      </div>

      <div className="sf-header-right">
        <button
          type="button"
          className="sf-btn sf-btn-outline"
          onClick={() => studioStore.setActiveModal('share')}
          title={t(locale, 'share.openBtn')}
          aria-label={t(locale, 'share.openBtn')}
          data-testid="header-share-btn"
        >
          <ShareIcon size={13} />
          <span className="sf-btn-label">{t(locale, 'header.share')}</span>
        </button>

        <button
          type="button"
          className="sf-btn sf-btn-outline"
          onClick={() => studioStore.setActiveModal('fonts')}
          title={t(locale, 'header.fonts')}
          aria-label={t(locale, 'header.fonts')}
          data-testid="header-fonts-btn"
        >
          <FontIcon size={13} />
          <span className="sf-btn-label">{t(locale, 'header.fonts')}</span>
        </button>

        {isDesktop && (
          <button
            type="button"
            className={`sf-btn sf-btn-outline${watchActive ? ' is-active' : ''}`}
            onClick={() => setWatchModalOpen(true)}
            title={t(locale, 'header.watchFolder')}
            aria-label={t(locale, 'header.watchFolder')}
            data-testid="header-watch-folder-btn"
          >
            <FolderIcon size={13} />
            <span className="sf-btn-label">{t(locale, 'header.watchFolder')}</span>
            {watchActive && <span className="sf-watch-dot" data-active="true" aria-hidden="true" />}
          </button>
        )}

        <button
          type="button"
          className="sf-icon-btn sf-header-hide-sm"
          onClick={() => studioStore.setActiveModal('shortcuts')}
          title={t(locale, 'header.shortcuts')}
          aria-label={t(locale, 'header.shortcuts')}
          data-testid="header-shortcuts-btn"
        >
          <KeyboardIcon size={13} />
        </button>

        <button
          type="button"
          className="sf-icon-btn"
          onClick={() => studioStore.setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? t(locale, 'header.themeToLight') : t(locale, 'header.themeToDark')}
          aria-label={
            theme === 'dark' ? t(locale, 'header.themeToLight') : t(locale, 'header.themeToDark')
          }
          data-testid="theme-toggle"
        >
          {theme === 'dark' ? <SunIcon size={14} /> : <MoonIcon size={14} />}
        </button>

        <button
          type="button"
          className="sf-btn sf-mono-num"
          onClick={() => studioStore.setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
          data-testid="locale-toggle"
        >
          {locale === 'zh-CN' ? 'EN' : '中文'}
        </button>

        <button
          type="button"
          className="sf-btn"
          onClick={handleReset}
          title={t(locale, 'header.reset')}
          aria-label={t(locale, 'header.reset')}
        >
          <ResetIcon size={13} />
          <span className="sf-btn-label">{t(locale, 'header.reset')}</span>
        </button>

        <a
          href="https://github.com/fabioLiang/silverfix"
          target="_blank"
          rel="noopener noreferrer"
          className="sf-icon-btn sf-header-link sf-header-hide-sm"
          title={t(locale, 'header.github')}
          aria-label={t(locale, 'header.github')}
        >
          <GitHubIcon size={14} />
        </a>
      </div>
      {isDesktop && (
        <WatchFolderModal
          open={watchModalOpen}
          onClose={() => setWatchModalOpen(false)}
          onWatchingChange={setWatchActive}
        />
      )}
    </header>
  )
}

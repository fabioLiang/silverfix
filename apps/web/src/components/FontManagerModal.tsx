import { useRef, useState, type ChangeEvent } from 'react'
import { t } from '../i18n'
import {
  deleteFont,
  listFonts,
  registerFontInDocument,
  saveFont,
} from '../services/storage/asset-db'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import type { StoredFontRecord } from '../types/studio'
import { TrashIcon, UploadIcon } from './Icons'
import { Dialog } from './ui/Dialog'

function deriveFontFamily(fileName: string): string {
  const withoutExt = fileName.replace(/\.(ttf|otf|woff2?)$/i, '').trim()
  const cleaned = withoutExt.replace(/['",;]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || 'CustomFont'
}

export function FontManagerModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)
  const customFonts = useStudioStore((s) => s.customFonts)

  const [familyInput, setFamilyInput] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || busy) {
      return
    }

    setBusy(true)
    try {
      const buffer = await file.arrayBuffer()
      const explicitFamily = familyInput.replace(/['",;]+/g, ' ').trim()
      const family = explicitFamily || deriveFontFamily(file.name)
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `font-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

      const record: StoredFontRecord = {
        id,
        family,
        fileName: file.name,
        buffer,
        createdAt: Date.now(),
      }

      const registered = await registerFontInDocument(record)
      if (!registered) {
        throw new Error('Browser could not parse font file')
      }

      await saveFont(record)
      const nextFonts = await listFonts()
      studioStore.setCustomFonts(nextFonts)
      setFamilyInput('')
      studioStore.pushToast('success', t(locale, 'fonts.uploaded', { family }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'fonts.failed', { error: msg }))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (font: StoredFontRecord) => {
    try {
      await deleteFont(font.id)
      const nextFonts = await listFonts()
      studioStore.setCustomFonts(nextFonts)
      studioStore.pushToast('info', t(locale, 'fonts.deleted', { family: font.family }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'fonts.failed', { error: msg }))
    }
  }

  return (
    <Dialog
      open={activeModal === 'fonts'}
      title={t(locale, 'fonts.title')}
      maxWidth={520}
      onClose={() => studioStore.setActiveModal('none')}
    >
      <div className="sf-manager-stack">
        <div className="sf-notice-banner">{t(locale, 'fonts.uploadHint')}</div>

        <div className="sf-manager-section">
          <label htmlFor="sf-font-family-input" className="sf-label">
            {t(locale, 'fonts.familyLabel')}
          </label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              id="sf-font-family-input"
              type="text"
              className="sf-input"
              style={{ flex: '1 1 180px' }}
              value={familyInput}
              placeholder={t(locale, 'fonts.familyPlaceholder')}
              onChange={(e) => setFamilyInput(e.target.value)}
            />
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              style={{ height: '28px' }}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-font-btn"
            >
              <UploadIcon size={12} />
              <span>{t(locale, 'fonts.selectFile')}</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
            className="sf-sr-only"
            onChange={(e) => void handleFileChange(e)}
          />
        </div>

        <div className="sf-manager-section">
          {customFonts.length === 0 ? (
            <div className="sf-notice-banner">{t(locale, 'fonts.empty')}</div>
          ) : (
            <div className="sf-manager-list" data-testid="custom-fonts-list">
              {customFonts.map((font) => (
                <div key={font.id} className="sf-manager-item">
                  <div className="sf-manager-item-top">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{font.family}</div>
                      <div className="sf-override-key">{font.fileName}</div>
                    </div>
                    <button
                      type="button"
                      className="sf-icon-btn"
                      title={t(locale, 'fonts.delete')}
                      aria-label={t(locale, 'fonts.delete')}
                      onClick={() => void handleDelete(font)}
                    >
                      <TrashIcon size={12} />
                    </button>
                  </div>

                  <div
                    className="sf-font-specimen"
                    style={{ fontFamily: `"${font.family}", var(--sf-font-sans)` }}
                  >
                    {t(locale, 'fonts.specimen')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}

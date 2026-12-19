import { useRef, useState, type ChangeEvent } from 'react'
import {
  BUILTIN_PRESETS,
  serializePreset,
  validatePresetJson,
  type PresetCategory,
  type WatermarkPreset,
} from '@silverfix/core'
import { t } from '../i18n'
import { triggerBlobDownload } from '../services/export/single-export'
import { deletePreset, listPresets, savePreset } from '../services/storage/asset-db'
import {
  selectActiveConfig,
  selectActivePresetId,
  studioStore,
  useStudioStore,
} from '../store/useStudioStore'
import { DownloadIcon, EditIcon, SaveIcon, ShareIcon, TrashIcon, UploadIcon } from './Icons'
import { Dialog } from './ui/Dialog'

function clonePresetConfig(config: WatermarkPreset['config']): WatermarkPreset['config'] {
  if (typeof structuredClone === 'function') {
    return structuredClone(config)
  }
  return JSON.parse(JSON.stringify(config)) as WatermarkPreset['config']
}

function inferPresetCategory(config: WatermarkPreset['config']): PresetCategory {
  if (config.layoutMode === 'palette-bar' || config.layoutMode === 'color-walk') {
    return 'palette'
  }
  if (
    config.layoutMode === 'film-frame' ||
    config.layoutMode === 'freeform' ||
    config.backgroundMode === 'palette-gradient'
  ) {
    return 'editorial'
  }
  if (config.layoutMode === 'liquid-glass') {
    return 'glass'
  }
  if (config.layoutMode === 'corner-minimal') {
    return 'minimal'
  }
  return 'classic'
}

function downloadPresetJson(preset: WatermarkPreset): void {
  const json = serializePreset(preset)
  const blob = new Blob([json], { type: 'application/json' })
  const slug =
    preset.id
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'preset'
  triggerBlobDownload(blob, `${slug}.silverfix.json`)
}

export function PresetManagerModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)
  const config = useStudioStore(selectActiveConfig)
  const userPresets = useStudioStore((s) => s.userPresets)
  const activePresetId = useStudioStore(selectActivePresetId)

  const [nameInput, setNameInput] = useState('')
  const [nameEnInput, setNameEnInput] = useState('')
  const [descInput, setDescInput] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const handleSaveCurrent = async () => {
    const trimmedName = nameInput.trim()
    if (!trimmedName) {
      studioStore.pushToast('error', t(locale, 'presetModal.nameRequired'))
      return
    }
    setBusy(true)
    try {
      const id = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const isV3 =
        config.layoutMode === 'freeform' ||
        Boolean(config.lut?.enabled) ||
        Boolean(config.seal?.enabled)
      const isV2 =
        !isV3 &&
        (config.layoutMode !== 'centered' && config.layoutMode !== 'split-bar' ||
          config.backgroundMode === 'palette-gradient' ||
          Boolean(config.defaultCjkFont) ||
          config.grainAmount !== undefined ||
          config.highQualityResize !== undefined)
      const preset: WatermarkPreset = {
        id,
        schemaVersion: isV3 ? 3 : isV2 ? 2 : 1,
        name: trimmedName,
        nameEn: nameEnInput.trim() || trimmedName,
        description: descInput.trim(),
        descriptionEn: descInput.trim(),
        isBuiltin: false,
        category: inferPresetCategory(config),
        config: clonePresetConfig(config),
      }
      await savePreset(preset)
      const nextList = await listPresets()
      studioStore.setUserPresets(nextList)
      studioStore.applyPreset(preset)
      setNameInput('')
      setNameEnInput('')
      setDescInput('')
      studioStore.pushToast('success', t(locale, 'presetModal.savedToast', { name: trimmedName }))
    } finally {
      setBusy(false)
    }
  }

  const handleConfirmRename = async (preset: WatermarkPreset) => {
    const nextName = renameDraft.trim()
    if (!nextName) {
      studioStore.pushToast('error', t(locale, 'presetModal.nameRequired'))
      return
    }
    const updated: WatermarkPreset = {
      ...preset,
      name: nextName,
      nameEn: locale === 'en-US' ? nextName : preset.nameEn || nextName,
      isBuiltin: false,
    }
    await savePreset(updated)
    const nextList = await listPresets()
    studioStore.setUserPresets(nextList)
    setEditingId(null)
    studioStore.pushToast('info', t(locale, 'presetModal.renamedToast', { name: nextName }))
  }

  const handleDeleteUserPreset = async (preset: WatermarkPreset) => {
    await deletePreset(preset.id)
    const nextList = await listPresets()
    studioStore.setUserPresets(nextList)
    if (activePresetId === preset.id) {
      studioStore.setActivePresetId(null)
    }
    const displayName = locale === 'zh-CN' ? preset.name : preset.nameEn || preset.name
    studioStore.pushToast('info', t(locale, 'presetModal.deletedToast', { name: displayName }))
  }

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }

    try {
      const raw = await file.text()
      const validation = validatePresetJson(raw)
      if (!validation.ok) {
        studioStore.pushToast('error', t(locale, 'presetModal.importError', { error: validation.error }))
        return
      }

      const parsed = validation.preset
      const collidesWithBuiltin = BUILTIN_PRESETS.some((b) => b.id === parsed.id)
      const collidesWithUser = userPresets.some((u) => u.id === parsed.id)
      const safeId =
        collidesWithBuiltin || collidesWithUser
          ? `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : parsed.id

      const imported: WatermarkPreset = {
        ...parsed,
        id: safeId,
        schemaVersion:
          parsed.schemaVersion === 3 ? 3 : parsed.schemaVersion === 2 ? 2 : 1,
        category: parsed.category ?? inferPresetCategory(parsed.config),
        isBuiltin: false,
      }

      await savePreset(imported)
      const nextList = await listPresets()
      studioStore.setUserPresets(nextList)
      studioStore.applyPreset(imported)
      const displayName = locale === 'zh-CN' ? imported.name : imported.nameEn || imported.name
      studioStore.pushToast(
        'success',
        t(locale, 'presetModal.importedToast', { name: displayName }),
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      studioStore.pushToast('error', t(locale, 'presetModal.importError', { error: msg }))
    }
  }

  return (
    <Dialog
      open={activeModal === 'presets'}
      title={t(locale, 'presetModal.title')}
      maxWidth={560}
      onClose={() => studioStore.setActiveModal('none')}
    >
      <div className="sf-manager-stack">
        {/* Save Current Configuration */}
        <div className="sf-manager-section">
          <span className="sf-eyebrow">{t(locale, 'presetModal.saveSection')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
            <input
              type="text"
              className="sf-input"
              placeholder={t(locale, 'presetModal.namePlaceholder')}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              data-testid="preset-name-input"
            />
            <input
              type="text"
              className="sf-input"
              placeholder={t(locale, 'presetModal.nameEnPlaceholder')}
              value={nameEnInput}
              onChange={(e) => setNameEnInput(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              className="sf-input"
              style={{ flex: 1 }}
              placeholder={t(locale, 'presetModal.descPlaceholder')}
              value={descInput}
              onChange={(e) => setDescInput(e.target.value)}
            />
            <button
              type="button"
              className="sf-btn-primary"
              style={{ height: '28px', padding: '0 12px', flexShrink: 0 }}
              disabled={busy}
              onClick={() => void handleSaveCurrent()}
              data-testid="preset-save-btn"
            >
              <SaveIcon size={12} />
              <span>{t(locale, 'presetModal.saveBtn')}</span>
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              style={{ height: '28px', padding: '0 10px', flexShrink: 0 }}
              onClick={() => studioStore.setActiveModal('share')}
              title={t(locale, 'share.openBtn')}
              data-testid="preset-modal-share-btn"
            >
              <ShareIcon size={12} />
              <span>{t(locale, 'share.openBtn')}</span>
            </button>
          </div>
        </div>

        {/* Saved User Presets */}
        <div className="sf-manager-section">
          <span className="sf-eyebrow">{t(locale, 'presetModal.savedList')}</span>
          {userPresets.length === 0 ? (
            <div className="sf-notice-banner">{t(locale, 'presetModal.emptyUser')}</div>
          ) : (
            <div className="sf-manager-list" data-testid="user-presets-list">
              {userPresets.map((preset) => {
                const isEditing = editingId === preset.id
                const displayName = locale === 'zh-CN' ? preset.name : preset.nameEn || preset.name
                const active = activePresetId === preset.id
                return (
                  <div
                    key={preset.id}
                    className="sf-manager-item"
                    style={active ? { borderColor: 'var(--sf-accent-bg)' } : undefined}
                  >
                    <div className="sf-manager-item-top">
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                          <input
                            type="text"
                            className="sf-input"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                          />
                          <button
                            type="button"
                            className="sf-btn sf-btn-outline"
                            onClick={() => void handleConfirmRename(preset)}
                          >
                            {t(locale, 'presetModal.saveRename')}
                          </button>
                        </div>
                      ) : (
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '12.5px' }}>{displayName}</div>
                          {(preset.description || preset.descriptionEn) && (
                            <div className="sf-label-muted">
                              {locale === 'zh-CN'
                                ? preset.description
                                : preset.descriptionEn || preset.description}
                            </div>
                          )}
                        </div>
                      )}

                      {!isEditing && (
                        <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                          <button
                            type="button"
                            className="sf-btn sf-btn-outline"
                            onClick={() => {
                              studioStore.applyPreset(preset)
                              studioStore.pushToast(
                                'info',
                                t(locale, 'toast.presetApplied', { name: displayName }),
                              )
                            }}
                          >
                            {t(locale, 'presetModal.apply')}
                          </button>
                          <button
                            type="button"
                            className="sf-icon-btn"
                            title={t(locale, 'presetModal.rename')}
                            aria-label={t(locale, 'presetModal.rename')}
                            onClick={() => {
                              setEditingId(preset.id)
                              setRenameDraft(displayName)
                            }}
                          >
                            <EditIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="sf-icon-btn"
                            title={t(locale, 'presetModal.exportJson')}
                            aria-label={t(locale, 'presetModal.exportJson')}
                            onClick={() => downloadPresetJson(preset)}
                          >
                            <DownloadIcon size={12} />
                          </button>
                          <button
                            type="button"
                            className="sf-icon-btn"
                            title={t(locale, 'presetModal.delete')}
                            aria-label={t(locale, 'presetModal.delete')}
                            onClick={() => void handleDeleteUserPreset(preset)}
                          >
                            <TrashIcon size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Built-in Export & JSON Import */}
        <div className="sf-manager-section">
          <div className="sf-row">
            <span className="sf-eyebrow">{t(locale, 'presetModal.builtinExport')}</span>
            <button
              type="button"
              className="sf-btn sf-btn-outline"
              onClick={() => importInputRef.current?.click()}
              data-testid="import-preset-json-btn"
            >
              <UploadIcon size={12} />
              <span>{t(locale, 'presetModal.importBtn')}</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.silverfix.json,application/json"
              className="sf-sr-only"
              onChange={(e) => void handleImportFile(e)}
            />
          </div>

          <div className="sf-token-bar">
            {BUILTIN_PRESETS.map((preset) => {
              const name = locale === 'zh-CN' ? preset.name : preset.nameEn
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="sf-token-chip"
                  title={`${t(locale, 'presetModal.exportJson')}: ${name}`}
                  onClick={() => downloadPresetJson(preset)}
                >
                  ↓ {name}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

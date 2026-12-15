import { useCallback, useRef, useSyncExternalStore } from 'react'
import { createDefaultFrameConfig, type WatermarkPreset } from '@silverfix/core'
import type {
  BatchProgress,
  ExifData,
  ExportFormat,
  FrameConfig,
  InspectorTab,
  Locale,
  MobileSheetTab,
  PhotoItem,
  StoredFontRecord,
  StoredLogoRecord,
  ThemeMode,
  ToastMessage,
} from '../types/studio'

const STORAGE_CONFIG_KEY = 'silverfix.config.v1'
const STORAGE_PRESET_KEY = 'silverfix.activePresetId.v1'
const STORAGE_THEME_KEY = 'silverfix.theme.v1'
const STORAGE_LOCALE_KEY = 'silverfix.locale.v1'
const MAX_HISTORY_STEPS = 30

export type StudioModal = 'none' | 'fonts' | 'presets'

export interface StudioState {
  config: FrameConfig
  theme: ThemeMode
  locale: Locale
  exportFormat: ExportFormat
  exportQuality: number
  zoom: 'fit' | number
  compareMode: boolean
  compareSplit: number
  inspectorTab: InspectorTab
  mobileSheet: MobileSheetTab
  activeModal: StudioModal
  photos: PhotoItem[]
  selectedPhotoId: string | null
  activePresetId: string | null
  userPresets: WatermarkPreset[]
  customFonts: StoredFontRecord[]
  customLogos: StoredLogoRecord[]
  batchProgress: BatchProgress | null
  toasts: ToastMessage[]
  past: FrameConfig[]
  future: FrameConfig[]
}

function cloneConfig(config: FrameConfig): FrameConfig {
  if (typeof structuredClone === 'function') {
    return structuredClone(config)
  }
  return JSON.parse(JSON.stringify(config)) as FrameConfig
}

function mergeWithDefaultConfig(raw: unknown): FrameConfig {
  const base = createDefaultFrameConfig()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base
  }
  const obj = raw as Partial<FrameConfig>
  return {
    ...base,
    ...obj,
    aspectRatio: {
      ...base.aspectRatio,
      ...(obj.aspectRatio && typeof obj.aspectRatio === 'object' ? obj.aspectRatio : {}),
    },
    templates: Array.isArray(obj.templates) && obj.templates.length > 0 ? obj.templates : base.templates,
    fieldOverrides: {
      ...base.fieldOverrides,
      ...(obj.fieldOverrides && typeof obj.fieldOverrides === 'object' ? obj.fieldOverrides : {}),
    },
    customFields: Array.isArray(obj.customFields) ? obj.customFields : base.customFields,
    splitBar: {
      ...base.splitBar,
      ...(obj.splitBar && typeof obj.splitBar === 'object' ? obj.splitBar : {}),
    },
  }
}

function loadStoredConfig(): { config: FrameConfig; hasSaved: boolean } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { config: createDefaultFrameConfig(), hasSaved: false }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_CONFIG_KEY)
    if (!raw) {
      return { config: createDefaultFrameConfig(), hasSaved: false }
    }
    const parsed = JSON.parse(raw) as unknown
    return { config: mergeWithDefaultConfig(parsed), hasSaved: true }
  } catch {
    return { config: createDefaultFrameConfig(), hasSaved: false }
  }
}

function loadStoredTheme(): ThemeMode {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'dark'
  }
  try {
    const val = window.localStorage.getItem(STORAGE_THEME_KEY)
    return val === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function loadStoredLocale(): Locale {
  if (typeof window === 'undefined' || !window.localStorage) {
    return 'zh-CN'
  }
  try {
    const val = window.localStorage.getItem(STORAGE_LOCALE_KEY)
    return val === 'en-US' ? 'en-US' : 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

function persistConfig(config: FrameConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  try {
    window.localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config))
  } catch {
    // Ignore quota / private browsing storage failures
  }
}

function loadStoredPresetId(hasSavedConfig: boolean): string | null {
  if (!hasSavedConfig) {
    return 'classic-blur'
  }
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }
  try {
    const val = window.localStorage.getItem(STORAGE_PRESET_KEY)
    return val && val.trim() ? val : null
  } catch {
    return null
  }
}

function persistActivePresetId(presetId: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  try {
    if (presetId) {
      window.localStorage.setItem(STORAGE_PRESET_KEY, presetId)
    } else {
      window.localStorage.removeItem(STORAGE_PRESET_KEY)
    }
  } catch {
    // Ignore storage error
  }
}

function syncDomThemeAndLocale(theme: ThemeMode, locale: Locale): void {
  if (typeof document === 'undefined') {
    return
  }
  document.documentElement.dataset.theme = theme
  document.documentElement.lang = locale
}

function revokePhotoUrls(photo: PhotoItem): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return
  }
  if (photo.objectUrl && photo.objectUrl.startsWith('blob:')) {
    URL.revokeObjectURL(photo.objectUrl)
  }
  if (
    photo.thumbnailUrl &&
    photo.thumbnailUrl !== photo.objectUrl &&
    photo.thumbnailUrl.startsWith('blob:')
  ) {
    URL.revokeObjectURL(photo.thumbnailUrl)
  }
}

const initialConfigResult = loadStoredConfig()
const initialTheme = loadStoredTheme()
const initialLocale = loadStoredLocale()
const initialPresetId = loadStoredPresetId(initialConfigResult.hasSaved)
syncDomThemeAndLocale(initialTheme, initialLocale)

let state: StudioState = {
  config: initialConfigResult.config,
  theme: initialTheme,
  locale: initialLocale,
  exportFormat: 'image/jpeg',
  exportQuality: 92,
  zoom: 'fit',
  compareMode: false,
  compareSplit: 50,
  inspectorTab: 'frame',
  mobileSheet: 'none',
  activeModal: 'none',
  photos: [],
  selectedPhotoId: null,
  activePresetId: initialPresetId,
  userPresets: [],
  customFonts: [],
  customLogos: [],
  batchProgress: null,
  toasts: [],
  past: [],
  future: [],
}

const listeners = new Set<() => void>()
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>()
let toastSeq = 0

function emitChange(): void {
  for (const listener of listeners) {
    listener()
  }
}

function setState(updater: (prev: StudioState) => StudioState): void {
  const next = updater(state)
  if (Object.is(next, state)) {
    return
  }
  state = next
  emitChange()
}

export const studioStore = {
  getState(): StudioState {
    return state
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  pushHistorySnapshot(): void {
    setState((prev) => ({
      ...prev,
      past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneConfig(prev.config)],
      future: [],
    }))
  },

  setConfig(
    updater: FrameConfig | ((prev: FrameConfig) => FrameConfig),
    recordHistory = true,
  ): void {
    setState((prev) => {
      const nextRaw = typeof updater === 'function' ? updater(prev.config) : updater
      const nextConfig = cloneConfig(nextRaw)
      persistConfig(nextConfig)
      persistActivePresetId(null)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: null,
        past: recordHistory
          ? [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneConfig(prev.config)]
          : prev.past,
        future: recordHistory ? [] : prev.future,
      }
    })
  },

  applyPreset(preset: WatermarkPreset): void {
    setState((prev) => {
      const nextConfig = cloneConfig(preset.config)
      persistConfig(nextConfig)
      persistActivePresetId(preset.id)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: preset.id,
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneConfig(prev.config)],
        future: [],
      }
    })
  },

  undo(): boolean {
    let didUndo = false
    setState((prev) => {
      if (prev.past.length === 0) {
        return prev
      }
      didUndo = true
      const previousConfig = prev.past[prev.past.length - 1]
      const nextPast = prev.past.slice(0, -1)
      const nextConfig = cloneConfig(previousConfig)
      persistConfig(nextConfig)
      persistActivePresetId(null)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: null,
        past: nextPast,
        future: [cloneConfig(prev.config), ...prev.future.slice(0, MAX_HISTORY_STEPS - 1)],
      }
    })
    return didUndo
  },

  redo(): boolean {
    let didRedo = false
    setState((prev) => {
      if (prev.future.length === 0) {
        return prev
      }
      didRedo = true
      const nextTarget = prev.future[0]
      const nextFuture = prev.future.slice(1)
      const nextConfig = cloneConfig(nextTarget)
      persistConfig(nextConfig)
      persistActivePresetId(null)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: null,
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneConfig(prev.config)],
        future: nextFuture,
      }
    })
    return didRedo
  },

  resetConfig(): void {
    setState((prev) => {
      const nextConfig = createDefaultFrameConfig()
      persistConfig(nextConfig)
      persistActivePresetId('classic-blur')
      return {
        ...prev,
        config: nextConfig,
        activePresetId: 'classic-blur',
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), cloneConfig(prev.config)],
        future: [],
      }
    })
  },

  addPhotos(items: PhotoItem[], selectFirstAdded = true): void {
    if (!items || items.length === 0) {
      return
    }
    setState((prev) => {
      const existingIds = new Set(prev.photos.map((p) => p.id))
      const fresh = items.filter((item) => !existingIds.has(item.id))
      if (fresh.length === 0) {
        return prev
      }
      const nextPhotos = [...prev.photos, ...fresh]
      const nextSelected =
        selectFirstAdded || !prev.selectedPhotoId ? fresh[0].id : prev.selectedPhotoId
      return {
        ...prev,
        photos: nextPhotos,
        selectedPhotoId: nextSelected,
      }
    })
  },

  removePhoto(id: string): void {
    setState((prev) => {
      const idx = prev.photos.findIndex((p) => p.id === id)
      if (idx === -1) {
        return prev
      }
      const removed = prev.photos[idx]
      revokePhotoUrls(removed)
      const nextPhotos = prev.photos.filter((p) => p.id !== id)

      let nextSelected = prev.selectedPhotoId
      if (prev.selectedPhotoId === id) {
        if (nextPhotos.length === 0) {
          nextSelected = null
        } else {
          const fallbackIdx = Math.min(idx, nextPhotos.length - 1)
          nextSelected = nextPhotos[fallbackIdx].id
        }
      }

      return {
        ...prev,
        photos: nextPhotos,
        selectedPhotoId: nextSelected,
      }
    })
  },

  clearPhotos(): void {
    setState((prev) => {
      for (const photo of prev.photos) {
        revokePhotoUrls(photo)
      }
      return {
        ...prev,
        photos: [],
        selectedPhotoId: null,
      }
    })
  },

  selectPhoto(id: string | null): void {
    setState((prev) => {
      if (prev.selectedPhotoId === id) {
        return prev
      }
      return {
        ...prev,
        selectedPhotoId: id,
      }
    })
  },

  updatePhotoExif(id: string, patch: Partial<ExifData>): void {
    setState((prev) => ({
      ...prev,
      photos: prev.photos.map((photo) => {
        if (photo.id !== id) {
          return photo
        }
        const nextOverrides: Partial<ExifData> = { ...photo.exifOverrides }
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined) {
            delete nextOverrides[k]
          } else {
            nextOverrides[k] = v
          }
        }
        return {
          ...photo,
          exifOverrides: nextOverrides,
        }
      }),
    }))
  },

  resetPhotoExif(id: string): void {
    setState((prev) => ({
      ...prev,
      photos: prev.photos.map((photo) =>
        photo.id === id
          ? {
              ...photo,
              exifOverrides: {},
              customBrandKey: undefined,
              customLogoUrl: undefined,
            }
          : photo,
      ),
    }))
  },

  setPhotoBrandOverride(
    id: string,
    brandKey: string | null | undefined,
    customLogoUrl?: string | null,
  ): void {
    setState((prev) => ({
      ...prev,
      photos: prev.photos.map((photo) =>
        photo.id === id
          ? {
              ...photo,
              customBrandKey: brandKey,
              customLogoUrl: customLogoUrl !== undefined ? customLogoUrl : undefined,
            }
          : photo,
      ),
    }))
  },

  setTheme(theme: ThemeMode): void {
    syncDomThemeAndLocale(theme, state.locale)
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_THEME_KEY, theme)
      } catch {
        // Ignore storage error
      }
    }
    setState((prev) => (prev.theme === theme ? prev : { ...prev, theme }))
  },

  setLocale(locale: Locale): void {
    syncDomThemeAndLocale(state.theme, locale)
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_LOCALE_KEY, locale)
      } catch {
        // Ignore storage error
      }
    }
    setState((prev) => (prev.locale === locale ? prev : { ...prev, locale }))
  },

  setExportFormat(exportFormat: ExportFormat): void {
    setState((prev) => (prev.exportFormat === exportFormat ? prev : { ...prev, exportFormat }))
  },

  setExportQuality(quality: number): void {
    const clamped = Math.max(10, Math.min(100, Math.round(quality)))
    setState((prev) => (prev.exportQuality === clamped ? prev : { ...prev, exportQuality: clamped }))
  },

  setZoom(zoom: 'fit' | number): void {
    const normalized = zoom === 'fit' ? 'fit' : Math.max(0.1, Math.min(4, Number(zoom.toFixed(2))))
    setState((prev) => (prev.zoom === normalized ? prev : { ...prev, zoom: normalized }))
  },

  toggleCompareMode(force?: boolean): void {
    setState((prev) => ({
      ...prev,
      compareMode: force !== undefined ? force : !prev.compareMode,
    }))
  },

  setCompareSplit(split: number): void {
    const clamped = Math.max(0, Math.min(100, split))
    setState((prev) => (prev.compareSplit === clamped ? prev : { ...prev, compareSplit: clamped }))
  },

  setInspectorTab(inspectorTab: InspectorTab): void {
    setState((prev) => (prev.inspectorTab === inspectorTab ? prev : { ...prev, inspectorTab }))
  },

  setMobileSheet(mobileSheet: MobileSheetTab): void {
    setState((prev) => (prev.mobileSheet === mobileSheet ? prev : { ...prev, mobileSheet }))
  },

  setActiveModal(activeModal: StudioModal): void {
    setState((prev) => (prev.activeModal === activeModal ? prev : { ...prev, activeModal }))
  },

  setActivePresetId(activePresetId: string | null): void {
    persistActivePresetId(activePresetId)
    setState((prev) => (prev.activePresetId === activePresetId ? prev : { ...prev, activePresetId }))
  },

  pushToast(type: ToastMessage['type'], text: string): string {
    const id = `toast-${++toastSeq}`
    const duration = type === 'error' ? 5500 : 3500
    setState((prev) => ({
      ...prev,
      toasts: [...prev.toasts.slice(-3), { id, type, text }],
    }))
    if (typeof setTimeout === 'function') {
      const timer = setTimeout(() => {
        studioStore.dismissToast(id)
      }, duration)
      toastTimers.set(id, timer)
    }
    return id
  },

  dismissToast(id: string): void {
    const timer = toastTimers.get(id)
    if (timer) {
      clearTimeout(timer)
      toastTimers.delete(id)
    }
    setState((prev) => {
      if (!prev.toasts.some((t) => t.id === id)) {
        return prev
      }
      return {
        ...prev,
        toasts: prev.toasts.filter((t) => t.id !== id),
      }
    })
  },

  setUserPresets(userPresets: WatermarkPreset[]): void {
    setState((prev) => ({ ...prev, userPresets }))
  },

  setCustomFonts(customFonts: StoredFontRecord[]): void {
    setState((prev) => ({ ...prev, customFonts }))
  },

  setCustomLogos(customLogos: StoredLogoRecord[]): void {
    setState((prev) => ({ ...prev, customLogos }))
  },

  setBatchProgress(batchProgress: BatchProgress | null): void {
    setState((prev) => ({ ...prev, batchProgress }))
  },
}

export function useStudioStore<T>(selector: (state: StudioState) => T): T {
  const selectorRef = useRef(selector)
  selectorRef.current = selector

  const cacheRef = useRef<{ state: StudioState; value: T } | null>(null)

  const getSnapshot = useCallback((): T => {
    const current = studioStore.getState()
    if (cacheRef.current && cacheRef.current.state === current) {
      return cacheRef.current.value
    }
    const nextValue = selectorRef.current(current)
    cacheRef.current = { state: current, value: nextValue }
    return nextValue
  }, [])

  return useSyncExternalStore(studioStore.subscribe, getSnapshot, getSnapshot)
}

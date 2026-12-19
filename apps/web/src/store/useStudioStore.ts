import { useCallback, useRef, useSyncExternalStore } from 'react'
import {
  DEFAULT_COLOR_WALK_OPTIONS,
  DEFAULT_CORNER_MINIMAL_OPTIONS,
  DEFAULT_FILM_FRAME_OPTIONS,
  DEFAULT_FREEFORM_OPTIONS,
  DEFAULT_LIQUID_GLASS_OPTIONS,
  DEFAULT_PALETTE_BAR_OPTIONS,
  createDefaultFrameConfig,
  type FreeformLayer,
  type FreeformLayerKind,
  type LutConfig,
  type PresetCategory,
  type SealStampOptions,
  type WatermarkPreset,
} from '@silverfix/core'
import type {
  BatchProgress,
  ColorSpaceMode,
  ExifData,
  ExportFormat,
  ExportPipelineOptions,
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
const STORAGE_EXPORT_OPTIONS_KEY = 'silverfix.exportOptions.v2'
const MAX_HISTORY_STEPS = 40

const DEFAULT_EXPORT_OPTIONS: ExportPipelineOptions = {
  preserveExif: true,
  stripGps: true,
  preserveIccProfile: true,
  preserveGainMap: true,
  colorSpace: 'auto',
}

export type StudioModal = 'none' | 'fonts' | 'presets' | 'grid-slicer' | 'share' | 'shortcuts'

export interface ToastActionMeta {
  label: string
  onAction: () => void
}

export interface PhotoStyleOverrideSnapshot {
  photoId: string
  configOverride: FrameConfig | null
  overridePresetId: string | null
}

export interface StyleHistoryEntry {
  config: FrameConfig
  activePresetId: string | null
  photoOverrides: PhotoStyleOverrideSnapshot[]
}

export interface StudioState {
  config: FrameConfig
  theme: ThemeMode
  locale: Locale
  exportFormat: ExportFormat
  exportQuality: number
  exportOptions: ExportPipelineOptions
  zoom: 'fit' | number
  compareMode: boolean
  compareSplit: number
  holdCompare: boolean
  selectedFreeformLayerId: string | null
  inspectorTab: InspectorTab
  mobileSheet: MobileSheetTab
  activeModal: StudioModal
  presetCategory: 'all' | PresetCategory
  photos: PhotoItem[]
  selectedPhotoId: string | null
  activePresetId: string | null
  userPresets: WatermarkPreset[]
  customFonts: StoredFontRecord[]
  customLogos: StoredLogoRecord[]
  batchProgress: BatchProgress | null
  toasts: ToastMessage[]
  past: StyleHistoryEntry[]
  future: StyleHistoryEntry[]
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function areStringArraysEqual(a?: string[] | null, b?: string[] | null): boolean {
  if (a === b) {
    return true
  }
  if (!a || !b || a.length !== b.length) {
    return false
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false
    }
  }
  return true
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
  const defaultCjkFont =
    typeof obj.defaultCjkFont === 'string'
      ? obj.defaultCjkFont.trim()
        ? obj.defaultCjkFont
        : undefined
      : base.defaultCjkFont

  const merged: FrameConfig = {
    ...base,
    ...obj,
    defaultCjkFont,
    aspectRatio: {
      ...base.aspectRatio,
      ...(isPlainRecord(obj.aspectRatio) ? obj.aspectRatio : {}),
    },
    templates: Array.isArray(obj.templates) && obj.templates.length > 0 ? obj.templates : base.templates,
    fieldOverrides: {
      ...base.fieldOverrides,
      ...(isPlainRecord(obj.fieldOverrides) ? obj.fieldOverrides : {}),
    },
    customFields: Array.isArray(obj.customFields) ? obj.customFields : base.customFields,
    splitBar: {
      ...base.splitBar,
      ...(isPlainRecord(obj.splitBar) ? obj.splitBar : {}),
    },
  }

  if (typeof obj.grainAmount === 'number' && Number.isFinite(obj.grainAmount)) {
    merged.grainAmount = obj.grainAmount
  } else {
    delete merged.grainAmount
  }

  if (typeof obj.highQualityResize === 'boolean') {
    merged.highQualityResize = obj.highQualityResize
  } else {
    delete merged.highQualityResize
  }

  if (isPlainRecord(obj.paletteBar)) {
    merged.paletteBar = {
      ...DEFAULT_PALETTE_BAR_OPTIONS,
      ...obj.paletteBar,
    }
  } else {
    delete merged.paletteBar
  }

  if (isPlainRecord(obj.colorWalk)) {
    merged.colorWalk = {
      ...DEFAULT_COLOR_WALK_OPTIONS,
      ...obj.colorWalk,
    }
  } else {
    delete merged.colorWalk
  }

  if (isPlainRecord(obj.filmFrame)) {
    merged.filmFrame = {
      ...DEFAULT_FILM_FRAME_OPTIONS,
      ...obj.filmFrame,
    }
  } else {
    delete merged.filmFrame
  }

  if (isPlainRecord(obj.liquidGlass)) {
    merged.liquidGlass = {
      ...DEFAULT_LIQUID_GLASS_OPTIONS,
      ...obj.liquidGlass,
    }
  } else {
    delete merged.liquidGlass
  }

  if (isPlainRecord(obj.cornerMinimal)) {
    merged.cornerMinimal = {
      ...DEFAULT_CORNER_MINIMAL_OPTIONS,
      ...obj.cornerMinimal,
    }
  } else {
    delete merged.cornerMinimal
  }

  if (isPlainRecord(obj.freeform)) {
    merged.freeform = {
      backgroundPaddingPercent:
        typeof obj.freeform.backgroundPaddingPercent === 'number' &&
        Number.isFinite(obj.freeform.backgroundPaddingPercent)
          ? obj.freeform.backgroundPaddingPercent
          : DEFAULT_FREEFORM_OPTIONS.backgroundPaddingPercent,
      layers: Array.isArray(obj.freeform.layers)
        ? obj.freeform.layers.map((layer) => ({
            ...layer,
            ...(layer.font ? { font: { ...layer.font } } : {}),
          }))
        : [],
    }
  } else {
    delete merged.freeform
  }

  if (isPlainRecord(obj.lut)) {
    merged.lut = {
      enabled: Boolean(obj.lut.enabled),
      presetId: typeof obj.lut.presetId === 'string' ? obj.lut.presetId : null,
      ...(typeof obj.lut.customName === 'string' ? { customName: obj.lut.customName } : {}),
      ...(typeof obj.lut.customCubeText === 'string'
        ? { customCubeText: obj.lut.customCubeText }
        : {}),
      intensity:
        typeof obj.lut.intensity === 'number' && Number.isFinite(obj.lut.intensity)
          ? Math.max(0, Math.min(100, obj.lut.intensity))
          : 100,
    }
  } else {
    delete merged.lut
  }

  if (isPlainRecord(obj.seal)) {
    merged.seal = {
      enabled: Boolean(obj.seal.enabled),
      text: typeof obj.seal.text === 'string' ? obj.seal.text : '银盐',
      style: obj.seal.style === 'baiwen' ? 'baiwen' : 'zhuwen',
      position:
        obj.seal.position === 'bottom-left' ||
        obj.seal.position === 'top-right' ||
        obj.seal.position === 'top-left'
          ? obj.seal.position
          : 'bottom-right',
      sizePercent:
        typeof obj.seal.sizePercent === 'number' && Number.isFinite(obj.seal.sizePercent)
          ? Math.max(3, Math.min(18, obj.seal.sizePercent))
          : 7,
      opacity:
        typeof obj.seal.opacity === 'number' && Number.isFinite(obj.seal.opacity)
          ? Math.max(0.05, Math.min(1, obj.seal.opacity))
          : 0.88,
      ...(typeof obj.seal.imageUrl === 'string' ? { imageUrl: obj.seal.imageUrl } : {}),
    }
  } else {
    delete merged.seal
  }

  return merged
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

function isValidColorSpace(val: unknown): val is ColorSpaceMode {
  return val === 'auto' || val === 'srgb' || val === 'display-p3'
}

function loadStoredExportOptions(): ExportPipelineOptions {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_EXPORT_OPTIONS }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_EXPORT_OPTIONS_KEY)
    if (!raw) {
      return { ...DEFAULT_EXPORT_OPTIONS }
    }
    const parsed = JSON.parse(raw) as Partial<ExportPipelineOptions> | null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_EXPORT_OPTIONS }
    }
    return {
      preserveExif:
        typeof parsed.preserveExif === 'boolean'
          ? parsed.preserveExif
          : DEFAULT_EXPORT_OPTIONS.preserveExif,
      stripGps:
        typeof parsed.stripGps === 'boolean'
          ? parsed.stripGps
          : DEFAULT_EXPORT_OPTIONS.stripGps,
      preserveIccProfile:
        typeof parsed.preserveIccProfile === 'boolean'
          ? parsed.preserveIccProfile
          : DEFAULT_EXPORT_OPTIONS.preserveIccProfile,
      preserveGainMap:
        typeof parsed.preserveGainMap === 'boolean'
          ? parsed.preserveGainMap
          : DEFAULT_EXPORT_OPTIONS.preserveGainMap,
      colorSpace: isValidColorSpace(parsed.colorSpace)
        ? parsed.colorSpace
        : DEFAULT_EXPORT_OPTIONS.colorSpace,
    }
  } catch {
    return { ...DEFAULT_EXPORT_OPTIONS }
  }
}

function persistExportOptions(options: ExportPipelineOptions): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }
  try {
    window.localStorage.setItem(STORAGE_EXPORT_OPTIONS_KEY, JSON.stringify(options))
  } catch {
    // Ignore storage error
  }
}

function captureHistoryEntry(s: StudioState): StyleHistoryEntry {
  return {
    config: cloneConfig(s.config),
    activePresetId: s.activePresetId,
    photoOverrides: s.photos.map((photo) => ({
      photoId: photo.id,
      configOverride: photo.configOverride ? cloneConfig(photo.configOverride) : null,
      overridePresetId: photo.overridePresetId ?? null,
    })),
  }
}

function restorePhotoOverrides(
  photos: PhotoItem[],
  snapshots: PhotoStyleOverrideSnapshot[],
): PhotoItem[] {
  const byId = new Map<string, PhotoStyleOverrideSnapshot>()
  for (const snap of snapshots) {
    byId.set(snap.photoId, snap)
  }
  return photos.map((photo) => {
    const snap = byId.get(photo.id)
    if (!snap) {
      return photo
    }
    return {
      ...photo,
      configOverride: snap.configOverride ? cloneConfig(snap.configOverride) : null,
      overridePresetId: snap.overridePresetId ?? null,
    }
  })
}

export function selectActiveConfig(s: StudioState): FrameConfig {
  if (!s.selectedPhotoId) {
    return s.config
  }
  const selected = s.photos.find((p) => p.id === s.selectedPhotoId)
  return selected?.configOverride ?? s.config
}

export function selectActivePresetId(s: StudioState): string | null {
  if (!s.selectedPhotoId) {
    return s.activePresetId
  }
  const selected = s.photos.find((p) => p.id === s.selectedPhotoId)
  return selected?.configOverride ? (selected.overridePresetId ?? null) : s.activePresetId
}

const initialConfigResult = loadStoredConfig()
const initialTheme = loadStoredTheme()
const initialLocale = loadStoredLocale()
const initialPresetId = loadStoredPresetId(initialConfigResult.hasSaved)
const initialExportOptions = loadStoredExportOptions()
syncDomThemeAndLocale(initialTheme, initialLocale)

let state: StudioState = {
  config: initialConfigResult.config,
  theme: initialTheme,
  locale: initialLocale,
  exportFormat: 'image/jpeg',
  exportQuality: 92,
  exportOptions: initialExportOptions,
  zoom: 'fit',
  compareMode: false,
  compareSplit: 50,
  holdCompare: false,
  selectedFreeformLayerId: null,
  inspectorTab: 'frame',
  mobileSheet: 'none',
  activeModal: 'none',
  presetCategory: 'all',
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
const toastActions = new Map<string, ToastActionMeta>()
let toastSeq = 0
let layerSeq = 0

export const DEFAULT_LUT_CONFIG: LutConfig = {
  enabled: false,
  presetId: 'classic-chrome',
  intensity: 100,
}

export const DEFAULT_SEAL_OPTIONS: SealStampOptions = {
  enabled: false,
  text: '银盐',
  style: 'zhuwen',
  position: 'bottom-right',
  sizePercent: 7,
  opacity: 0.88,
}

function createDefaultFreeformLayer(kind: FreeformLayerKind, indexOffset: number): FreeformLayer {
  const id = `ff-${kind}-${Date.now().toString(36)}-${++layerSeq}`
  const offset = (indexOffset % 5) * 3
  if (kind === 'text') {
    return {
      id,
      kind: 'text',
      xPercent: Math.min(85, 50 + offset),
      yPercent: Math.min(92, 86 - offset),
      scale: 1,
      opacity: 1,
      rotationDeg: 0,
      template: '{Model} · {FocalLength} · f/{FNumber} · {ExposureTime}',
      font: {
        sizePercent: 2.6,
        bold: false,
        italic: false,
        color: 'auto',
        caseTransform: 'default',
      },
    }
  }
  if (kind === 'brand-logo') {
    return {
      id,
      kind: 'brand-logo',
      xPercent: Math.min(85, 16 + offset),
      yPercent: Math.min(88, 12 + offset),
      scale: 1,
      opacity: 1,
      rotationDeg: 0,
    }
  }
  if (kind === 'palette-strip') {
    return {
      id,
      kind: 'palette-strip',
      xPercent: 50,
      yPercent: Math.min(95, 92 - offset),
      scale: 1,
      opacity: 1,
      rotationDeg: 0,
    }
  }
  return {
    id,
    kind: 'seal',
    xPercent: Math.max(12, 86 - offset),
    yPercent: Math.max(12, 86 - offset),
    scale: 1,
    opacity: 0.9,
    rotationDeg: 0,
    sealText: '银盐',
    sealStyle: 'zhuwen',
  }
}

export function getToastAction(toastId: string): ToastActionMeta | undefined {
  return toastActions.get(toastId)
}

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
      past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), captureHistoryEntry(prev)],
      future: [],
    }))
  },

  setConfig(
    updater: FrameConfig | ((prev: FrameConfig) => FrameConfig),
    recordHistory = true,
  ): void {
    setState((prev) => {
      const selectedPhoto = prev.selectedPhotoId
        ? prev.photos.find((p) => p.id === prev.selectedPhotoId) ?? null
        : null
      const snapshot = recordHistory ? captureHistoryEntry(prev) : null

      if (selectedPhoto && selectedPhoto.configOverride != null) {
        const nextRaw =
          typeof updater === 'function' ? updater(selectedPhoto.configOverride) : updater
        const nextOverride = cloneConfig(nextRaw)
        return {
          ...prev,
          photos: prev.photos.map((photo) =>
            photo.id === selectedPhoto.id
              ? { ...photo, configOverride: nextOverride, overridePresetId: null }
              : photo,
          ),
          past: snapshot
            ? [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]
            : prev.past,
          future: recordHistory ? [] : prev.future,
        }
      }

      const nextRaw = typeof updater === 'function' ? updater(prev.config) : updater
      const nextConfig = cloneConfig(nextRaw)
      persistConfig(nextConfig)
      persistActivePresetId(null)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: null,
        past: snapshot
          ? [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]
          : prev.past,
        future: recordHistory ? [] : prev.future,
      }
    })
  },

  applyPreset(preset: WatermarkPreset): void {
    setState((prev) => {
      const selectedPhoto = prev.selectedPhotoId
        ? prev.photos.find((p) => p.id === prev.selectedPhotoId) ?? null
        : null
      const nextConfig = cloneConfig(preset.config)
      const snapshot = captureHistoryEntry(prev)

      if (selectedPhoto && selectedPhoto.configOverride != null) {
        return {
          ...prev,
          photos: prev.photos.map((photo) =>
            photo.id === selectedPhoto.id
              ? { ...photo, configOverride: nextConfig, overridePresetId: preset.id }
              : photo,
          ),
          past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
          future: [],
        }
      }

      persistConfig(nextConfig)
      persistActivePresetId(preset.id)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: preset.id,
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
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
      const targetEntry = prev.past[prev.past.length - 1]
      const nextPast = prev.past.slice(0, -1)
      const redoSnapshot = captureHistoryEntry(prev)
      const nextConfig = cloneConfig(targetEntry.config)
      const nextPresetId = targetEntry.activePresetId
      persistConfig(nextConfig)
      persistActivePresetId(nextPresetId)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: nextPresetId,
        photos: restorePhotoOverrides(prev.photos, targetEntry.photoOverrides),
        past: nextPast,
        future: [redoSnapshot, ...prev.future.slice(0, MAX_HISTORY_STEPS - 1)],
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
      const targetEntry = prev.future[0]
      const nextFuture = prev.future.slice(1)
      const undoSnapshot = captureHistoryEntry(prev)
      const nextConfig = cloneConfig(targetEntry.config)
      const nextPresetId = targetEntry.activePresetId
      persistConfig(nextConfig)
      persistActivePresetId(nextPresetId)
      return {
        ...prev,
        config: nextConfig,
        activePresetId: nextPresetId,
        photos: restorePhotoOverrides(prev.photos, targetEntry.photoOverrides),
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), undoSnapshot],
        future: nextFuture,
      }
    })
    return didRedo
  },

  canUndo(): boolean {
    return state.past.length > 0
  },

  canRedo(): boolean {
    return state.future.length > 0
  },

  applySharedPresetConfig(configPatch: Partial<FrameConfig>): void {
    const merged = mergeWithDefaultConfig(configPatch)
    studioStore.setConfig(merged, true)
    if (merged.layoutMode === 'freeform' && merged.freeform?.layers?.length) {
      studioStore.setSelectedFreeformLayerId(merged.freeform.layers[0].id)
    } else {
      studioStore.setSelectedFreeformLayerId(null)
    }
  },

  resetConfig(): void {
    setState((prev) => {
      const selectedPhoto = prev.selectedPhotoId
        ? prev.photos.find((p) => p.id === prev.selectedPhotoId) ?? null
        : null
      const nextConfig = createDefaultFrameConfig()
      const snapshot = captureHistoryEntry(prev)

      if (selectedPhoto && selectedPhoto.configOverride != null) {
        return {
          ...prev,
          photos: prev.photos.map((photo) =>
            photo.id === selectedPhoto.id
              ? { ...photo, configOverride: nextConfig, overridePresetId: 'classic-blur' }
              : photo,
          ),
          past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
          future: [],
        }
      }

      persistConfig(nextConfig)
      persistActivePresetId('classic-blur')
      return {
        ...prev,
        config: nextConfig,
        activePresetId: 'classic-blur',
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
        future: [],
      }
    })
  },

  enablePhotoStyleOverride(photoId: string): void {
    setState((prev) => {
      const target = prev.photos.find((p) => p.id === photoId)
      if (!target || target.configOverride != null) {
        return prev
      }
      return {
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === photoId
            ? {
                ...photo,
                configOverride: cloneConfig(prev.config),
                overridePresetId: prev.activePresetId,
              }
            : photo,
        ),
      }
    })
  },

  clearPhotoStyleOverride(photoId: string): void {
    setState((prev) => {
      const target = prev.photos.find((p) => p.id === photoId)
      if (!target || (target.configOverride == null && target.overridePresetId == null)) {
        return prev
      }
      const snapshot = captureHistoryEntry(prev)
      return {
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === photoId
            ? {
                ...photo,
                configOverride: null,
                overridePresetId: null,
              }
            : photo,
        ),
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
        future: [],
      }
    })
  },

  syncActiveStyleToAll(): void {
    setState((prev) => {
      const promotedConfig = cloneConfig(selectActiveConfig(prev))
      const promotedPresetId = selectActivePresetId(prev)
      const snapshot = captureHistoryEntry(prev)
      persistConfig(promotedConfig)
      persistActivePresetId(promotedPresetId)
      return {
        ...prev,
        config: promotedConfig,
        activePresetId: promotedPresetId,
        photos: prev.photos.map((photo) =>
          photo.configOverride != null || photo.overridePresetId != null
            ? { ...photo, configOverride: null, overridePresetId: null }
            : photo,
        ),
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), snapshot],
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

  selectAdjacentPhoto(delta: -1 | 1): boolean {
    const { photos, selectedPhotoId } = state
    if (photos.length <= 1) {
      return false
    }
    const idx = photos.findIndex((p) => p.id === selectedPhotoId)
    if (idx === -1) {
      studioStore.selectPhoto(photos[0].id)
      return true
    }
    const nextIdx = (idx + delta + photos.length) % photos.length
    if (nextIdx === idx) {
      return false
    }
    studioStore.selectPhoto(photos[nextIdx].id)
    return true
  },

  setSelectedFreeformLayerId(selectedFreeformLayerId: string | null): void {
    setState((prev) =>
      prev.selectedFreeformLayerId === selectedFreeformLayerId
        ? prev
        : { ...prev, selectedFreeformLayerId },
    )
  },

  setHoldCompare(holdCompare: boolean): void {
    setState((prev) => (prev.holdCompare === holdCompare ? prev : { ...prev, holdCompare }))
  },

  addFreeformLayer(kind: FreeformLayerKind): string {
    let createdId = ''
    studioStore.setConfig((prev) => {
      const current = prev.freeform ?? {
        backgroundPaddingPercent: DEFAULT_FREEFORM_OPTIONS.backgroundPaddingPercent,
        layers: [],
      }
      const nextLayer = createDefaultFreeformLayer(kind, current.layers.length)
      createdId = nextLayer.id
      return {
        ...prev,
        layoutMode: 'freeform',
        freeform: {
          ...current,
          layers: [...current.layers, nextLayer],
        },
      }
    }, true)
    if (createdId) {
      studioStore.setSelectedFreeformLayerId(createdId)
    }
    return createdId
  },

  updateFreeformLayer(id: string, patch: Partial<FreeformLayer>, recordHistory = true): void {
    studioStore.setConfig((prev) => {
      const current = prev.freeform
      if (!current) {
        return prev
      }
      return {
        ...prev,
        freeform: {
          ...current,
          layers: current.layers.map((layer) => {
            if (layer.id !== id) {
              return layer
            }
            const nextFont =
              patch.font !== undefined
                ? { ...layer.font, ...patch.font }
                : layer.font
            const next: FreeformLayer = {
              ...layer,
              ...patch,
              ...(nextFont ? { font: nextFont } : {}),
            }
            if (patch.xPercent !== undefined) {
              next.xPercent = Math.max(0, Math.min(100, Number(patch.xPercent.toFixed(2))))
            }
            if (patch.yPercent !== undefined) {
              next.yPercent = Math.max(0, Math.min(100, Number(patch.yPercent.toFixed(2))))
            }
            if (patch.scale !== undefined) {
              next.scale = Math.max(0.2, Math.min(3.0, Number(patch.scale.toFixed(2))))
            }
            if (patch.opacity !== undefined) {
              next.opacity = Math.max(0, Math.min(1, Number(patch.opacity.toFixed(2))))
            }
            return next
          }),
        },
      }
    }, recordHistory)
  },

  removeFreeformLayer(id: string): void {
    studioStore.setConfig((prev) => {
      const current = prev.freeform
      if (!current) {
        return prev
      }
      return {
        ...prev,
        freeform: {
          ...current,
          layers: current.layers.filter((layer) => layer.id !== id),
        },
      }
    }, true)
    if (state.selectedFreeformLayerId === id) {
      studioStore.setSelectedFreeformLayerId(null)
    }
  },

  duplicateFreeformLayer(id: string): string | null {
    let duplicatedId: string | null = null
    studioStore.setConfig((prev) => {
      const current = prev.freeform
      if (!current) {
        return prev
      }
      const source = current.layers.find((layer) => layer.id === id)
      if (!source) {
        return prev
      }
      const newId = `ff-${source.kind}-${Date.now().toString(36)}-${++layerSeq}`
      duplicatedId = newId
      const copy: FreeformLayer = {
        ...source,
        id: newId,
        xPercent: Math.min(96, Number((source.xPercent + 3).toFixed(2))),
        yPercent: Math.min(96, Number((source.yPercent + 3).toFixed(2))),
        ...(source.font ? { font: { ...source.font } } : {}),
      }
      return {
        ...prev,
        freeform: {
          ...current,
          layers: [...current.layers, copy],
        },
      }
    }, true)
    if (duplicatedId) {
      studioStore.setSelectedFreeformLayerId(duplicatedId)
    }
    return duplicatedId
  },

  updateLut(patch: Partial<LutConfig>, recordHistory = true): void {
    studioStore.setConfig((prev) => {
      const current = prev.lut ?? { ...DEFAULT_LUT_CONFIG }
      const next: LutConfig = {
        ...current,
        ...patch,
      }
      next.intensity = Math.max(0, Math.min(100, Math.round(next.intensity)))
      if (patch.customCubeText === undefined && patch.presetId && patch.presetId !== 'custom') {
        delete next.customCubeText
        delete next.customName
      }
      return {
        ...prev,
        lut: next,
      }
    }, recordHistory)
  },

  updateSeal(patch: Partial<SealStampOptions>, recordHistory = true): void {
    studioStore.setConfig((prev) => {
      const current = prev.seal ?? { ...DEFAULT_SEAL_OPTIONS }
      const next: SealStampOptions = {
        ...current,
        ...patch,
      }
      next.sizePercent = Math.max(3, Math.min(18, Number(next.sizePercent.toFixed(1))))
      next.opacity = Math.max(0.05, Math.min(1, Number(next.opacity.toFixed(2))))
      return {
        ...prev,
        seal: next,
      }
    }, recordHistory)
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

  setPhotoExtractedPalette(photoId: string, palette: string[]): void {
    setState((prev) => {
      const target = prev.photos.find((p) => p.id === photoId)
      if (!target || areStringArraysEqual(target.extractedPalette, palette)) {
        return prev
      }
      const nextPalette = [...palette]
      return {
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === photoId ? { ...photo, extractedPalette: nextPalette } : photo,
        ),
      }
    })
  },

  setPhotoPaletteOverride(photoId: string, palette: string[] | null): void {
    setState((prev) => {
      const target = prev.photos.find((p) => p.id === photoId)
      if (!target) {
        return prev
      }
      if (palette === null) {
        if (target.paletteOverride == null) {
          return prev
        }
        return {
          ...prev,
          photos: prev.photos.map((photo) =>
            photo.id === photoId ? { ...photo, paletteOverride: null } : photo,
          ),
        }
      }
      if (areStringArraysEqual(target.paletteOverride, palette)) {
        return prev
      }
      const nextPalette = [...palette]
      return {
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === photoId ? { ...photo, paletteOverride: nextPalette } : photo,
        ),
      }
    })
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

  setExportOptions(patch: Partial<ExportPipelineOptions>): void {
    setState((prev) => {
      const next: ExportPipelineOptions = {
        ...prev.exportOptions,
        ...patch,
      }
      if (
        next.preserveExif === prev.exportOptions.preserveExif &&
        next.stripGps === prev.exportOptions.stripGps &&
        next.preserveIccProfile === prev.exportOptions.preserveIccProfile &&
        next.preserveGainMap === prev.exportOptions.preserveGainMap &&
        next.colorSpace === prev.exportOptions.colorSpace
      ) {
        return prev
      }
      persistExportOptions(next)
      return {
        ...prev,
        exportOptions: next,
      }
    })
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

  setPresetCategory(presetCategory: 'all' | PresetCategory): void {
    setState((prev) =>
      prev.presetCategory === presetCategory ? prev : { ...prev, presetCategory },
    )
  },

  setActivePresetId(activePresetId: string | null): void {
    persistActivePresetId(activePresetId)
    setState((prev) => (prev.activePresetId === activePresetId ? prev : { ...prev, activePresetId }))
  },

  pushToast(type: ToastMessage['type'], text: string, action?: ToastActionMeta): string {
    const id = `toast-${++toastSeq}`
    const duration = type === 'error' ? 5500 : action ? 6500 : 3500
    if (action) {
      toastActions.set(id, action)
    }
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
    toastActions.delete(id)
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

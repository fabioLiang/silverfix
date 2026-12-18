import type {
  ColorSpaceMode,
  ExifData,
  ExportFormat,
  FrameConfig,
  GridSliceRect,
  MainPhotoRect,
  ParsedExifResult,
  PresetCategory,
} from '@silverfix/core'

export type ThemeMode = 'dark' | 'light'
export type Locale = 'zh-CN' | 'en-US'
export type InspectorTab = 'frame' | 'templates' | 'exif'
export type MobileSheetTab = 'none' | 'presets' | 'frame' | 'templates' | 'exif' | 'export'

export interface PhotoItem {
  id: string
  fileName: string
  file: File | Blob
  objectUrl: string
  thumbnailUrl: string
  width: number
  height: number
  parsedExif: ParsedExifResult
  exifOverrides: Partial<ExifData>
  customBrandKey?: string | null
  customLogoUrl?: string | null
  configOverride?: FrameConfig | null
  overridePresetId?: string | null
  isWideGamut?: boolean
  extractedPalette?: string[]
  paletteOverride?: string[] | null
  hasHdrGainMap?: boolean
  sourceFormat?: 'standard' | 'raw' | 'heic' | 'hdr'
  status: 'idle' | 'rendering' | 'done' | 'error'
  progress: number
  errorMsg?: string
  isSample?: boolean
}

export interface PreviewRenderOutput {
  blobUrl: string
  width: number
  height: number
  originalWidth: number
  originalHeight: number
  renderMs: number
  clamped: boolean
  extractedPalette?: string[]
}

export interface StoredFontRecord {
  id: string
  family: string
  fileName: string
  buffer: ArrayBuffer
  createdAt: number
}

export interface StoredLogoRecord {
  id: string
  name: string
  dataUrl: string
  createdAt: number
}

export type BatchExportMode = 'zip' | 'directory' | 'single'

export interface BatchProgress {
  active: boolean
  mode: BatchExportMode
  completed: number
  total: number
  currentFileName: string
  cancelled: boolean
}

export interface ToastMessage {
  id: string
  type: 'info' | 'success' | 'error'
  text: string
}

export interface WorkerCustomFontPayload {
  family: string
  buffer: ArrayBuffer
}

export interface ExportPipelineOptions {
  preserveExif: boolean
  stripGps: boolean
  preserveIccProfile: boolean
  preserveGainMap?: boolean
  colorSpace: ColorSpaceMode
}

export interface RenderRequestOptions {
  format: ExportFormat
  quality: number
  maxPreviewEdge?: number
  colorSpace?: ColorSpaceMode
  customFonts?: WorkerCustomFontPayload[]
  paletteOverride?: string[] | null
}

export type {
  ColorSpaceMode,
  ExifData,
  ExportFormat,
  FrameConfig,
  GridSliceRect,
  MainPhotoRect,
  ParsedExifResult,
  PresetCategory,
}

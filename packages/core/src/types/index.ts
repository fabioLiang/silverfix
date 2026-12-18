export type LayoutMode = 'centered' | 'split-bar'
export type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp'
export type CaseTransform = 'default' | 'uppercase' | 'lowercase'
export type VerticalAlign = 'baseline' | 'center'
export type BackgroundMode = 'blur' | 'solid'
export type SchemaVersion = 1 | 2
export type ColorSpaceMode = 'auto' | 'srgb' | 'display-p3'
export type ResolvedColorSpace = 'srgb' | 'display-p3'

export interface ExifData {
  Make?: string
  Model?: string
  LensMake?: string
  LensModel?: string
  FocalLength?: string
  FocalLengthIn35mmFormat?: string
  FNumber?: string
  ExposureTime?: string
  ISO?: string
  DateTimeOriginal?: string
  ExposureCompensation?: string
  ExposureProgram?: string
  MeteringMode?: string
  WhiteBalance?: string
  PersonalSign?: string
  [customKey: string]: string | undefined
}

export interface ParsedExifResult {
  raw: ExifData
  normalized: ExifData
  brandKey: string | null
  orientation: number
  hasExif: boolean
}

export interface BrandInfo {
  key: string
  displayName: string
  darkLogoPath: string
  lightLogoPath: string
  aliases: string[]
}

export interface FieldMeta {
  key: string
  labelZh: string
  labelEn: string
  defaultValue: string
}

export interface FontStyle {
  fontFamily: string
  cjkFontFamily?: string
  sizePercent: number
  bold: boolean
  italic: boolean
  color: string
  caseTransform: CaseTransform
}

export interface FieldOverride {
  key: string
  label: string
  visible: boolean
  enabled: boolean
  forceOverride: boolean
  type: 'text' | 'image'
  value: string
  darkImageUrl?: string
  lightImageUrl?: string
  font?: Partial<FontStyle> & { enabled?: boolean }
}

export interface TextTemplateLine {
  id: string
  name: string
  template: string
  enabled: boolean
  isSystem?: boolean
  verticalAlign: VerticalAlign
  font: FontStyle
}

export interface SplitBarOptions {
  leftPrimaryTemplate: string
  leftSecondaryTemplate: string
  rightPrimaryTemplate: string
  rightSecondaryTemplate: string
  showBrandLogo: boolean
  showDivider: boolean
  barHeightPercent: number
  paddingXPercent: number
}

export interface FrameConfig {
  layoutMode: LayoutMode
  backgroundMode: BackgroundMode
  solidColor: string
  bgBlur: number
  mainImageWidthRate: number
  minTopBottomMargin: number
  textMargin: number
  radiusEnabled: boolean
  radius: number
  shadowEnabled: boolean
  shadow: number
  aspectRatioEnabled: boolean
  aspectRatio: { w: number; h: number }
  landscapeOutput: boolean
  defaultFont: string
  defaultCjkFont?: string
  templates: TextTemplateLine[]
  fieldOverrides: Record<string, FieldOverride>
  customFields: FieldOverride[]
  splitBar: SplitBarOptions
}

export interface ExportOptions {
  format: ExportFormat
  quality: number
  maxPreviewEdge?: number
  maxCanvasEdge?: number
  maxCanvasPixels?: number
  colorSpace?: ColorSpaceMode
  preserveExif?: boolean
  stripGps?: boolean
  preserveIccProfile?: boolean
}

export interface WatermarkPreset {
  id: string
  schemaVersion: SchemaVersion
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  isBuiltin?: boolean
  config: FrameConfig
}

export interface ImageSize {
  width: number
  height: number
}

export interface MeasuredLine {
  width: number
  height: number
}

export interface CenteredLayoutRect {
  canvasWidth: number
  canvasHeight: number
  mainX: number
  mainY: number
  mainWidth: number
  mainHeight: number
  textLines: Array<{ x: number; y: number; width: number; height: number }>
  contentHeight: number
  scale: number
  clamped: boolean
}

export interface SplitBarLayoutRect {
  canvasWidth: number
  canvasHeight: number
  mainX: number
  mainY: number
  mainWidth: number
  mainHeight: number
  barY: number
  barHeight: number
  paddingX: number
  scale: number
  clamped: boolean
}

export type CanvasLike = HTMLCanvasElement | OffscreenCanvas
export type Canvas2DContextLike = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type ImageDrawable = HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas
export type CanvasFactory = (width: number, height: number) => CanvasLike
export type AssetLoader = (url: string) => Promise<ImageDrawable | null>

export interface RenderOptions extends ExportOptions {
  assetBaseUrl?: string
  canvasFactory?: CanvasFactory
  assetLoader?: AssetLoader
}

export interface RenderResult {
  blob: Blob
  width: number
  height: number
  originalWidth: number
  originalHeight: number
  renderMs: number
  clamped: boolean
  colorSpace?: ResolvedColorSpace
}

export interface ExtractedJpegMetadata {
  exifPayload: Uint8Array | null
  iccPayloads: Uint8Array[]
  iccProfile: Uint8Array | null
  isWideGamut: boolean
}

export interface MetadataInjectionOptions {
  format: ExportFormat
  width?: number
  height?: number
  preserveExif?: boolean
  stripGps?: boolean
  preserveIccProfile?: boolean
  overrideIccProfile?: Uint8Array | null
}

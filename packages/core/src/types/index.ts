export type LayoutMode =
  | 'centered'
  | 'split-bar'
  | 'palette-bar'
  | 'color-walk'
  | 'film-frame'
  | 'liquid-glass'
  | 'corner-minimal'
  | 'freeform'
export type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp'
export type CaseTransform = 'default' | 'uppercase' | 'lowercase'
export type VerticalAlign = 'baseline' | 'center'
export type BackgroundMode = 'blur' | 'solid' | 'palette-gradient'
export type SchemaVersion = 1 | 2 | 3
export type ColorSpaceMode = 'auto' | 'srgb' | 'display-p3'
export type ResolvedColorSpace = 'srgb' | 'display-p3'
export type PresetCategory = 'classic' | 'palette' | 'editorial' | 'glass' | 'minimal'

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
  Location?: string
  [customKey: string]: string | undefined
}

export interface ParsedExifResult {
  raw: ExifData
  normalized: ExifData
  brandKey: string | null
  orientation: number
  hasExif: boolean
  gps?: { latitude: number; longitude: number } | null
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

export interface PaletteSwatch {
  hex: string
  r: number
  g: number
  b: number
  area: number
  luminance: number
}

export interface PaletteBarOptions {
  swatchCount: number
  swatchShape: 'circle' | 'square' | 'diamond'
  showHex: boolean
  sortBy: 'area' | 'luminance'
  barHeightPercent: number
  borderWidthPercent: number
  showCaption: boolean
  captionTemplate: string
}

export interface ColorWalkOptions {
  headerMode: 'solid' | 'stripes'
  stripeCount: number
  headerHeightPercent: number
  headlineText: string
  sublineTemplate: string
  textPositionPercent: number
  textColorMode: 'auto' | 'light' | 'dark'
  showStamp: boolean
}

export interface FilmFrameOptions {
  variant: 'film-35mm' | 'polaroid' | 'gallery-hairline'
  filmStockLabel: string
  showSprockets: boolean
  showFrameNumbers: boolean
  grainAmount: number
  captionTemplate: string
}

export interface LiquidGlassOptions {
  blurRadius: number
  tintOpacity: number
  borderOpacity: number
  position: 'bottom' | 'bottom-left' | 'bottom-right'
  cardWidthPercent: number
  showBrandLogo: boolean
  primaryTemplate: string
  secondaryTemplate: string
}

export interface CornerMinimalOptions {
  corner: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'
  showScrim: boolean
  showBrandLogo: boolean
  primaryTemplate: string
  secondaryTemplate: string
  marginPercent: number
}

export type FreeformLayerKind = 'text' | 'brand-logo' | 'palette-strip' | 'seal'
export type SealStyle = 'zhuwen' | 'baiwen'

export interface FreeformLayer {
  id: string
  kind: FreeformLayerKind
  xPercent: number // 0–100 relative to final canvas width
  yPercent: number // 0–100 relative to final canvas height
  scale: number    // 0.2–3.0
  opacity: number  // 0–1
  rotationDeg?: number
  template?: string
  font?: Partial<FontStyle>
  sealText?: string
  sealStyle?: SealStyle
  sealImageUrl?: string
}

export interface FreeformOptions {
  backgroundPaddingPercent: number
  layers: FreeformLayer[]
}

export interface LutConfig {
  enabled: boolean
  presetId: string | null // built-in preset ID or 'custom'
  customName?: string
  customCubeText?: string
  intensity: number       // 0–100 (%)
}

export interface SealStampOptions {
  enabled: boolean
  text: string
  style: SealStyle
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  sizePercent: number
  opacity: number
  imageUrl?: string
}

export interface UltraHdrGainMapMetadata {
  gainMapMin: number
  gainMapMax: number
  gamma: number
  offsetSdr: number
  offsetHdr: number
  hdrCapacityMin: number
  hdrCapacityMax: number
  baseRenditionIsHdr: boolean
}

export interface UltraHdrInfo {
  gainMapJpegBytes: Uint8Array
  metadata: UltraHdrGainMapMetadata
  gainMapXmpXml: string | null
  isoGainMapPayload: Uint8Array | null
}

export interface MainPhotoRect {
  x: number
  y: number
  width: number
  height: number
  radiusPx: number
}

export interface GridSliceRect {
  index: number
  row: number
  col: number
  sx: number
  sy: number
  sw: number
  sh: number
  suffix: string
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
  grainAmount?: number
  highQualityResize?: boolean
  paletteBar?: PaletteBarOptions
  colorWalk?: ColorWalkOptions
  filmFrame?: FilmFrameOptions
  liquidGlass?: LiquidGlassOptions
  cornerMinimal?: CornerMinimalOptions
  freeform?: FreeformOptions
  lut?: LutConfig
  seal?: SealStampOptions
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
  preserveGainMap?: boolean
}

export interface WatermarkPreset {
  id: string
  schemaVersion: SchemaVersion
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  isBuiltin?: boolean
  category?: PresetCategory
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
  paletteOverride?: string[] | null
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
  extractedPalette?: string[]
  mainRect?: MainPhotoRect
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

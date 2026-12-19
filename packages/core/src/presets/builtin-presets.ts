import { createDefaultFieldOverrides } from '../exif'
import type { FrameConfig, WatermarkPreset } from '../types'

const DEFAULT_FONT_STACK = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"

/**
 * Returns a fresh default FrameConfig matching the Classic Blur aesthetic.
 */
export function createDefaultFrameConfig(): FrameConfig {
  return {
    layoutMode: 'centered',
    backgroundMode: 'blur',
    solidColor: '#ffffff',
    bgBlur: 44,
    mainImageWidthRate: 90,
    minTopBottomMargin: 4.5,
    textMargin: 0.7,
    radiusEnabled: true,
    radius: 22,
    shadowEnabled: true,
    shadow: 38,
    aspectRatioEnabled: false,
    aspectRatio: { w: 4, h: 3 },
    landscapeOutput: false,
    defaultFont: DEFAULT_FONT_STACK,
    templates: [
      {
        id: 'tpl-camera-model',
        name: '相机品牌型号',
        template: '{Make} {Model}',
        enabled: true,
        isSystem: true,
        verticalAlign: 'center',
        font: {
          fontFamily: DEFAULT_FONT_STACK,
          sizePercent: 3.05,
          bold: true,
          italic: false,
          color: '#ffffff',
          caseTransform: 'default',
        },
      },
      {
        id: 'tpl-exif-35mm',
        name: '等效焦距与曝光参数',
        template: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        enabled: true,
        isSystem: true,
        verticalAlign: 'baseline',
        font: {
          fontFamily: DEFAULT_FONT_STACK,
          sizePercent: 2.0,
          bold: false,
          italic: false,
          color: '#e4e4e7',
          caseTransform: 'default',
        },
      },
      {
        id: 'tpl-exif-raw',
        name: '物理焦距与曝光参数',
        template: '{FocalLength}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        enabled: false,
        isSystem: true,
        verticalAlign: 'baseline',
        font: {
          fontFamily: DEFAULT_FONT_STACK,
          sizePercent: 2.0,
          bold: false,
          italic: false,
          color: '#e4e4e7',
          caseTransform: 'default',
        },
      },
    ],
    fieldOverrides: createDefaultFieldOverrides(),
    customFields: [],
    splitBar: {
      leftPrimaryTemplate: '{Model}',
      leftSecondaryTemplate: '{DateTimeOriginal}',
      rightPrimaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      rightSecondaryTemplate: '{LensModel}',
      showBrandLogo: true,
      showDivider: true,
      barHeightPercent: 12,
      paddingXPercent: 4,
    },
  }
}

function buildPresetConfig(
  overrides: Partial<Omit<FrameConfig, 'templates' | 'splitBar' | 'aspectRatio'>> & {
    aspectRatio?: FrameConfig['aspectRatio']
    splitBar?: Partial<FrameConfig['splitBar']>
    primaryColor?: string
    secondaryColor?: string
  },
): FrameConfig {
  const base = createDefaultFrameConfig()
  const primaryColor = overrides.primaryColor ?? '#ffffff'
  const secondaryColor = overrides.secondaryColor ?? '#d4d4d8'

  const mergedTemplates = base.templates.map((tpl, index) => ({
    ...tpl,
    font: {
      ...tpl.font,
      color: index === 0 ? primaryColor : secondaryColor,
    },
  }))

  const config: FrameConfig = {
    ...base,
    layoutMode: overrides.layoutMode ?? base.layoutMode,
    backgroundMode: overrides.backgroundMode ?? base.backgroundMode,
    solidColor: overrides.solidColor ?? base.solidColor,
    bgBlur: overrides.bgBlur ?? base.bgBlur,
    mainImageWidthRate: overrides.mainImageWidthRate ?? base.mainImageWidthRate,
    minTopBottomMargin: overrides.minTopBottomMargin ?? base.minTopBottomMargin,
    textMargin: overrides.textMargin ?? base.textMargin,
    radiusEnabled: overrides.radiusEnabled ?? base.radiusEnabled,
    radius: overrides.radius ?? base.radius,
    shadowEnabled: overrides.shadowEnabled ?? base.shadowEnabled,
    shadow: overrides.shadow ?? base.shadow,
    aspectRatioEnabled: overrides.aspectRatioEnabled ?? base.aspectRatioEnabled,
    aspectRatio: overrides.aspectRatio ? { ...overrides.aspectRatio } : { ...base.aspectRatio },
    landscapeOutput: overrides.landscapeOutput ?? base.landscapeOutput,
    defaultFont: overrides.defaultFont ?? base.defaultFont,
    templates: mergedTemplates,
    splitBar: {
      ...base.splitBar,
      ...overrides.splitBar,
    },
  }

  if (overrides.defaultCjkFont !== undefined) {
    config.defaultCjkFont = overrides.defaultCjkFont
  }
  if (overrides.grainAmount !== undefined) {
    config.grainAmount = overrides.grainAmount
  }
  if (overrides.highQualityResize !== undefined) {
    config.highQualityResize = overrides.highQualityResize
  }
  if (overrides.paletteBar !== undefined) {
    config.paletteBar = { ...overrides.paletteBar }
  }
  if (overrides.colorWalk !== undefined) {
    config.colorWalk = { ...overrides.colorWalk }
  }
  if (overrides.filmFrame !== undefined) {
    config.filmFrame = { ...overrides.filmFrame }
  }
  if (overrides.liquidGlass !== undefined) {
    config.liquidGlass = { ...overrides.liquidGlass }
  }
  if (overrides.cornerMinimal !== undefined) {
    config.cornerMinimal = { ...overrides.cornerMinimal }
  }
  if (overrides.freeform !== undefined) {
    config.freeform = {
      backgroundPaddingPercent: overrides.freeform.backgroundPaddingPercent,
      layers: overrides.freeform.layers.map((layer) => ({
        ...layer,
        ...(layer.font ? { font: { ...layer.font } } : {}),
      })),
    }
  }
  if (overrides.lut !== undefined) {
    config.lut = { ...overrides.lut }
  }
  if (overrides.seal !== undefined) {
    config.seal = { ...overrides.seal }
  }

  return config
}

export const BUILTIN_PRESETS: WatermarkPreset[] = [
  // =========================================================================
  // Classic (6 original v1.0 presets)
  // =========================================================================
  {
    id: 'classic-blur',
    schemaVersion: 1,
    name: '经典毛玻璃',
    nameEn: 'Classic Blur',
    description: '居中排版配自适应高斯柔化背景、圆角与立体阴影，呈现经典暗房相纸质感。',
    descriptionEn:
      'Centered layout with adaptive blurred photo backdrop, rounded corners, and soft elevation shadow.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'centered',
      backgroundMode: 'blur',
      bgBlur: 44,
      mainImageWidthRate: 90,
      minTopBottomMargin: 4.5,
      radiusEnabled: true,
      radius: 22,
      shadowEnabled: true,
      shadow: 38,
      primaryColor: '#ffffff',
      secondaryColor: '#e4e4e7',
    }),
  },
  {
    id: 'darkroom-matte',
    schemaVersion: 1,
    name: '暗房胶片黑',
    nameEn: 'Darkroom Matte',
    description: '深邃哑光黑纯色画框搭配高对比银灰参数文字，凸显影像色彩与暗部层次。',
    descriptionEn:
      'Matte darkroom obsidian border with crisp silver-white EXIF typography for gallery contrast.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'centered',
      backgroundMode: 'solid',
      solidColor: '#121214',
      bgBlur: 0,
      mainImageWidthRate: 88,
      minTopBottomMargin: 5.5,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      primaryColor: '#f4f4f5',
      secondaryColor: '#a1a1aa',
    }),
  },
  {
    id: 'gallery-white',
    schemaVersion: 1,
    name: '纯白画廊',
    nameEn: 'Gallery White',
    description: '极简美术馆纯白装裱留白，轻微浮雕阴影配合深墨色印刷体与暗色品牌标识。',
    descriptionEn:
      'Clean museum-grade white matte frame with subtle shadow and high-contrast dark ink metadata.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'centered',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 88,
      minTopBottomMargin: 5.5,
      radiusEnabled: true,
      radius: 12,
      shadowEnabled: true,
      shadow: 28,
      primaryColor: '#18181b',
      secondaryColor: '#52525b',
    }),
  },
  {
    id: 'master-split-white',
    schemaVersion: 1,
    name: '经典徕卡白栏',
    nameEn: 'Master Split White',
    description: '无边框全幅接底纯白双栏，左侧机型时间、右侧矢量品牌徽标与分割线参数栏。',
    descriptionEn:
      'Full-bleed Leica/Xiaomi style white footer bar with left model/date and right logo + divider + EXIF.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'split-bar',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      aspectRatioEnabled: false,
      splitBar: {
        leftPrimaryTemplate: '{Model}',
        leftSecondaryTemplate: '{DateTimeOriginal}',
        rightPrimaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        rightSecondaryTemplate: '{LensModel}',
        showBrandLogo: true,
        showDivider: true,
        barHeightPercent: 12,
        paddingXPercent: 4,
      },
    }),
  },
  {
    id: 'master-split-dark',
    schemaVersion: 1,
    name: '经典暗黑双栏',
    nameEn: 'Master Split Dark',
    description: '无边框全幅炭黑底栏，自动反色浅色矢量徽标与高对比摄影参数排版。',
    descriptionEn:
      'Full-bleed obsidian footer bar with auto-inverted light brand SVG logo and tabular EXIF specs.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'split-bar',
      backgroundMode: 'solid',
      solidColor: '#141416',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      aspectRatioEnabled: false,
      splitBar: {
        leftPrimaryTemplate: '{Model}',
        leftSecondaryTemplate: '{DateTimeOriginal}',
        rightPrimaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        rightSecondaryTemplate: '{LensModel}',
        showBrandLogo: true,
        showDivider: true,
        barHeightPercent: 12,
        paddingXPercent: 4,
      },
    }),
  },
  {
    id: 'cinema-landscape',
    schemaVersion: 1,
    name: '竖转横宽幅',
    nameEn: 'Cinema Landscape',
    description: '自动将竖构图照片扩展为横向电影感模糊画框，适合桌面壁纸与宽幅社交展示。',
    descriptionEn:
      'Automatically transforms portrait shots into a widescreen blurred cinema frame for horizontal showcase.',
    isBuiltin: true,
    category: 'classic',
    config: buildPresetConfig({
      layoutMode: 'centered',
      backgroundMode: 'blur',
      bgBlur: 48,
      mainImageWidthRate: 86,
      minTopBottomMargin: 4.5,
      radiusEnabled: true,
      radius: 20,
      shadowEnabled: true,
      shadow: 42,
      aspectRatioEnabled: false,
      landscapeOutput: true,
      primaryColor: '#ffffff',
      secondaryColor: '#e4e4e7',
    }),
  },

  // =========================================================================
  // Palette (4 v2.0 presets)
  // =========================================================================
  {
    id: 'palette-circles-white',
    schemaVersion: 2,
    name: '纯白圆点色卡',
    nameEn: 'Palette Circles White',
    description: '自动提取画面 5 组主色圆形色卡与 HEX 色号，搭配洁净画廊白边框与精简 EXIF 注脚。',
    descriptionEn:
      'Auto-extracted 5-swatch circular MMCQ color card with monospace HEX codes on crisp gallery white.',
    isBuiltin: true,
    category: 'palette',
    config: buildPresetConfig({
      layoutMode: 'palette-bar',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 96,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      paletteBar: {
        swatchCount: 5,
        swatchShape: 'circle',
        showHex: true,
        sortBy: 'area',
        barHeightPercent: 18,
        borderWidthPercent: 2.5,
        showCaption: true,
        captionTemplate: '{Make} {Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      },
    }),
  },
  {
    id: 'palette-diamonds-dark',
    schemaVersion: 2,
    name: '暗夜菱形色卡',
    nameEn: 'Palette Diamonds Dark',
    description: '炭黑暗房画框配明度排序菱形色卡，将夜景与浓郁色调的色彩层次一目了然呈现。',
    descriptionEn:
      'Obsidian border with luminance-sorted diamond swatches highlighting rich tonal transitions.',
    isBuiltin: true,
    category: 'palette',
    config: buildPresetConfig({
      layoutMode: 'palette-bar',
      backgroundMode: 'solid',
      solidColor: '#141416',
      bgBlur: 0,
      mainImageWidthRate: 96,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      paletteBar: {
        swatchCount: 5,
        swatchShape: 'diamond',
        showHex: true,
        sortBy: 'luminance',
        barHeightPercent: 18,
        borderWidthPercent: 2.5,
        showCaption: true,
        captionTemplate: '{Model} · {LensModel}',
      },
    }),
  },
  {
    id: 'color-walk-solid',
    schemaVersion: 2,
    name: '色彩漫步 · 纯色刊头',
    nameEn: 'Color Walk Solid',
    description: '提炼画面主色生成低饱和美术刊头色块，配合自适应明暗文字与极简线框印章。',
    descriptionEn:
      'Muted dominant-color editorial header block above a full-bleed frame with auto-contrast stamp typography.',
    isBuiltin: true,
    category: 'palette',
    config: buildPresetConfig({
      layoutMode: 'color-walk',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      colorWalk: {
        headerMode: 'solid',
        stripeCount: 5,
        headerHeightPercent: 32,
        headlineText: 'COLOR WALK',
        sublineTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} · {DateTimeOriginal}',
        textPositionPercent: 50,
        textColorMode: 'auto',
        showStamp: true,
      },
    }),
  },
  {
    id: 'color-walk-stripes',
    schemaVersion: 2,
    name: '色彩漫步 · 虹彩条纹',
    nameEn: 'Color Walk Stripes',
    description: '等高水平 5 色主调条纹刊头，逐条计算 BT.709 明暗反差，打造杂志封面级视觉节奏。',
    descriptionEn:
      'Equal-height 5-band chromatic stripe header with per-stripe BT.709 contrast for magazine cover drama.',
    isBuiltin: true,
    category: 'palette',
    config: buildPresetConfig({
      layoutMode: 'color-walk',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      colorWalk: {
        headerMode: 'stripes',
        stripeCount: 5,
        headerHeightPercent: 34,
        headlineText: 'CHROMATIC NOTES',
        sublineTemplate: '{Make} {Model} · {DateTimeOriginal}',
        textPositionPercent: 50,
        textColorMode: 'auto',
        showStamp: false,
      },
    }),
  },

  // =========================================================================
  // Editorial (5 v2.0 presets)
  // =========================================================================
  {
    id: 'film-35mm-kodak',
    schemaVersion: 2,
    name: '柯达 35mm 胶片边',
    nameEn: 'Kodak 35mm Film',
    description: '复刻 Kodak Portra 400 暗黑片基、圆角齿孔、琥珀色片边编号与细腻胶片颗粒。',
    descriptionEn:
      'Authentic 35mm dark rebate with rounded sprockets, amber Portra 400 markings, frame numbers, and film grain.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'film-frame',
      backgroundMode: 'solid',
      solidColor: '#141312',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: true,
      radius: 4,
      shadowEnabled: false,
      shadow: 0,
      filmFrame: {
        variant: 'film-35mm',
        filmStockLabel: 'KODAK PORTRA 400',
        showSprockets: true,
        showFrameNumbers: true,
        grainAmount: 18,
        captionTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      },
    }),
  },
  {
    id: 'film-35mm-ilford',
    schemaVersion: 2,
    name: '伊尔福黑白 35mm',
    nameEn: 'Ilford HP5 35mm',
    description: '经典 Ilford HP5 Plus 400 银盐胶片片边，加强质感颗粒，致敬纪实黑白摄影。',
    descriptionEn:
      'Classic Ilford HP5 Plus 400 35mm strip with richer tactile grain tailored for monochrome documentary work.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'film-frame',
      backgroundMode: 'solid',
      solidColor: '#141312',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: true,
      radius: 4,
      shadowEnabled: false,
      shadow: 0,
      filmFrame: {
        variant: 'film-35mm',
        filmStockLabel: 'ILFORD HP5 PLUS 400',
        showSprockets: true,
        showFrameNumbers: true,
        grainAmount: 28,
        captionTemplate: '{Model} · {LensModel} · {DateTimeOriginal}',
      },
    }),
  },
  {
    id: 'polaroid-warm',
    schemaVersion: 2,
    name: '暖白拍立得',
    nameEn: 'Polaroid Warm',
    description: '经典 5% 窄边与 22% 宽底留白，暖调收藏相纸配合微内陷照片边与手记风注脚。',
    descriptionEn:
      'Iconic instant-film proportions (5% sides, 22% bottom chin) on warm archival white stock.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'film-frame',
      backgroundMode: 'solid',
      solidColor: '#f7f5f0',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      filmFrame: {
        variant: 'polaroid',
        filmStockLabel: '',
        showSprockets: false,
        showFrameNumbers: false,
        grainAmount: 6,
        captionTemplate: '{Model} · {DateTimeOriginal}',
      },
    }),
  },
  {
    id: 'gallery-hairline-ivory',
    schemaVersion: 2,
    name: '象牙美术馆极细框',
    nameEn: 'Gallery Hairline Ivory',
    description: '博物馆象牙白装裱卡纸配 1px 极细内嵌线框与克制展签注脚，呈现纸本画册质感。',
    descriptionEn:
      'Archival ivory museum matte with a crisp 1px inner hairline border and understated exhibition placard.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'film-frame',
      backgroundMode: 'solid',
      solidColor: '#f6f4ee',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      filmFrame: {
        variant: 'gallery-hairline',
        filmStockLabel: '',
        showSprockets: false,
        showFrameNumbers: false,
        grainAmount: 0,
        captionTemplate: '{Make} {Model} — {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      },
    }),
  },
  {
    id: 'palette-gradient-grain',
    schemaVersion: 2,
    name: '主色渐变胶片颗粒',
    nameEn: 'Palette Gradient Grain',
    description: '由画面主色调自动生成的对角渐变相框，叠加细腻胶片颗粒与立体悬浮圆角投影。',
    descriptionEn:
      'Auto-extracted diagonal palette gradient backdrop with subtle deterministic film grain and elevated card frame.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'centered',
      backgroundMode: 'palette-gradient',
      solidColor: '#18181b',
      bgBlur: 0,
      grainAmount: 22,
      mainImageWidthRate: 88,
      minTopBottomMargin: 5,
      radiusEnabled: true,
      radius: 18,
      shadowEnabled: true,
      shadow: 36,
      primaryColor: '#ffffff',
      secondaryColor: '#e4e4e7',
    }),
  },

  // =========================================================================
  // Glass (3 v2.0 presets)
  // =========================================================================
  {
    id: 'liquid-glass-pill',
    schemaVersion: 2,
    name: '液态玻璃悬浮条',
    nameEn: 'Liquid Glass Pill',
    description: '全幅照片底部悬浮高透磨砂玻璃卡片，实时采样背后像素柔化并呈现高光描边。',
    descriptionEn:
      'Full-bleed frame with a centered bottom frosted glass HUD card sampling and blurring live underlying pixels.',
    isBuiltin: true,
    category: 'glass',
    config: buildPresetConfig({
      layoutMode: 'liquid-glass',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      liquidGlass: {
        blurRadius: 22,
        tintOpacity: 0.24,
        borderOpacity: 0.42,
        position: 'bottom',
        cardWidthPercent: 74,
        showBrandLogo: true,
        primaryTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        secondaryTemplate: '{LensModel} · {DateTimeOriginal}',
      },
    }),
  },
  {
    id: 'liquid-glass-corner',
    schemaVersion: 2,
    name: '液态玻璃角标卡',
    nameEn: 'Liquid Glass Corner',
    description: '左下角紧凑型磨砂玻璃信息卡，不遮挡核心主体，兼具通透视觉与清晰参数可读性。',
    descriptionEn:
      'Compact bottom-left frosted glass badge preserving central subject framing with auto-contrast typography.',
    isBuiltin: true,
    category: 'glass',
    config: buildPresetConfig({
      layoutMode: 'liquid-glass',
      backgroundMode: 'solid',
      solidColor: '#ffffff',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      liquidGlass: {
        blurRadius: 20,
        tintOpacity: 0.22,
        borderOpacity: 0.38,
        position: 'bottom-left',
        cardWidthPercent: 48,
        showBrandLogo: true,
        primaryTemplate: '{Model}',
        secondaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
      },
    }),
  },
  {
    id: 'liquid-glass-dark',
    schemaVersion: 2,
    name: '黑曜石烟熏玻璃',
    nameEn: 'Liquid Glass Dark',
    description: '深色烟熏半透明磨砂胶囊搭配银白参数与浅色矢量徽标，适配高光与日光人像。',
    descriptionEn:
      'Smoked obsidian frosted pill with crisp specular edge and light SVG emblem for bright daylight frames.',
    isBuiltin: true,
    category: 'glass',
    config: buildPresetConfig({
      layoutMode: 'liquid-glass',
      backgroundMode: 'solid',
      solidColor: '#0e0f12',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      liquidGlass: {
        blurRadius: 24,
        tintOpacity: 0.46,
        borderOpacity: 0.28,
        position: 'bottom',
        cardWidthPercent: 74,
        showBrandLogo: true,
        primaryTemplate: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        secondaryTemplate: '{LensModel} · {DateTimeOriginal}',
      },
    }),
  },

  // =========================================================================
  // Minimal (2 v2.0 presets)
  // =========================================================================
  {
    id: 'corner-minimal-bl',
    schemaVersion: 2,
    name: '极简角标 · 左下',
    nameEn: 'Corner Minimal Left',
    description: '零外边框保留原片 100% 构图，柔和底部渐变暗角衬托左下角品牌徽标与参数。',
    descriptionEn:
      'Zero-border original aspect preservation with soft corner scrim and bottom-left brand & EXIF signature.',
    isBuiltin: true,
    category: 'minimal',
    config: buildPresetConfig({
      layoutMode: 'corner-minimal',
      backgroundMode: 'solid',
      solidColor: '#000000',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      cornerMinimal: {
        corner: 'bottom-left',
        showScrim: true,
        showBrandLogo: true,
        primaryTemplate: '{Model}',
        secondaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        marginPercent: 4,
      },
    }),
  },
  {
    id: 'corner-minimal-br',
    schemaVersion: 2,
    name: '极简角标 · 右下',
    nameEn: 'Corner Minimal Right',
    description: '零外边框无损落款样式，右下角右对齐极简相机型号与曝光三要素。',
    descriptionEn:
      'Zero-border archival corner signature neatly right-aligned at the bottom-right with subtle scrim.',
    isBuiltin: true,
    category: 'minimal',
    config: buildPresetConfig({
      layoutMode: 'corner-minimal',
      backgroundMode: 'solid',
      solidColor: '#000000',
      bgBlur: 0,
      mainImageWidthRate: 100,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      cornerMinimal: {
        corner: 'bottom-right',
        showScrim: true,
        showBrandLogo: true,
        primaryTemplate: '{Model}',
        secondaryTemplate: '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
        marginPercent: 4,
      },
    }),
  },

  // =========================================================================
  // Freeform Canvas (2 v3.0 presets — Editorial category)
  // =========================================================================
  {
    id: 'freeform-editorial',
    schemaVersion: 3,
    name: '画廊自由排版 · 朱文印',
    nameEn: 'Freeform Editorial Seal',
    description: '宽幅留白画廊衬纸，左上角品牌徽标、底部居中相机参数与右下角朱文方印自由组合。',
    descriptionEn:
      'Gallery mat with top-left brand emblem, centered bottom camera text, and a bottom-right zhuwen vermilion seal.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'freeform',
      backgroundMode: 'solid',
      solidColor: '#F6F3EC',
      bgBlur: 0,
      mainImageWidthRate: 86,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: true,
      shadow: 24,
      primaryColor: '#1C1917',
      secondaryColor: '#57534E',
      freeform: {
        backgroundPaddingPercent: 10,
        layers: [
          {
            id: 'ff-logo-tl',
            kind: 'brand-logo',
            xPercent: 12,
            yPercent: 4.5,
            scale: 0.9,
            opacity: 0.9,
          },
          {
            id: 'ff-text-bottom',
            kind: 'text',
            xPercent: 50,
            yPercent: 95.5,
            scale: 1.0,
            opacity: 0.92,
            template: '{Model} · {FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
            font: {
              sizePercent: 2.3,
              bold: false,
              italic: false,
              color: '#1C1917',
              caseTransform: 'uppercase',
            },
          },
          {
            id: 'ff-seal-br',
            kind: 'seal',
            xPercent: 92,
            yPercent: 94.5,
            scale: 0.85,
            opacity: 0.92,
            sealText: '银盐手作',
            sealStyle: 'zhuwen',
          },
        ],
      },
    }),
  },
  {
    id: 'freeform-minimal-chop',
    schemaVersion: 3,
    name: '极简暗框 · 色卡印章',
    nameEn: 'Freeform Minimal Chop',
    description: '深色细边暗框搭配右下角品牌徽标、MMCQ 主色卡带与左下角白字参数落款。',
    descriptionEn:
      'Thin dark gallery frame pairing a bottom-right brand logo, MMCQ palette strip, and crisp bottom-left white EXIF text.',
    isBuiltin: true,
    category: 'editorial',
    config: buildPresetConfig({
      layoutMode: 'freeform',
      backgroundMode: 'solid',
      solidColor: '#111113',
      bgBlur: 0,
      mainImageWidthRate: 94,
      minTopBottomMargin: 0,
      radiusEnabled: false,
      radius: 0,
      shadowEnabled: false,
      shadow: 0,
      primaryColor: '#F4F4F5',
      secondaryColor: '#A1A1AA',
      freeform: {
        backgroundPaddingPercent: 4,
        layers: [
          {
            id: 'ff-exif-bl',
            kind: 'text',
            xPercent: 22,
            yPercent: 92,
            scale: 0.95,
            opacity: 0.94,
            template: '{Model}  {FocalLengthIn35mmFormat}mm f/{FNumber} ISO{ISO}',
            font: {
              sizePercent: 2.2,
              bold: true,
              italic: false,
              color: '#FFFFFF',
              caseTransform: 'default',
            },
          },
          {
            id: 'ff-palette-br',
            kind: 'palette-strip',
            xPercent: 78,
            yPercent: 92,
            scale: 0.85,
            opacity: 0.92,
          },
          {
            id: 'ff-logo-br',
            kind: 'brand-logo',
            xPercent: 92,
            yPercent: 92,
            scale: 0.82,
            opacity: 0.95,
          },
        ],
      },
    }),
  },
]


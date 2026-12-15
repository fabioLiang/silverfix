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

  return {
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
}

export const BUILTIN_PRESETS: WatermarkPreset[] = [
  {
    id: 'classic-blur',
    schemaVersion: 1,
    name: '经典毛玻璃',
    nameEn: 'Classic Blur',
    description: '居中排版配自适应高斯柔化背景、圆角与立体阴影，呈现经典暗房相纸质感。',
    descriptionEn:
      'Centered layout with adaptive blurred photo backdrop, rounded corners, and soft elevation shadow.',
    isBuiltin: true,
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
]

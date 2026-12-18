import type { FieldMeta, FieldOverride } from '../types'

export const BUILTIN_EXIF_FIELDS: FieldMeta[] = [
  { key: 'PersonalSign', labelZh: '个性签名', labelEn: 'Signature', defaultValue: '' },
  { key: 'Make', labelZh: '相机品牌', labelEn: 'Brand', defaultValue: '' },
  { key: 'Model', labelZh: '相机型号', labelEn: 'Model', defaultValue: '' },
  { key: 'LensMake', labelZh: '镜头品牌', labelEn: 'Lens Make', defaultValue: '' },
  { key: 'LensModel', labelZh: '镜头型号', labelEn: 'Lens Model', defaultValue: '' },
  { key: 'ExposureTime', labelZh: '快门速度', labelEn: 'Shutter', defaultValue: '' },
  { key: 'FNumber', labelZh: '光圈', labelEn: 'Aperture', defaultValue: '' },
  { key: 'ISO', labelZh: '感光度', labelEn: 'ISO', defaultValue: '' },
  { key: 'FocalLength', labelZh: '焦距', labelEn: 'Focal Length', defaultValue: '' },
  { key: 'FocalLengthIn35mmFormat', labelZh: '等效焦距', labelEn: '35mm Eqv.', defaultValue: '' },
  { key: 'ExposureProgram', labelZh: '曝光档位', labelEn: 'Program', defaultValue: '' },
  { key: 'DateTimeOriginal', labelZh: '拍摄日期', labelEn: 'Date Taken', defaultValue: '' },
  { key: 'ExposureCompensation', labelZh: '曝光补偿', labelEn: 'Exp. Bias', defaultValue: '' },
  { key: 'MeteringMode', labelZh: '测光模式', labelEn: 'Metering', defaultValue: '' },
  { key: 'WhiteBalance', labelZh: '白平衡', labelEn: 'White Balance', defaultValue: '' },
  { key: 'Location', labelZh: '拍摄地点', labelEn: 'Location', defaultValue: '' },
]

const TEMPLATE_TOKEN_PATTERN = /\{([\u4E00-\u9FA5a-zA-Z0-9_]+)\}/g

export function extractTemplateTokens(template: string): Array<{ raw: string; key: string }> {
  if (!template) {
    return []
  }

  const seen = new Set<string>()
  const tokens: Array<{ raw: string; key: string }> = []
  const regex = new RegExp(TEMPLATE_TOKEN_PATTERN.source, 'g')

  let match: RegExpExecArray | null
  while ((match = regex.exec(template)) !== null) {
    const raw = match[0]
    const key = match[1]
    if (!seen.has(key)) {
      seen.add(key)
      tokens.push({ raw, key })
    }
  }

  return tokens
}

export function createDefaultFieldOverrides(): Record<string, FieldOverride> {
  const overrides: Record<string, FieldOverride> = {}
  for (const field of BUILTIN_EXIF_FIELDS) {
    overrides[field.key] = {
      key: field.key,
      label: field.labelEn,
      visible: true,
      enabled: false,
      forceOverride: false,
      type: 'text',
      value: field.defaultValue,
    }
  }
  return overrides
}

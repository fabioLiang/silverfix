export {
  BUILTIN_EXIF_FIELDS,
  extractTemplateTokens,
  createDefaultFieldOverrides,
} from './fields'

export { BRAND_REGISTRY, resolveBrandInfo } from './brand-registry'

export {
  toRoman,
  formatShutterSpeed,
  formatExifDate,
  normalizeExif,
} from './normalizer'

export { parseExifFromBuffer } from './parser'

export {
  extractJpegMetadata,
  sanitizeTiffExif,
  injectMetadataIntoBytes,
  injectMetadataIntoBlob,
} from './metadata-injector'

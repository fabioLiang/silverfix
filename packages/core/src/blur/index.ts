export {
  type RgbColor,
  boxBlurRGBA,
  computeAverageBrightness,
  getAdaptiveBlurOverlay,
  parseHexColor,
  computeRelativeLuminance,
  isLightColor,
} from './box-blur'

export type { PaletteSwatch } from '../types'

export {
  extractDominantPalette,
  createMutedWalkColor,
  applyDeterministicFilmGrain,
} from './palette'


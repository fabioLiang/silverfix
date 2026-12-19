export {
  DEFAULT_MAX_CANVAS_EDGE,
  DEFAULT_MAX_CANVAS_PIXELS,
  TEXT_BOTTOM_OFFSET_RATIO,
  type CanvasSafetyGuardResult,
  type ShadowMetrics,
  type FreeformLayoutRect,
  applyCanvasSafetyGuard,
  computeShadowMetrics,
  computeBaseCanvasSize,
  computeCenteredLayout,
  computeSplitBarLayout,
  computeFreeformLayout,
} from './geometry'

export { type GridSliceOptions, computeGridSlices } from './grid-slicer'

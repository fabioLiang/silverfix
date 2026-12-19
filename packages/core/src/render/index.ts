export {
  type TextSlot,
  type TextScriptSegment,
  getDrawableSize,
  buildCanvasFont,
  splitTextByScript,
  buildScriptCanvasFont,
  resolveAutoContrastColor,
  resolveTemplateSlots,
  measureAndRenderLine,
} from './text-renderer'

export {
  type SplitBarRenderParams,
  renderSplitBar,
} from './split-bar-renderer'

export {
  detectDisplayP3Support,
  resolveCanvasColorSpace,
  acquire2DContext,
} from './color-space'

export { drawHighQualityImage } from './resample'

export {
  type EditorialRenderParams,
  type EditorialRenderOutput,
  DEFAULT_PALETTE_BAR_OPTIONS,
  DEFAULT_COLOR_WALK_OPTIONS,
  DEFAULT_FILM_FRAME_OPTIONS,
  DEFAULT_LIQUID_GLASS_OPTIONS,
  DEFAULT_CORNER_MINIMAL_OPTIONS,
  extractSwatchesFromDrawable,
  renderSlotTextLine,
  renderPaletteBarLayout,
  renderColorWalkLayout,
  renderFilmFrameLayout,
  renderLiquidGlassLayout,
  renderCornerMinimalLayout,
  renderEditorialLayout,
} from './editorial-renderers'

export {
  type DrawSealStampOptions,
  type SealOverlayParams,
  drawSealStamp,
  drawSealOverlay,
} from './seal-renderer'

export {
  type FreeformLayersParams,
  DEFAULT_FREEFORM_OPTIONS,
  renderFreeformLayers,
} from './freeform-renderer'

export {
  createDefaultCanvasFactory,
  createDefaultAssetLoader,
  renderWatermark,
} from './compositor'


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

export {
  createDefaultCanvasFactory,
  createDefaultAssetLoader,
  renderWatermark,
} from './compositor'

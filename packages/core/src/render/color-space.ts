import type {
  Canvas2DContextLike,
  CanvasFactory,
  CanvasLike,
  ColorSpaceMode,
  ResolvedColorSpace,
} from '../types'
import { createDefaultCanvasFactory } from './canvas-factory'

let cachedDefaultDisplayP3Support: boolean | null = null

function readContextColorSpace(ctx: Canvas2DContextLike | null): string | undefined {
  if (!ctx) {
    return undefined
  }
  return (
    ctx as unknown as { getContextAttributes?: () => { colorSpace?: string } }
  )?.getContextAttributes?.()?.colorSpace
}

/**
 * Probes whether the runtime 2D canvas supports Display P3 wide-gamut color space.
 * Caches the probe result when called without a custom CanvasFactory.
 */
export function detectDisplayP3Support(canvasFactory?: CanvasFactory): boolean {
  const useCache = canvasFactory === undefined
  if (useCache && cachedDefaultDisplayP3Support !== null) {
    return cachedDefaultDisplayP3Support
  }

  let supported = false
  try {
    const factory = canvasFactory ?? createDefaultCanvasFactory()
    const canvas = factory(1, 1)
    const ctx = canvas.getContext('2d', {
      colorSpace: 'display-p3',
    } as CanvasRenderingContext2DSettings) as Canvas2DContextLike | null
    supported = readContextColorSpace(ctx) === 'display-p3'
  } catch {
    supported = false
  }

  if (useCache) {
    cachedDefaultDisplayP3Support = supported
  }

  return supported
}

/**
 * Resolves the requested ColorSpaceMode into a concrete canvas color space ('srgb' | 'display-p3').
 */
export function resolveCanvasColorSpace(
  mode?: ColorSpaceMode,
  canvasFactory?: CanvasFactory,
): ResolvedColorSpace {
  if (!mode || mode === 'srgb') {
    return 'srgb'
  }
  return detectDisplayP3Support(canvasFactory) ? 'display-p3' : 'srgb'
}

/**
 * Acquires a 2D rendering context for the requested color space with safe sRGB fallback.
 */
export function acquire2DContext(
  canvas: CanvasLike,
  colorSpace: ResolvedColorSpace,
): { ctx: Canvas2DContextLike; colorSpace: ResolvedColorSpace } {
  if (colorSpace === 'display-p3') {
    try {
      const p3Ctx = canvas.getContext('2d', {
        colorSpace: 'display-p3',
      } as CanvasRenderingContext2DSettings) as Canvas2DContextLike | null
      if (p3Ctx) {
        const actual = readContextColorSpace(p3Ctx) === 'display-p3' ? 'display-p3' : 'srgb'
        return { ctx: p3Ctx, colorSpace: actual }
      }
    } catch {
      // Fall back to default sRGB 2D context below
    }
  }

  const srgbCtx = canvas.getContext('2d') as Canvas2DContextLike | null
  if (!srgbCtx) {
    throw new Error('SilverFix: failed to acquire 2D canvas context')
  }

  return { ctx: srgbCtx, colorSpace: 'srgb' }
}

import type { CanvasFactory, CanvasLike } from '../types'

/**
 * Creates a cross-environment Canvas factory supporting HTMLCanvasElement (main thread)
 * and OffscreenCanvas (Web Worker / modern browsers).
 */
export function createDefaultCanvasFactory(): CanvasFactory {
  return (width: number, height: number): CanvasLike => {
    const w = Math.max(1, Math.round(width))
    const h = Math.max(1, Math.round(height))

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      return canvas
    }

    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(w, h)
    }

    throw new Error(
      'SilverFix: Neither document.createElement("canvas") nor OffscreenCanvas is available in this runtime.',
    )
  }
}

import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { FreeformLayer } from '@silverfix/core'
import { t } from '../i18n'
import { selectActiveConfig, studioStore, useStudioStore } from '../store/useStudioStore'
import { DuplicateIcon, TrashIcon } from './Icons'

const SNAP_POINTS = [5, 33.33, 50, 66.67, 95]
const SNAP_THRESHOLD = 1.2

interface SnapState {
  x: number | null
  y: number | null
}

function snapCoord(value: number): { value: number; guide: number | null } {
  const clamped = Math.max(2, Math.min(98, value))
  let bestGuide: number | null = null
  let bestDist = SNAP_THRESHOLD
  for (const pt of SNAP_POINTS) {
    const dist = Math.abs(clamped - pt)
    if (dist <= bestDist) {
      bestDist = dist
      bestGuide = pt
    }
  }
  if (bestGuide !== null) {
    return { value: bestGuide, guide: bestGuide }
  }
  return { value: clamped, guide: null }
}

function getLayerBoxSizePercent(
  layer: FreeformLayer,
  canvasWidth: number,
  canvasHeight: number,
): { widthPct: number; heightPct: number } {
  const refEdge = Math.min(canvasWidth || 1, canvasHeight || 1)
  const scale = layer.scale ?? 1
  let pxW = refEdge * 0.14 * scale
  let pxH = refEdge * 0.06 * scale

  if (layer.kind === 'text') {
    const sizePct = Math.max(0.5, Math.min(20, layer.font?.sizePercent ?? 2.8)) / 100
    const len = Math.max(8, Math.min(44, (layer.template ?? '').length || 12))
    pxH = Math.max(18, refEdge * sizePct * scale * 1.9)
    pxW = Math.max(refEdge * 0.16 * scale, len * refEdge * sizePct * scale * 0.56)
  } else if (layer.kind === 'brand-logo') {
    pxH = Math.max(18, refEdge * 0.056 * scale)
    pxW = Math.max(pxH * 2.2, refEdge * 0.14 * scale)
  } else if (layer.kind === 'palette-strip') {
    pxW = Math.max(44, refEdge * 0.22 * scale)
    pxH = Math.max(12, refEdge * 0.032 * scale)
  } else if (layer.kind === 'seal') {
    const sizePx = Math.max(24, refEdge * 0.08 * scale)
    pxW = sizePx
    pxH = sizePx
  }

  return {
    widthPct: Math.max(4, Math.min(92, (pxW / (canvasWidth || 1)) * 100)),
    heightPct: Math.max(3.5, Math.min(80, (pxH / (canvasHeight || 1)) * 100)),
  }
}

interface FreeformOverlayProps {
  previewWidth: number
  previewHeight: number
}

export function FreeformOverlay({ previewWidth, previewHeight }: FreeformOverlayProps) {
  const locale = useStudioStore((s) => s.locale)
  const config = useStudioStore(selectActiveConfig)
  const selectedLayerId = useStudioStore((s) => s.selectedFreeformLayerId)

  const overlayRef = useRef<HTMLDivElement | null>(null)
  const [snapGuides, setSnapGuides] = useState<SnapState>({ x: null, y: null })
  const dragRef = useRef<{
    mode: 'move' | 'scale'
    layerId: string
    pointerId: number
    startClientX: number
    startClientY: number
    originX: number
    originY: number
    originScale: number
    rectWidth: number
    rectHeight: number
    didSnapshot: boolean
  } | null>(null)

  const layers = config.freeform?.layers ?? []
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null

  const getKindLabel = (kind: FreeformLayer['kind']) => {
    switch (kind) {
      case 'text':
        return t(locale, 'frame.freeformKindText')
      case 'brand-logo':
        return t(locale, 'frame.freeformKindLogo')
      case 'palette-strip':
        return t(locale, 'frame.freeformKindPalette')
      case 'seal':
        return t(locale, 'frame.freeformKindSeal')
    }
  }

  const handleLayerPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, layer: FreeformLayer) => {
      if (e.button !== 0) {
        return
      }
      e.stopPropagation()
      const overlayEl = overlayRef.current
      if (!overlayEl) {
        return
      }
      const rect = overlayEl.getBoundingClientRect()
      studioStore.setSelectedFreeformLayerId(layer.id)
      overlayEl.focus({ preventScroll: true })
      e.currentTarget.setPointerCapture(e.pointerId)

      dragRef.current = {
        mode: 'move',
        layerId: layer.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: layer.xPercent,
        originY: layer.yPercent,
        originScale: layer.scale ?? 1,
        rectWidth: Math.max(1, rect.width),
        rectHeight: Math.max(1, rect.height),
        didSnapshot: false,
      }
    },
    [],
  )

  const handleScalePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, layer: FreeformLayer) => {
      if (e.button !== 0) {
        return
      }
      e.stopPropagation()
      const overlayEl = overlayRef.current
      if (!overlayEl) {
        return
      }
      const rect = overlayEl.getBoundingClientRect()
      e.currentTarget.setPointerCapture(e.pointerId)

      dragRef.current = {
        mode: 'scale',
        layerId: layer.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: layer.xPercent,
        originY: layer.yPercent,
        originScale: layer.scale ?? 1,
        rectWidth: Math.max(1, rect.width),
        rectHeight: Math.max(1, rect.height),
        didSnapshot: false,
      }
    },
    [],
  )

  const handlePointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) {
      return
    }
    e.stopPropagation()

    const dx = e.clientX - drag.startClientX
    const dy = e.clientY - drag.startClientY
    if (!drag.didSnapshot && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
      studioStore.pushHistorySnapshot()
      drag.didSnapshot = true
    }
    if (!drag.didSnapshot) {
      return
    }

    if (drag.mode === 'move') {
      const rawX = drag.originX + (dx / drag.rectWidth) * 100
      const rawY = drag.originY + (dy / drag.rectHeight) * 100
      const snappedX = snapCoord(rawX)
      const snappedY = snapCoord(rawY)
      setSnapGuides({ x: snappedX.guide, y: snappedY.guide })
      studioStore.updateFreeformLayer(
        drag.layerId,
        { xPercent: snappedX.value, yPercent: snappedY.value },
        false,
      )
    } else {
      const delta = (dx + dy) / Math.min(drag.rectWidth, drag.rectHeight)
      const nextScale = Math.max(0.2, Math.min(3.0, drag.originScale + delta * 3.2))
      studioStore.updateFreeformLayer(drag.layerId, { scale: nextScale }, false)
    }
  }, [])

  const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) {
      return
    }
    e.stopPropagation()
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Already released
    }
    dragRef.current = null
    setSnapGuides({ x: null, y: null })
  }, [])

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!selectedLayerId) {
        return
      }
      const target = layers.find((l) => l.id === selectedLayerId)
      if (!target) {
        return
      }
      const step = e.shiftKey ? 2 : 0.5
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        studioStore.updateFreeformLayer(target.id, { xPercent: target.xPercent - step }, true)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopPropagation()
        studioStore.updateFreeformLayer(target.id, { xPercent: target.xPercent + step }, true)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        studioStore.updateFreeformLayer(target.id, { yPercent: target.yPercent - step }, true)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopPropagation()
        studioStore.updateFreeformLayer(target.id, { yPercent: target.yPercent + step }, true)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        e.stopPropagation()
        studioStore.removeFreeformLayer(target.id)
      }
    },
    [layers, selectedLayerId],
  )

  return (
    <div
      ref={overlayRef}
      className="sf-freeform-overlay"
      tabIndex={0}
      aria-label={t(locale, 'frame.sectionFreeform')}
      data-testid="freeform-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          studioStore.setSelectedFreeformLayerId(null)
        }
      }}
      onKeyDown={handleKeyDown}
    >
      {/* Magnetic Snap Guide Lines */}
      {snapGuides.x !== null && (
        <div
          className="sf-snap-guide sf-snap-guide-v"
          style={{ left: `${snapGuides.x}%` }}
          aria-hidden="true"
        />
      )}
      {snapGuides.y !== null && (
        <div
          className="sf-snap-guide sf-snap-guide-h"
          style={{ top: `${snapGuides.y}%` }}
          aria-hidden="true"
        />
      )}

      {/* Draggable Layer Hitboxes */}
      {layers.map((layer) => {
        const isSelected = layer.id === selectedLayerId
        const { widthPct, heightPct } = getLayerBoxSizePercent(layer, previewWidth, previewHeight)
        const rotation = layer.rotationDeg ?? 0
        return (
          <div
            key={layer.id}
            role="button"
            tabIndex={-1}
            aria-label={getKindLabel(layer.kind)}
            aria-pressed={isSelected}
            className="sf-freeform-box"
            data-selected={isSelected ? 'true' : 'false'}
            data-layer-id={layer.id}
            data-testid={`freeform-layer-${layer.id}`}
            style={{
              left: `${layer.xPercent}%`,
              top: `${layer.yPercent}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            }}
            onPointerDown={(e) => handleLayerPointerDown(e, layer)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {isSelected && (
              <>
                <span className="sf-freeform-tag">
                  {getKindLabel(layer.kind)} · {Math.round(layer.xPercent)}%,{Math.round(layer.yPercent)}%
                </span>
                <button
                  type="button"
                  className="sf-freeform-scale-handle"
                  aria-label={t(locale, 'frame.freeformScale')}
                  data-testid="freeform-scale-handle"
                  onPointerDown={(e) => handleScalePointerDown(e, layer)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                />
              </>
            )}
          </div>
        )
      })}

      {/* Compact Floating Toolbar */}
      <div
        className="sf-freeform-toolbar"
        role="toolbar"
        aria-label={t(locale, 'frame.sectionFreeform')}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="sf-freeform-tool-btn"
          data-testid="ff-add-text"
          onClick={() => studioStore.addFreeformLayer('text')}
        >
          {t(locale, 'frame.freeformAddText')}
        </button>
        <button
          type="button"
          className="sf-freeform-tool-btn"
          data-testid="ff-add-logo"
          onClick={() => studioStore.addFreeformLayer('brand-logo')}
        >
          {t(locale, 'frame.freeformAddLogo')}
        </button>
        <button
          type="button"
          className="sf-freeform-tool-btn"
          data-testid="ff-add-palette"
          onClick={() => studioStore.addFreeformLayer('palette-strip')}
        >
          {t(locale, 'frame.freeformAddPalette')}
        </button>
        <button
          type="button"
          className="sf-freeform-tool-btn"
          data-testid="ff-add-seal"
          onClick={() => studioStore.addFreeformLayer('seal')}
        >
          {t(locale, 'frame.freeformAddSeal')}
        </button>

        {selectedLayer && (
          <>
            <span className="sf-freeform-tool-sep" aria-hidden="true" />
            <button
              type="button"
              className="sf-freeform-tool-btn sf-freeform-tool-icon"
              title={t(locale, 'frame.freeformDuplicate')}
              aria-label={t(locale, 'frame.freeformDuplicate')}
              data-testid="ff-duplicate-btn"
              onClick={() => studioStore.duplicateFreeformLayer(selectedLayer.id)}
            >
              <DuplicateIcon size={12} />
            </button>
            <button
              type="button"
              className="sf-freeform-tool-btn sf-freeform-tool-icon sf-freeform-tool-danger"
              title={t(locale, 'frame.freeformDelete')}
              aria-label={t(locale, 'frame.freeformDelete')}
              data-testid="ff-delete-btn"
              onClick={() => studioStore.removeFreeformLayer(selectedLayer.id)}
            >
              <TrashIcon size={12} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

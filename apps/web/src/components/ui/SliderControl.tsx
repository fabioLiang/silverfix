import type { CSSProperties } from 'react'

interface SliderControlProps {
  id?: string
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  defaultValue?: number
  resetTitle?: string
  disabled?: boolean
  formatValue?: (val: number) => string
  onInteractionStart?: () => void
  onChange: (value: number) => void
}

export function SliderControl({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  defaultValue,
  resetTitle,
  disabled = false,
  formatValue,
  onInteractionStart,
  onChange,
}: SliderControlProps) {
  const safeSpan = Math.max(0.0001, max - min)
  const pct = Math.max(0, Math.min(100, ((value - min) / safeSpan) * 100))
  const displayValue = formatValue ? formatValue(value) : `${value}${unit}`
  const canReset = defaultValue !== undefined && !disabled

  const handleReset = () => {
    if (!canReset || defaultValue === undefined) {
      return
    }
    onInteractionStart?.()
    onChange(defaultValue)
  }

  const style = {
    '--sf-slider-pct': `${pct.toFixed(2)}%`,
  } as CSSProperties

  return (
    <div className="sf-slider-block">
      <div className="sf-slider-header">
        <label htmlFor={id} className="sf-label">
          {label}
        </label>
        <span
          className="sf-slider-value sf-mono-num"
          data-resettable={defaultValue !== undefined ? 'true' : undefined}
          data-disabled={disabled ? 'true' : undefined}
          title={defaultValue !== undefined ? resetTitle : undefined}
          onDoubleClick={canReset ? handleReset : undefined}
        >
          {displayValue}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="sf-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={style}
        title={canReset ? resetTitle : undefined}
        onPointerDown={onInteractionStart}
        onDoubleClick={canReset ? handleReset : undefined}
        onKeyDown={(e) => {
          if (
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'Home' ||
            e.key === 'End'
          ) {
            onInteractionStart?.()
          }
        }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

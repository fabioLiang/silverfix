import type { CSSProperties } from 'react'

interface SliderControlProps {
  id?: string
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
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
  disabled = false,
  formatValue,
  onInteractionStart,
  onChange,
}: SliderControlProps) {
  const safeSpan = Math.max(0.0001, max - min)
  const pct = Math.max(0, Math.min(100, ((value - min) / safeSpan) * 100))
  const displayValue = formatValue ? formatValue(value) : `${value}${unit}`

  const style = {
    '--sf-slider-pct': `${pct.toFixed(2)}%`,
  } as CSSProperties

  return (
    <div className="sf-slider-block">
      <div className="sf-slider-header">
        <label htmlFor={id} className="sf-label">
          {label}
        </label>
        <span className="sf-slider-value sf-mono-num">{displayValue}</span>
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
        onPointerDown={onInteractionStart}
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

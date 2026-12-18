interface SwitchProps {
  id?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  ariaLabel?: string
  'data-testid'?: string
}

export function Switch({
  id,
  checked,
  onCheckedChange,
  disabled = false,
  ariaLabel,
  'data-testid': dataTestId,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      data-testid={dataTestId}
      className="sf-switch"
      onClick={() => onCheckedChange(!checked)}
    >
      <span className="sf-switch-thumb" aria-hidden="true" />
    </button>
  )
}

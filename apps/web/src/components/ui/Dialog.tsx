import { useEffect, useId, type ReactNode } from 'react'
import { CloseIcon } from '../Icons'

interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  maxWidth?: number
  children: ReactNode
}

export function Dialog({ open, title, onClose, maxWidth, children }: DialogProps) {
  const titleId = useId()

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) {
    return null
  }

  return (
    <div
      className="sf-dialog-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        className="sf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={maxWidth ? { maxWidth: `${maxWidth}px` } : undefined}
      >
        <div className="sf-dialog-header">
          <h2 id={titleId} className="sf-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="sf-icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <CloseIcon size={13} />
          </button>
        </div>
        <div className="sf-dialog-body">{children}</div>
      </div>
    </div>
  )
}

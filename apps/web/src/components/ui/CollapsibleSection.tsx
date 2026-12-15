import { useId, useState, type ReactNode } from 'react'
import { ChevronRightIcon } from '../Icons'

interface CollapsibleSectionProps {
  title: string
  defaultOpen?: boolean
  children: ReactNode
}

export function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen)
  const contentId = useId()

  return (
    <section className="sf-section">
      <button
        type="button"
        className="sf-section-trigger"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="sf-section-title">{title}</span>
        <span className="sf-section-chevron" data-open={open}>
          <ChevronRightIcon size={12} />
        </span>
      </button>
      {open && (
        <div id={contentId} className="sf-section-content">
          {children}
        </div>
      )}
    </section>
  )
}

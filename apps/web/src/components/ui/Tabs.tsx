import type { KeyboardEvent } from 'react'

export interface TabOption<T extends string> {
  id: T
  label: string
}

interface TabsProps<T extends string> {
  tabs: ReadonlyArray<TabOption<T>>
  activeTab: T
  onChange: (tab: T) => void
  ariaLabel?: string
}

export function Tabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
}: TabsProps<T>) {
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      const next = tabs[(index + 1) % tabs.length]
      onChange(next.id)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      const prev = tabs[(index - 1 + tabs.length) % tabs.length]
      onChange(prev.id)
    }
  }

  return (
    <div className="sf-tabs-list" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab, idx) => {
        const selected = tab.id === activeTab
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`sf-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`sf-tabpanel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className="sf-tab-btn"
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

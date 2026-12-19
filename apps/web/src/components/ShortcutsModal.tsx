import { t, type TranslationKey } from '../i18n'
import { studioStore, useStudioStore } from '../store/useStudioStore'
import { Dialog } from './ui/Dialog'

interface ShortcutItem {
  keys: string[]
  descKey: TranslationKey
}

interface ShortcutGroup {
  titleKey: TranslationKey
  items: ShortcutItem[]
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    titleKey: 'shortcuts.groupHistory',
    items: [
      { keys: ['⌘ / Ctrl', 'Z'], descKey: 'shortcuts.undo' },
      { keys: ['⌘ / Ctrl', 'Shift', 'Z'], descKey: 'shortcuts.redo' },
      { keys: ['⌘ / Ctrl', 'S'], descKey: 'shortcuts.export' },
      { keys: ['⌘ / Ctrl', 'V'], descKey: 'shortcuts.paste' },
    ],
  },
  {
    titleKey: 'shortcuts.groupNavigation',
    items: [
      { keys: ['←'], descKey: 'shortcuts.prevPhoto' },
      { keys: ['→'], descKey: 'shortcuts.nextPhoto' },
      { keys: ['\\'], descKey: 'shortcuts.compareToggle' },
      { keys: ['Space'], descKey: 'shortcuts.compareHold' },
    ],
  },
  {
    titleKey: 'shortcuts.groupFreeform',
    items: [
      { keys: ['↑ ↓ ← →'], descKey: 'shortcuts.nudge' },
      { keys: ['Shift', '↑ ↓ ← →'], descKey: 'shortcuts.nudgeFast' },
      { keys: ['?'], descKey: 'shortcuts.help' },
      { keys: ['Esc'], descKey: 'shortcuts.escape' },
    ],
  },
]

export function ShortcutsModal() {
  const locale = useStudioStore((s) => s.locale)
  const activeModal = useStudioStore((s) => s.activeModal)

  return (
    <Dialog
      open={activeModal === 'shortcuts'}
      title={t(locale, 'shortcuts.title')}
      maxWidth={480}
      onClose={() => studioStore.setActiveModal('none')}
    >
      <div className="sf-shortcuts-stack">
        {SHORTCUT_GROUPS.map((group) => (
          <div key={group.titleKey} className="sf-shortcuts-group">
            <span className="sf-eyebrow">{t(locale, group.titleKey)}</span>
            <div className="sf-shortcuts-list">
              {group.items.map((item) => (
                <div key={item.descKey} className="sf-shortcut-row">
                  <span className="sf-shortcut-desc">{t(locale, item.descKey)}</span>
                  <span className="sf-shortcut-keys">
                    {item.keys.map((key, idx) => (
                      <span key={`${key}-${idx}`} className="sf-shortcut-key-group">
                        {idx > 0 && <span className="sf-shortcut-plus">+</span>}
                        <kbd className="sf-kbd sf-mono-num">{key}</kbd>
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  )
}

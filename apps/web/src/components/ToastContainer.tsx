import { studioStore, useStudioStore } from '../store/useStudioStore'
import { CloseIcon } from './Icons'

export function ToastContainer() {
  const toasts = useStudioStore((s) => s.toasts)

  if (toasts.length === 0) {
    return null
  }

  return (
    <div className="sf-toast-container" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className="sf-toast" data-type={toast.type} role="status">
          <span>{toast.text}</span>
          <button
            type="button"
            className="sf-icon-btn"
            style={{ width: '20px', height: '20px', flexShrink: 0 }}
            aria-label="Dismiss notification"
            onClick={() => studioStore.dismissToast(toast.id)}
          >
            <CloseIcon size={10} />
          </button>
        </div>
      ))}
    </div>
  )
}

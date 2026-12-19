import { getToastAction, studioStore, useStudioStore } from '../store/useStudioStore'
import { CloseIcon } from './Icons'

export function ToastContainer() {
  const toasts = useStudioStore((s) => s.toasts)

  if (toasts.length === 0) {
    return null
  }

  return (
    <div className="sf-toast-container" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const action = getToastAction(toast.id)
        return (
          <div key={toast.id} className="sf-toast" data-type={toast.type} role="status">
            <span>{toast.text}</span>
            {action && (
              <button
                type="button"
                className="sf-toast-action-btn"
                onClick={() => {
                  action.onAction()
                  studioStore.dismissToast(toast.id)
                }}
              >
                {action.label}
              </button>
            )}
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
        )
      })}
    </div>
  )
}

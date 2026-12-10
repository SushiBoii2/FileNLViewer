import { store } from '../store/store';
import { useApp } from '../store/useStore';
import { Icon } from './Icon';

export function Toasts() {
  const state = useApp();
  if (state.toasts.length === 0) return null;

  return (
    <div className="toasts" role="status" aria-live="polite">
      {state.toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone}`}>
          <span className="toast-icon">
            <Icon
              name={toast.tone === 'error' ? 'alert' : toast.tone === 'success' ? 'check' : 'info'}
              size={13}
            />
          </span>
          {toast.message}
          <button aria-label="Dismiss" onClick={() => store.dismissToast(toast.id)}>
            <Icon name="x" size={11} />
          </button>
        </div>
      ))}
    </div>
  );
}

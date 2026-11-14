import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Modal } from './ui.jsx';

const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const id = useRef(0);

  const toast = useCallback((msg) => {
    const i = ++id.current;
    setToasts((x) => [...x, { i, msg }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.i !== i)), 3000);
  }, []);

  const confirm = useCallback((message) => new Promise((resolve) => setDialog({ message, resolve })), []);
  const close = (v) => { dialog.resolve(v); setDialog(null); };

  return (
    <UICtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts">
        {toasts.map((x) => (
          <div className="toast" key={x.i}><CheckCircle2 size={18} /> {x.msg}</div>
        ))}
      </div>
      {dialog && (
        <Modal title={t('confirmTitle')} onClose={() => close(false)}>
          <div className="confirm">
            <div className="confirm-icon"><Trash2 size={22} /></div>
            <p><strong>{dialog.message}</strong></p>
            <small className="muted">{t('cannotUndo')}</small>
            <div className="modal-actions">
              <button className="btn" onClick={() => close(false)}>{t('cancel')}</button>
              <button className="btn danger-btn" onClick={() => close(true)}>{t('delete')}</button>
            </div>
          </div>
        </Modal>
      )}
    </UICtx.Provider>
  );
}

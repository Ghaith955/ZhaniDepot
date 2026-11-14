import { useEffect } from 'react';
import { X, Inbox } from 'lucide-react';

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, []);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, children }) => (
  <label className="field"><span>{label}</span>{children}</label>
);

export const PageHead = ({ title, subtitle, action }) => (
  <div className="page-head">
    <div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const Empty = ({ text = '', icon: Icon = Inbox }) => (
  <div className="empty"><div className="empty-ic"><Icon size={26} /></div>{text}</div>
);

export const ErrorBox = ({ msg }) => (msg ? <div className="error">{msg}</div> : null);

const palette = ['#0e9aa7', '#2f6fb5', '#f26b4f', '#7c5cd6', '#1c9a62', '#d98a1c'];
export function Avatar({ name = '?', size = 36 }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const c = palette[h % palette.length];
  return (
    <span className="avatar-sm" style={{ width: size, height: size, background: c + '22', color: c, fontSize: size * 0.4 }}>
      {name.trim()[0]?.toUpperCase() || '?'}
    </span>
  );
}

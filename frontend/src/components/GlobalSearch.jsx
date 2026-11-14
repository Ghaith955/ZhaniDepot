import { useEffect, useRef, useState } from 'react';
import { Search, Package, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { Avatar } from './ui.jsx';

export default function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const ref = useRef();

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const load = () => {
    setOpen(true);
    if (!data) Promise.all([api.get('/products'), api.get('/clients')])
      .then(([products, clients]) => setData({ products, clients })).catch(() => {});
  };

  const s = q.trim().toLowerCase();
  const products = data && s ? data.products.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 4) : [];
  const clients = data && s ? data.clients.filter((c) => c.name.toLowerCase().includes(s)).slice(0, 4) : [];

  const go = (path, name) => {
    navigate(`${path}?q=${encodeURIComponent(name)}`);
    setQ(''); setOpen(false); ref.current?.blur();
  };

  return (
    <div className="gsearch">
      <Search size={16} />
      <input ref={ref} value={q} placeholder={t('searchAll')}
        onChange={(e) => setQ(e.target.value)} onFocus={load}
        onBlur={() => setTimeout(() => setOpen(false), 150)} />
      <kbd>Ctrl K</kbd>
      {open && s && (
        <div className="gs-pop">
          {products.length === 0 && clients.length === 0 && <div className="gs-empty">{t('noResults')}</div>}
          {products.length > 0 && <div className="gs-title"><Package size={13} /> {t('products')}</div>}
          {products.map((p) => (
            <button key={p._id} className="gs-item" onMouseDown={(e) => e.preventDefault()} onClick={() => go('/products', p.name)}>
              <Avatar name={p.name} size={28} /> {p.name}
            </button>
          ))}
          {clients.length > 0 && <div className="gs-title"><Users size={13} /> {t('clients')}</div>}
          {clients.map((c) => (
            <button key={c._id} className="gs-item" onMouseDown={(e) => e.preventDefault()} onClick={() => go('/clients', c.name)}>
              <Avatar name={c.name} size={28} /> {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

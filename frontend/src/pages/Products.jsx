import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Droplets, CupSoda, PackageOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, useNewParam, useUrlFilters, errText } from '../utils';
import { useUI } from '../components/UIProvider.jsx';
import { Modal, Field, PageHead, Empty, ErrorBox } from '../components/ui.jsx';

const blank = { name: '', category: 'water', unitsPerPack: 6, buyPrice: 0, sellPrice: 0, stock: 0, alertThreshold: 10 };

export default function Products() {
  const { t } = useTranslation();
  const { toast, confirm } = useUI();
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = () => api.get('/products').then(setList).catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  useNewParam(() => setForm({ ...blank }));
  useUrlFilters(setQ, setLowOnly);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault(); setError('');
    const body = {
      ...form,
      unitsPerPack: Number(form.unitsPerPack), buyPrice: Number(form.buyPrice),
      sellPrice: Number(form.sellPrice), stock: Number(form.stock),
      alertThreshold: Number(form.alertThreshold)
    };
    try {
      form._id ? await api.put('/products/' + form._id, body) : await api.post('/products', body);
      setForm(null); load(); toast(t('saved'));
    } catch (err) { setError(errText(err)); }
  };

  const remove = async (p) => {
    if (!(await confirm(t('confirmDelete', { name: p.name })))) return;
    await api.del('/products/' + p._id); load(); toast(t('deleted'));
  };

  const isLow = (p) => p.stock <= p.alertThreshold;
  const shown = list
    .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
    .filter((p) => !lowOnly || isLow(p));

  return (
    <>
      <PageHead title={t('products')} subtitle={t('productsSub')}
        action={<button className="btn primary" onClick={() => setForm({ ...blank })}><Plus size={16} /> {t('addProduct')}</button>} />
      <div className="card">
        <div className="toolbar">
          <div className="search"><Search size={16} /><input placeholder={t('searchProducts')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="tabs">
            <button className={!lowOnly ? 'on' : ''} onClick={() => setLowOnly(false)}>{t('allFilter')}</button>
            <button className={lowOnly ? 'on' : ''} onClick={() => setLowOnly(true)}>{t('lowOnly')}</button>
          </div>
          <span className="count">{t('productsCount', { n: shown.length })}</span>
        </div>
        <ErrorBox msg={!form && error} />
        {shown.length === 0 ? <Empty text={t('noProducts')} icon={PackageOpen} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('name')}</th><th>{t('category')}</th><th>{t('perPack')}</th><th>{t('buy')}</th><th>{t('sell')}</th><th>{t('stock')}</th><th /></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p._id}>
                    <td>
                      <div className="name-cell">
                        <span className={'prod-ic ' + (p.category === 'water' ? 'teal' : 'coral')}>
                          {p.category === 'water' ? <Droplets size={18} /> : <CupSoda size={18} />}
                        </span>
                        <strong>{p.name}</strong>
                      </div>
                    </td>
                    <td><span className={'badge ' + (p.category === 'water' ? 'teal' : 'coral')}>{t(p.category)}</span></td>
                    <td>{p.unitsPerPack}</td>
                    <td>{fmt(p.buyPrice)}</td>
                    <td><b>{fmt(p.sellPrice)}</b></td>
                    <td>
                      <div className="stockcell">
                        <div className="meter"><i className={isLow(p) ? 'red' : 'green'} style={{ width: Math.min(100, (p.stock / Math.max(p.alertThreshold * 4, 1)) * 100) + '%' }} /></div>
                        <span className={isLow(p) ? 'text-red' : ''}>{t('packsN', { n: p.stock })}</span>
                      </div>
                    </td>
                    <td className="actions">
                      <button className="icon-btn" onClick={() => { setError(''); setForm(p); }}><Pencil size={16} /></button>
                      <button className="icon-btn danger" onClick={() => remove(p)}><Trash2 size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <Modal title={form._id ? t('editProduct') : t('addProduct')} onClose={() => setForm(null)}>
          <form onSubmit={save} className="form-grid">
            <Field label={t('name')}><input required autoFocus value={form.name} onChange={set('name')} placeholder={t('productNamePh')} /></Field>
            <Field label={t('category')}>
              <select value={form.category} onChange={set('category')}>
                <option value="water">{t('water')}</option><option value="soda">{t('soda')}</option>
              </select>
            </Field>
            <Field label={t('bottlesPerPack')}><input type="number" min="1" value={form.unitsPerPack} onChange={set('unitsPerPack')} /></Field>
            <Field label={t('stockPacks')}><input type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>
            <Field label={t('buyPrice')}><input type="number" min="0" step="0.001" value={form.buyPrice} onChange={set('buyPrice')} /></Field>
            <Field label={t('sellPrice')}><input type="number" min="0" step="0.001" value={form.sellPrice} onChange={set('sellPrice')} /></Field>
            <Field label={t('alertAtLabel')}><input type="number" min="0" value={form.alertThreshold} onChange={set('alertThreshold')} /></Field>
            <div className="full"><ErrorBox msg={error} /></div>
            <div className="full modal-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>{t('cancel')}</button>
              <button className="btn primary">{t('save')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Banknote, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, useNewParam, useUrlFilters, errText } from '../utils';
import { useUI } from '../components/UIProvider.jsx';
import { Modal, Field, PageHead, Empty, ErrorBox, Avatar } from '../components/ui.jsx';

const blank = { name: '', type: 'shop', phone: '', address: '', taxId: '' };
const typeColor = { shop: 'blue', coffeeshop: 'coral', restaurant: 'teal' };

export default function Clients() {
  const { t } = useTranslation();
  const { toast, confirm } = useUI();
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);
  const [pay, setPay] = useState(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const load = () => api.get('/clients').then(setList).catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  useNewParam(() => setForm({ ...blank }));
  useUrlFilters(setQ);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault(); setError('');
    try {
      form._id ? await api.put('/clients/' + form._id, form) : await api.post('/clients', form);
      setForm(null); load(); toast(t('saved'));
    } catch (err) { setError(errText(err)); }
  };

  const savePayment = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api.post(`/clients/${pay._id}/payment`, { amount: Number(amount) });
      setPay(null); setAmount(''); load(); toast(t('paymentSaved'));
    } catch (err) { setError(errText(err)); }
  };

  const remove = async (c) => {
    if (!(await confirm(t('confirmDelete', { name: c.name })))) return;
    await api.del('/clients/' + c._id); load(); toast(t('deleted'));
  };

  const shown = list.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHead title={t('clients')} subtitle={t('clientsSub')}
        action={<button className="btn primary" onClick={() => setForm({ ...blank })}><Plus size={16} /> {t('addClient')}</button>} />
      <div className="card">
        <div className="toolbar">
          <div className="search"><Search size={16} /><input placeholder={t('searchClients')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <span className="count">{t('clientsCount', { n: shown.length })}</span>
        </div>
        <ErrorBox msg={!form && !pay && error} />
        {shown.length === 0 ? <Empty text={t('noClients')} icon={Users} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('name')}</th><th>{t('type')}</th><th>{t('phone')}</th><th>{t('address')}</th><th>{t('owes')}</th><th /></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c._id}>
                    <td><div className="name-cell"><Avatar name={c.name} /><strong>{c.name}</strong></div></td>
                    <td><span className={'badge ' + typeColor[c.type]}>{t(c.type)}</span></td>
                    <td>{c.phone || '-'}</td>
                    <td>{c.address || '-'}</td>
                    <td><span className={'badge ' + (c.balance > 0 ? 'red' : 'green')}>{fmt(c.balance)}</span></td>
                    <td className="actions">
                      <button className="icon-btn" title={t('recordPayment')} onClick={() => { setError(''); setPay(c); }}><Banknote size={16} /></button>
                      <button className="icon-btn" onClick={() => { setError(''); setForm(c); }}><Pencil size={16} /></button>
                      <button className="icon-btn danger" onClick={() => remove(c)}><Trash2 size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <Modal title={form._id ? t('editClient') : t('addClient')} onClose={() => setForm(null)}>
          <form onSubmit={save} className="form-grid">
            <Field label={t('name')}><input required autoFocus value={form.name} onChange={set('name')} /></Field>
            <Field label={t('type')}>
              <select value={form.type} onChange={set('type')}>
                <option value="shop">{t('shop')}</option><option value="coffeeshop">{t('coffeeshop')}</option><option value="restaurant">{t('restaurant')}</option>
              </select>
            </Field>
            <Field label={t('phone')}><input value={form.phone || ''} onChange={set('phone')} /></Field>
            <Field label={t('address')}><input value={form.address || ''} onChange={set('address')} /></Field>
            <Field label={t('taxId')}><input value={form.taxId || ''} onChange={set('taxId')} placeholder={t('optional')} /></Field>
            <div className="full"><ErrorBox msg={error} /></div>
            <div className="full modal-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>{t('cancel')}</button>
              <button className="btn primary">{t('save')}</button>
            </div>
          </form>
        </Modal>
      )}

      {pay && (
        <Modal title={t('paymentFrom', { name: pay.name })} onClose={() => setPay(null)}>
          <form onSubmit={savePayment} className="form-grid one">
            <div className="totals"><span>{t('currentlyOwes')}</span><strong>{fmt(pay.balance)}</strong></div>
            <Field label={t('amountReceived')}><input type="number" min="0" step="0.001" required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <ErrorBox msg={error} />
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setPay(null)}>{t('cancel')}</button>
              <button className="btn primary">{t('recordPayment')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

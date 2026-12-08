import { useEffect, useState } from 'react';
import { Plus, X, Truck, FileDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, fmtDate, useNewParam, errText, invoiceTotals } from '../utils';
import { downloadInvoice } from '../invoicePdf';
import { useUI } from '../components/UIProvider.jsx';
import { Modal, Field, PageHead, Empty, ErrorBox } from '../components/ui.jsx';

const newForm = () => ({ supplier: '', supplierRef: '', paid: '', lines: [{ product: '', quantity: 1, unitCost: '' }] });

export default function Purchases() {
  const { t } = useTranslation();
  const { toast } = useUI();
  const [list, setList] = useState([]);
  const [products, setProducts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    Promise.all([api.get('/purchases'), api.get('/products'), api.get('/settings')])
      .then(([l, p, s]) => { setList(l); setProducts(p); setSettings(s); })
      .catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  useNewParam(() => setForm(newForm()));

  const amount = form ? form.lines.reduce((s, l) => s + Number(l.unitCost || 0) * Number(l.quantity || 0), 0) : 0;
  const tot = invoiceTotals(amount, settings && { ...settings, stampDuty: 0 });

  const setLine = (i, patch) =>
    setForm({ ...form, lines: form.lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)) });

  // 4000 typed instead of 4.000 would record a 1000x too expensive purchase
  const tooHigh = (l) => {
    const p = products.find((x) => x._id === l.product);
    return !!p && p.sellPrice > 0 && l.unitCost !== '' && Number(l.unitCost) > p.sellPrice * 10;
  };

  const pickProduct = (i, id) => {
    const p = products.find((x) => x._id === id);
    setLine(i, { product: id, unitCost: p ? p.buyPrice : '' });
  };

  const save = async (e) => {
    e.preventDefault(); setError('');
    if (form.lines.some(tooHigh)) { setError(t('costTooHigh')); return; }
    const items = form.lines.filter((l) => l.product)
      .map((l) => ({ product: l.product, quantity: Number(l.quantity), unitCost: Number(l.unitCost) }));
    try {
      await api.post('/purchases', { supplier: form.supplier, supplierRef: form.supplierRef, items, paid: Number(form.paid || 0) });
      setForm(null); load(); toast(t('saved'));
    } catch (err) { setError(errText(err)); }
  };

  return (
    <>
      <PageHead title={t('purchases')} subtitle={t('purchasesSub')}
        action={<button className="btn primary" onClick={() => { setError(''); setForm(newForm()); }}><Plus size={16} /> {t('newPurchase')}</button>} />
      <div className="card">
        <ErrorBox msg={!form && error} />
        {list.length === 0 ? <Empty text={t('noPurchases')} icon={Truck} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('invoiceNo')}</th><th>{t('date')}</th><th>{t('supplier')}</th><th>{t('items')}</th><th>{t('total')}</th><th>{t('paid')}</th><th /></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p._id}>
                    <td className="nowrap"><b>{p.invoiceNumber}</b>{p.supplierRef && <small className="muted block">{t('supplierRef')}: {p.supplierRef}</small>}</td>
                    <td className="nowrap">{fmtDate(p.createdAt)}</td>
                    <td><div className="name-cell"><strong>{p.supplier}</strong></div></td>
                    <td className="muted">{p.items.map((i) => `${i.quantity}× ${i.product?.name || '?'}`).join(', ')}</td>
                    <td><b>{fmt(p.total)}</b></td>
                    <td>{fmt(p.paid)}</td>
                    <td>
                      <button className="btn small nowrap" title={t('downloadInvoice')} onClick={() => downloadInvoice(p, { kind: 'purchase', settings })}>
                        <FileDown size={14} /> PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <Modal title={t('newPurchase')} wide onClose={() => setForm(null)}>
          <form onSubmit={save} className="form-grid one">
            <Field label={t('supplier')}><input required autoFocus value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} /></Field>
            <Field label={t('supplierRefLong')}><input value={form.supplierRef} placeholder={t('optional')} onChange={(e) => setForm({ ...form, supplierRef: e.target.value })} /></Field>

            <div className="lines">
              <div className="line line-head"><span className="lines-title">{t('purchaseProductsHint')}</span><span>{t('qty')}</span><span>{t('unitPrice')}</span><span className="line-total">{t('total')}</span><span /></div>
              {form.lines.map((l, i) => (
                <div className="line" key={i}>
                  <select required value={l.product} onChange={(e) => pickProduct(i, e.target.value)}>
                    <option value="">{t('selectProduct')}</option>
                    {products.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                  </select>
                  <input type="number" min="1" aria-label={t('qty')} title={t('qty')} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                  <input type="number" min="0" step="0.001" required aria-label={t('unitPrice')} title={t('unitPrice')} placeholder={t('costPh')} className={tooHigh(l) ? 'invalid' : undefined} value={l.unitCost} onChange={(e) => setLine(i, { unitCost: e.target.value })} />
                  <span className="line-total">{fmt(Number(l.unitCost || 0) * Number(l.quantity || 0))}</span>
                  {form.lines.length > 1 ? (
                    <button type="button" className="icon-btn danger" onClick={() => setForm({ ...form, lines: form.lines.filter((_, x) => x !== i) })}><X size={16} /></button>
                  ) : <span />}
                  {tooHigh(l) && <span className="line-note warn">{t('costTooHigh')}</span>}
                </div>
              ))}
              <button type="button" className="btn small" onClick={() => setForm({ ...form, lines: [...form.lines, { product: '', quantity: 1, unitCost: '' }] })}>
                <Plus size={14} /> {t('addProduct')}
              </button>
            </div>

            {settings && amount > 0 && (
              <div className="muted small-note">{t('totalHT')} {fmt(tot.totalHT)} · {t('vat')} {settings.vatRate}% {fmt(tot.totalVAT)}</div>
            )}
            <div className="totals"><span>{t('totalTTC')}</span><strong>{fmt(tot.total)}</strong></div>
            <Field label={t('amountPaidSupplier')}>
              <input type="number" min="0" step="0.001" value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} />
            </Field>
            <ErrorBox msg={error} />
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>{t('cancel')}</button>
              <button className="btn primary">{t('savePurchase')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

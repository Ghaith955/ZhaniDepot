import { useEffect, useState } from 'react';
import { Plus, X, ShoppingCart, FileDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, fmtDate, useNewParam, errText, invoiceTotals } from '../utils';
import { useUI } from '../components/UIProvider.jsx';
import { Modal, Field, PageHead, Empty, ErrorBox } from '../components/ui.jsx';
import { downloadInvoice } from '../invoicePdf';

const newForm = () => ({ client: '', paid: '', lines: [{ product: '', quantity: 1, price: '' }] });

export default function Orders() {
  const { t } = useTranslation();
  const { toast } = useUI();
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    Promise.all([api.get('/orders'), api.get('/clients'), api.get('/products'), api.get('/settings')])
      .then(([o, c, p, s]) => { setOrders(o); setClients(c); setProducts(p); setSettings(s); })
      .catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  useNewParam(() => setForm(newForm()));

  const name = (id) => products.find((p) => p._id === id)?.name || '?';
  const price = (id) => products.find((p) => p._id === id)?.sellPrice || 0;
  // the price of each line can be changed on this sale only (the catalogue price stays the same)
  const linePrice = (l) => (l.price === '' ? price(l.product) : Number(l.price));
  const amount = form ? form.lines.reduce((s, l) => s + linePrice(l) * Number(l.quantity || 0), 0) : 0;
  // 12000 typed instead of 12.000 would bill 1000x too much
  const tooHigh = (l) => l.product && l.price !== '' && Number(l.price) > price(l.product) * 10;
  const tot = invoiceTotals(amount, settings);

  const setLine = (i, k, v) =>
    setForm({ ...form, lines: form.lines.map((l, idx) => (idx !== i ? l
      : k === 'product' ? { ...l, product: v, price: v ? String(price(v)) : '' } : { ...l, [k]: v })) });

  const save = async (e) => {
    e.preventDefault(); setError('');
    if (form.lines.some(tooHigh)) { setError(t('priceTooHigh')); return; }
    const items = form.lines.filter((l) => l.product)
      .map((l) => ({ product: l.product, quantity: Number(l.quantity), price: linePrice(l) }));
    try {
      await api.post('/orders', { client: form.client, items, paid: Number(form.paid || 0) });
      setForm(null); load(); toast(t('saved'));
    } catch (err) { setError(errText(err)); }
  };

  return (
    <>
      <PageHead title={t('orders')} subtitle={t('ordersSub')}
        action={<button className="btn primary" onClick={() => { setError(''); setForm(newForm()); }}><Plus size={16} /> {t('newOrder')}</button>} />
      <div className="card">
        <ErrorBox msg={!form && error} />
        {orders.length === 0 ? <Empty text={t('noOrdersYet')} icon={ShoppingCart} /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('invoiceNo')}</th><th>{t('date')}</th><th>{t('client')}</th><th>{t('items')}</th><th>{t('total')}</th><th>{t('paid')}</th><th>{t('remaining')}</th><th></th></tr></thead>
              <tbody>
                {orders.map((o) => {
                  const rest = o.total - o.paid;
                  const cname = o.client?.name || t('deletedClient');
                  return (
                    <tr key={o._id}>
                      <td className="nowrap"><b>{o.invoiceNumber}</b></td>
                      <td className="nowrap">{fmtDate(o.createdAt)}</td>
                      <td><div className="name-cell"><strong>{cname}</strong></div></td>
                      <td className="muted">{o.items.map((i) => `${i.quantity}× ${name(i.product)}`).join(', ')}</td>
                      <td><b>{fmt(o.total)}</b></td>
                      <td>{fmt(o.paid)}</td>
                      <td><span className={'badge dot ' + (rest > 0 ? 'red' : 'green')}>{rest > 0 ? fmt(rest) : t('paidBadge')}</span></td>
                      <td>
                        <button
                          className="btn small"
                          title={t('downloadInvoice')}
                          onClick={() => downloadInvoice(o, { kind: 'sale', settings, products, clients })}
                          style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}
                        >
                          <FileDown size={14} />
                          <span>{t('downloadInvoice')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <Modal title={t('newOrder')} wide onClose={() => setForm(null)}>
          <form onSubmit={save} className="form-grid one">
            <Field label={t('client')}>
              <select required value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })}>
                <option value="">{t('selectClient')}</option>
                {clients.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </Field>

            <div className="lines">
              <div className="line line-head"><span className="lines-title">{t('productsLbl')}</span><span>{t('qty')}</span><span>{t('unitPrice')}</span><span className="line-total">{t('total')}</span><span /></div>
              {form.lines.map((l, i) => (
                <div className="line" key={i}>
                  <select required value={l.product} onChange={(e) => setLine(i, 'product', e.target.value)}>
                    <option value="">{t('selectProduct')}</option>
                    {products.map((p) => <option key={p._id} value={p._id}>{t('inStock', { name: p.name, n: p.stock })}</option>)}
                  </select>
                  <input type="number" min="1" aria-label={t('qty')} title={t('qty')} value={l.quantity} onChange={(e) => setLine(i, 'quantity', e.target.value)} />
                  <input type="number" min="0" step="0.001" required aria-label={t('unitPrice')} title={t('unitPrice')}
                    className={tooHigh(l) ? 'invalid' : undefined} value={l.price} disabled={!l.product}
                    onChange={(e) => setLine(i, 'price', e.target.value)} />
                  <span className="line-total">{fmt(linePrice(l) * Number(l.quantity || 0))}</span>
                  {form.lines.length > 1 ? (
                    <button type="button" className="icon-btn danger" onClick={() => setForm({ ...form, lines: form.lines.filter((_, x) => x !== i) })}><X size={16} /></button>
                  ) : <span />}
                  {tooHigh(l) ? <span className="line-note warn">{t('priceTooHigh')}</span>
                    : l.product && l.price !== '' && Number(l.price) !== price(l.product) && (
                    <span className="line-note">{t('catalogPrice')} {fmt(price(l.product))}
                      {Number(l.price) < price(l.product) && <> · {t('discount')} {fmt((price(l.product) - Number(l.price)) * Number(l.quantity || 0))}</>}
                    </span>
                  )}
                </div>
              ))}
              <button type="button" className="btn small" onClick={() => setForm({ ...form, lines: [...form.lines, { product: '', quantity: 1, price: '' }] })}>
                <Plus size={14} /> {t('addProduct')}
              </button>
            </div>

            {settings && amount > 0 && (
              <div className="muted small-note">
                {t('totalHT')} {fmt(tot.totalHT)} · {t('vat')} {settings.vatRate}% {fmt(tot.totalVAT)}
                {settings.stampDuty > 0 && <> · {t('stampDuty')} {fmt(settings.stampDuty)}</>}
              </div>
            )}
            <div className="totals"><span>{t('netToPay')}</span><strong>{fmt(amount > 0 ? tot.total : 0)}</strong></div>
            <Field label={t('amountPaidNow')}>
              <input type="number" min="0" step="0.001" value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} />
            </Field>
            <ErrorBox msg={error} />
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setForm(null)}>{t('cancel')}</button>
              <button className="btn primary">{t('saveOrder')}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

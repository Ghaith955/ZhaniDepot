import { useEffect, useMemo, useState } from 'react';
import { Search, FileText, FileDown, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, fmtDate, errText, useUrlFilters } from '../utils';
import { useUI } from '../components/UIProvider.jsx';
import { Modal, Field, PageHead, Empty, ErrorBox, Avatar } from '../components/ui.jsx';
import { downloadInvoice } from '../invoicePdf';

export default function Invoices() {
  const { t } = useTranslation();
  const { toast } = useUI();
  const [list, setList] = useState([]);
  const [settings, setSettings] = useState(null);
  const [kind, setKind] = useState('sale');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    Promise.all([api.get('/invoices'), api.get('/settings')])
      .then(([l, s]) => { setList(l); setSettings(s); })
      .catch((e) => setError(errText(e)));
  useEffect(() => { load(); }, []);
  useUrlFilters(setQ);

  const shown = useMemo(() => list.filter((i) => {
    if (i.kind !== kind) return false;
    const rest = i.total - i.paid;
    if (status === 'unpaid' && rest <= 0) return false;
    if (status === 'paid' && rest > 0) return false;
    const day = String(i.createdAt).slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    const s = q.trim().toLowerCase();
    return !s || [i.invoiceNumber, i.party, i.supplierRef].some((v) => v?.toLowerCase().includes(s));
  }), [list, kind, status, q, from, to]);

  const sum = (k) => shown.reduce((s, i) => s + (i[k] || 0), 0);
  const unpaid = shown.reduce((s, i) => s + Math.max(i.total - i.paid, 0), 0);

  const saveSettings = async (e) => {
    e.preventDefault(); setError('');
    try {
      const s = await api.put('/settings', {
        ...form, vatRate: Number(form.vatRate), stampDuty: Number(form.stampDuty)
      });
      setSettings(s); setForm(null); toast(t('saved'));
    } catch (err) { setError(errText(err)); }
  };
  const setCo = (k) => (e) => setForm({ ...form, company: { ...form.company, [k]: e.target.value } });

  return (
    <>
      <PageHead title={t('invoices')} subtitle={t('invoicesSub')}
        action={<button className="btn" disabled={!settings} onClick={() => { setError(''); setForm(structuredClone(settings)); }}>
          <Settings size={16} /> {t('invoiceSettings')}
        </button>} />

      {settings && !settings.company?.name && (
        <div className="card notice">
          {t('companyMissing')}{' '}
          <button className="link-btn" onClick={() => setForm(structuredClone(settings))}>{t('invoiceSettings')}</button>
        </div>
      )}

      <div className="card">
        <div className="toolbar">
          <div className="tabs">
            <button className={kind === 'sale' ? 'on' : ''} onClick={() => setKind('sale')}>{t('salesInvoices')}</button>
            <button className={kind === 'purchase' ? 'on' : ''} onClick={() => setKind('purchase')}>{t('supplierInvoices')}</button>
          </div>
          <div className="search"><Search size={16} /><input placeholder={t('searchInvoices')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="tabs">
            {['all', 'unpaid', 'paid'].map((s) => (
              <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
                {t(s === 'all' ? 'allFilter' : s === 'paid' ? 'paidBadge' : 'unpaidFilter')}
              </button>
            ))}
          </div>
          <div className="date-range">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title={t('fromDate')} />
            <span>→</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} title={t('toDate')} />
          </div>
        </div>

        <div className="inv-summary">
          <span>{t('invoicesCount', { n: shown.length })}</span>
          <span>{t('totalHT')}: <b>{fmt(sum('totalHT'))}</b></span>
          <span>{t('vat')}: <b>{fmt(sum('totalVAT'))}</b></span>
          <span>{t('netToPay')}: <b>{fmt(sum('total'))}</b></span>
          <span>{t('remaining')}: <b className={unpaid > 0 ? 'text-red' : ''}>{fmt(unpaid)}</b></span>
        </div>

        <ErrorBox msg={!form && error} />
        {shown.length === 0 ? <Empty text={t('noInvoices')} icon={FileText} /> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('invoiceNo')}</th><th>{t('date')}</th><th>{kind === 'sale' ? t('client') : t('supplier')}</th>
                  <th>{t('totalHT')}</th><th>{t('vat')}</th><th>{t('netToPay')}</th><th>{t('remaining')}</th><th />
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => {
                  const rest = i.total - i.paid;
                  const name = i.party || t('deletedClient');
                  return (
                    <tr key={i._id}>
                      <td className="nowrap"><b>{i.invoiceNumber}</b>{i.supplierRef && <small className="muted block">{t('supplierRef')}: {i.supplierRef}</small>}</td>
                      <td className="nowrap">{fmtDate(i.createdAt)}</td>
                      <td><div className="name-cell"><Avatar name={name} size={32} /><strong>{name}</strong></div></td>
                      <td>{fmt(i.totalHT)}</td>
                      <td className="muted">{fmt(i.totalVAT)}</td>
                      <td><b>{fmt(i.total)}</b></td>
                      <td><span className={'badge dot ' + (rest > 0 ? 'red' : 'green')}>{rest > 0 ? fmt(rest) : t('paidBadge')}</span></td>
                      <td>
                        <button className="btn small nowrap" title={t('downloadInvoice')} onClick={() => downloadInvoice(i, { settings })}>
                          <FileDown size={14} /> PDF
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
        <Modal title={t('invoiceSettings')} wide onClose={() => setForm(null)}>
          <form onSubmit={saveSettings} className="form-grid">
            <div className="full lines-title">{t('companyInfo')}</div>
            <Field label={t('companyName')}><input autoFocus value={form.company.name} onChange={setCo('name')} /></Field>
            <Field label={t('phone')}><input value={form.company.phone} onChange={setCo('phone')} /></Field>
            <div className="full"><Field label={t('address')}><input value={form.company.address} onChange={setCo('address')} /></Field></div>
            <Field label={t('email')}><input type="email" value={form.company.email} onChange={setCo('email')} /></Field>
            <Field label={t('taxId')}><input value={form.company.taxId} onChange={setCo('taxId')} /></Field>
            <Field label={t('tradeRegister')}><input value={form.company.tradeRegister} onChange={setCo('tradeRegister')} /></Field>

            <div className="full lines-title">{t('taxes')}</div>
            <Field label={t('vatRate')}><input type="number" min="0" max="100" step="0.01" required value={form.vatRate} onChange={(e) => setForm({ ...form, vatRate: e.target.value })} /></Field>
            <Field label={t('stampDutyDT')}><input type="number" min="0" step="0.001" required value={form.stampDuty} onChange={(e) => setForm({ ...form, stampDuty: e.target.value })} /></Field>
            <div className="full">
              <Field label={t('pricesAre')}>
                <select value={form.pricesIncludeVat ? 'ttc' : 'ht'} onChange={(e) => setForm({ ...form, pricesIncludeVat: e.target.value === 'ttc' })}>
                  <option value="ttc">{t('pricesTTC')}</option>
                  <option value="ht">{t('pricesHT')}</option>
                </select>
              </Field>
            </div>
            <p className="full muted small-note">{t('settingsNote')}</p>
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

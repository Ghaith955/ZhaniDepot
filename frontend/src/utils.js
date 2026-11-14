import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import i18n, { LANGS } from './i18n';

export const localeOf = () => LANGS.find((l) => l.code === i18n.language)?.locale || 'en-GB';

export const fmt = (n = 0) =>
  Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) +
  ' ' + (i18n.language === 'ar' ? 'د.ت' : 'DT');

export const fmtDate = (d) =>
  new Date(d).toLocaleDateString(localeOf(), { day: '2-digit', month: 'short', year: 'numeric' });

// "2 hours ago" in the current language
export const relTime = (d) => {
  const rtf = new Intl.RelativeTimeFormat(localeOf(), { numeric: 'auto' });
  const diff = (new Date(d) - Date.now()) / 1000;
  const a = Math.abs(diff);
  if (a < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
};

// Turns backend/network errors into text in the current language
export const errText = (e) => {
  if (e.message === 'server_error') return i18n.t('serverError');
  if (e.message === 'Wrong username or password') return i18n.t('wrongLogin');
  return e.message;
};

// Opens the "new" modal when the page is reached with ?new=1 (sidebar quick actions)
export function useNewParam(open) {
  const [sp, setSp] = useSearchParams();
  useEffect(() => {
    if (sp.get('new')) {
      open();
      setSp({}, { replace: true });
    }
  }, [sp]);
}

// Search text / filters coming from the top search bar or the bell (?q=...&low=1)
export function useUrlFilters(setQ, setLow) {
  const [sp] = useSearchParams();
  useEffect(() => {
    const q = sp.get('q');
    if (q !== null) setQ(q);
    if (setLow) setLow(sp.get('low') === '1');
  }, [sp]);
}

// Same rule as the backend (lib/invoice.js): amount = sum of entered prices × quantities
export function invoiceTotals(amount, s) {
  if (!s) return { totalHT: amount, totalVAT: 0, totalTTC: amount, total: amount };
  const r = s.vatRate / 100;
  const ht = s.pricesIncludeVat ? amount / (1 + r) : amount;
  const ttc = s.pricesIncludeVat ? amount : amount * (1 + r);
  return { totalHT: ht, totalVAT: ttc - ht, totalTTC: ttc, total: ttc + (s.stampDuty || 0) };
}

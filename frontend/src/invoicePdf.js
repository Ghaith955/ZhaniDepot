import { jsPDF } from "jspdf";
import i18n from "./i18n";
import { LOGO_MONO_PNG } from "./logoMono";

// jsPDF's built-in font cannot draw Arabic letters, so Arabic users get the PDF in French.
const pdfLang = () => (i18n.language === "ar" ? "fr" : i18n.language);

// Dinar amounts: 3 decimals (millimes), space as thousands separator, e.g. "1 234.500 DT"
const money = (n = 0) => {
  const [int, dec] = Math.abs(Number(n)).toFixed(3).split(".");
  return (n < 0 ? "-" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "." + dec + " DT";
};

const fmtDate = (d) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });

// ── amount in French words: 48.6 -> "Quarante-huit dinars et six cents millimes" ──
const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze",
  "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

function below100(n, plural = true) {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10), u = n % 10;
  if (t === 7 || t === 9) return TENS[t] + (t === 7 && u === 1 ? " et " : "-") + UNITS[10 + u];
  if (u === 0) return TENS[t] + (t === 8 && plural ? "s" : "");
  return TENS[t] + (u === 1 && t !== 8 ? " et un" : "-" + UNITS[u]);
}
function below1000(n, plural = true) {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r ? below100(r, plural) : "";
  if (h === 0) return rest;
  const hundreds = h === 1 ? "cent" : UNITS[h] + " cent" + (!r && plural ? "s" : "");
  return rest ? hundreds + " " + rest : hundreds;
}
function frenchWords(n) {
  if (n === 0) return "zéro";
  const m = Math.floor(n / 1e6), k = Math.floor((n % 1e6) / 1000), r = n % 1000;
  const parts = [];
  if (m) parts.push(below1000(m) + (m > 1 ? " millions" : " million"));
  if (k) parts.push(k === 1 ? "mille" : below1000(k, false) + " mille");
  if (r) parts.push(below1000(r));
  return parts.join(" ");
}
export function amountInFrenchWords(amount) {
  const millimesTotal = Math.round(Math.abs(Number(amount) || 0) * 1000);
  const dinars = Math.floor(millimesTotal / 1000), millimes = millimesTotal % 1000;
  // "un million de dinars", but "un million deux cents dinars"
  const de = dinars >= 1e6 && dinars % 1e6 === 0 ? " de" : "";
  let s = frenchWords(dinars) + de + (dinars > 1 ? " dinars" : " dinar");
  if (millimes) s += " et " + frenchWords(millimes) + (millimes > 1 ? " millimes" : " millime");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const BLACK = [0, 0, 0];
const GREY = [95, 95, 95];
const HEAD_FILL = [232, 235, 239];

// numbers inside the table and boxes: "1 234.500" (the currency is in the column titles)
const amount = (n = 0) => money(n).replace(" DT", "");

/**
 * A4 invoice laid out like a classic Tunisian pre-printed form: company box and "FACTURE" box on top,
 * client box, ruled line table, then Dette / T.TVA / Timbre / Total HT / TTC and Net à payer / Acompte / Reste.
 * inv: an order (sale) or a purchase (supplier invoice), with invoiceNumber and tax snapshot.
 * opts.kind: 'sale' | 'purchase' (defaults to inv.kind, then 'sale')
 * opts.settings: company settings (name, address, taxId ...)
 * opts.products / opts.clients: lists used when items/client are ids rather than populated objects
 * Returns the jsPDF document (downloadInvoice saves it).
 */
export function buildInvoice(inv, { kind = inv.kind || "sale", settings = {}, products = [], clients = [] } = {}) {
  const lang = pdfLang();
  const t = i18n.getFixedT(lang);
  const isSale = kind === "sale";
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const PW = 210, PH = 297, ML = 12, MR = 12, CW = PW - ML - MR;

  const font = (size, style = "normal", color = BLACK) => {
    doc.setFontSize(size); doc.setFont("helvetica", style); doc.setTextColor(...color);
  };
  const stroke = (lw = 0.3) => { doc.setDrawColor(...BLACK); doc.setLineWidth(lw); };
  const box = (x, y, w, h, fill) => {
    stroke();
    if (fill) { doc.setFillColor(...fill); doc.roundedRect(x, y, w, h, 2, 2, "FD"); } else doc.roundedRect(x, y, w, h, 2, 2);
  };
  const fit = (text, maxW) => {
    let s = String(text ?? "");
    if (doc.getTextWidth(s) <= maxW) return s;
    while (doc.getTextWidth(s + "...") > maxW && s.length > 1) s = s.slice(0, -1);
    return s + "...";
  };

  const co = settings.company || {};
  const companyName = co.name || "Zhani Eaux";
  const number = inv.invoiceNumber || String(inv._id).slice(-8).toUpperCase();
  const dateStr = fmtDate(inv.createdAt);

  // Tax snapshot stored on the invoice (fallbacks keep very old records printable)
  const rate = Number(inv.vatRate ?? settings.vatRate ?? 0);
  const inclusive = inv.pricesIncludeVat ?? true;
  const stamp = inv.stampDuty || 0;
  const toHT = (p) => (inclusive ? p / (1 + rate / 100) : p);
  const totalTTC = inv.totalTTC ?? (inv.total - stamp);
  const totalHT = inv.totalHT ?? toHT(totalTTC);
  const totalVAT = inv.totalVAT ?? (totalTTC - totalHT);
  const rest = (inv.total || 0) - (inv.paid || 0);

  // Party (client for a sale, supplier for a purchase)
  let party;
  if (isSale) {
    const c = typeof inv.client === "object" && inv.client ? inv.client : {};
    const full = clients.find((x) => x._id === (c._id || inv.client)) || {};
    party = { ...full, ...c };
    party.name = party.name || t("deletedClient");
  } else {
    party = { name: inv.supplier };
  }
  const code = (prefix, id) => (id && /^\d+$/.test(String(id)) ? prefix + String(id).padStart(4, "0") : "");
  const productOf = (item) => item.product?._id ? item.product : products.find((p) => p._id === item.product) || {};
  const productName = (item) => item.product?.name || productOf(item).name || "---";
  const productId = (item) => item.product?._id || item.product;

  // ── COMPANY BOX (top left) ────────────────────────────────────────
  const cbx = ML, cby = 10, cbw = 92, cbh = 42;
  box(cbx, cby, cbw, cbh);
  const LOGO = 17;
  doc.addImage(LOGO_MONO_PNG, "PNG", cbx + 4, cby + 4, LOGO, LOGO);
  font(13, "bold");
  doc.text(doc.splitTextToSize(companyName.toUpperCase(), cbw - LOGO - 12).slice(0, 2), cbx + LOGO + 8, cby + 11);
  const coRows = [
    [t("taxIdShort"), co.taxId], [t("tradeRegisterShort"), co.tradeRegister],
    [t("phone"), co.phone], [t("address"), co.address]
  ].filter(([, v]) => v);
  coRows.slice(0, 4).forEach(([k, v], i) => {
    const yy = cby + 26 + i * 4.2;
    font(8, "normal", GREY); doc.text(`${k} :`, cbx + 4, yy);
    font(8.5, "normal"); doc.text(fit(v, cbw - 32), cbx + 28, yy);
  });

  // ── TITLE BOX + number/date (top right) ───────────────────────────
  const rx = 112, rw = PW - MR - rx;
  box(rx + 10, 10, rw - 20, 11);
  const title = (isSale ? t("invoice") : t("supplierInvoiceTitle")).toUpperCase();
  font(15, "bold");
  if (doc.getTextWidth(title) > rw - 26) font(11, "bold");      // "FACTURE FOURNISSEUR" must fit the box
  doc.text(title, rx + rw / 2, 17.6, { align: "center" });
  font(9.5, "normal");
  doc.text(`${t("invoiceNo")} :`, rx + 2, 28);
  font(9.5, "bold"); doc.text(number, rx + 26, 28);
  font(9.5, "normal");
  doc.text(`${t("invoiceDate")} :`, rx + 2, 33.5); doc.text(dateStr, rx + 26, 33.5);

  // ── CLIENT / SUPPLIER BOX ─────────────────────────────────────────
  const pby = 42, pbh = 32;
  box(rx, pby, rw, pbh);
  font(12, "bold");
  doc.text(fit(String(party.name).toUpperCase(), rw - 8), rx + rw / 2, pby + 7.5, { align: "center" });
  const partyRows = isSale
    ? [[t("clientNo"), code("CL", party._id)], [t("cinMf"), party.taxId], [t("phone"), party.phone], [t("address"), party.address]]
    : [[t("supplierRef"), inv.supplierRef]];
  partyRows.forEach(([k, v], i) => {
    const yy = pby + 14 + i * 4.6;
    font(8.5, "normal", GREY); doc.text(`${k} :`, rx + 4, yy);
    font(9, "normal"); doc.text(fit(v || "", rw - 36), rx + rw / 2 + 12, yy, { align: "center" });
  });

  // ── LINE TABLE ────────────────────────────────────────────────────
  const cols = [
    { label: t("reference"), w: 0.10, align: "left" },
    { label: t("designation"), w: 0.33, align: "left" },
    { label: t("vat"), w: 0.07, align: "center" },
    { label: t("qtyShort"), w: 0.09, align: "center" },
    { label: `${t("unitPriceShort")} HT`, w: 0.14, align: "right" },
    { label: t("totalHT"), w: 0.15, align: "right" },
    { label: t("priceDiscount"), w: 0.12, align: "right" }
  ];
  let cx = ML;
  for (const c of cols) { c.w *= CW; c.x = cx; cx += c.w; }
  const cell = (c, text, yy) => {
    const tx = c.align === "left" ? c.x + 2 : c.align === "center" ? c.x + c.w / 2 : c.x + c.w - 2;
    doc.text(String(text), tx, yy, { align: c.align });
  };
  const TOP = 82, HEAD = 9, ROW = 6;
  const LIMIT = PH - 20;                         // lowest the table may reach before continuing on a new page
  let top = TOP;                                 // later pages: the table starts near the top
  const frame = (top, bottom) => {
    stroke();
    doc.rect(ML, top, CW, bottom - top);
    cols.slice(1).forEach((c) => doc.line(c.x, top, c.x, bottom));
  };
  const tableHead = (y) => {
    stroke(); doc.setFillColor(...HEAD_FILL); doc.rect(ML, y, CW, HEAD, "FD");
    font(8.5, "bold");
    cols.forEach((c) => cell({ ...c, align: c.align === "left" ? "left" : "center", x: c.x, w: c.w }, c.label, y + 5.8));
    return y + HEAD;
  };

  let y = tableHead(top);
  y += 3;
  inv.items.forEach((item) => {
    if (y + ROW > LIMIT - 2) {                  // page full: close this grid, continue on a new page
      frame(top, LIMIT);
      doc.addPage(); top = 15; y = tableHead(top) + 3;
    }
    const qty = item.quantity || 0;
    const charged = isSale ? item.price || 0 : item.unitCost || 0;
    const list = isSale ? item.listPrice ?? charged : charged;
    const unitHT = toHT(charged);
    const discount = (list - charged) * qty;
    font(9, "normal");
    cell(cols[0], code("P", productId(item)), y + 4);
    cell(cols[1], fit(productName(item), cols[1].w - 4), y + 4);
    cell(cols[2], `${rate}%`, y + 4);
    cell(cols[3], qty, y + 4);
    cell(cols[4], amount(unitHT), y + 4);
    cell(cols[5], amount(unitHT * qty), y + 4);
    if (discount > 0.0005) cell(cols[6], amount(toHT(discount)), y + 4);
    y += ROW;
  });
  const end = y + 2;                             // the table is only as tall as its lines
  frame(top, end);

  // ── BOTTOM LEFT: Dette | T.TVA | Timbre | Total HT | TTC ──────────
  const bw = 112, bh = 19;
  let by = end + 6;
  if (by + 45 > PH - 12) { doc.addPage(); by = 20; }   // no room left for the totals: next page
  const debt = isSale && inv.previousBalance != null ? amount(inv.previousBalance) : "-";
  const sums = [[t("previousDebt"), debt], [t("totalVatShort"), amount(totalVAT)], [t("stampDuty"), amount(stamp)],
    [t("totalHT"), amount(totalHT)], [t("totalTTC"), amount(totalTTC)]];
  box(ML, by, bw, bh);
  const sw = bw / sums.length;
  stroke(); doc.line(ML, by + 8, ML + bw, by + 8);
  sums.forEach(([k, v], i) => {
    const sx = ML + i * sw;
    if (i) doc.line(sx, by, sx, by + bh);
    font(8, "bold"); doc.text(fit(k, sw - 2), sx + sw / 2, by + 5.4, { align: "center" });
    font(9, "normal"); doc.text(fit(v, sw - 2), sx + sw / 2, by + 14.2, { align: "center" });
  });

  // ── BOTTOM RIGHT: Net à payer / Acompte / Reste ────────────────────
  const nx = ML + bw + 6, nw = PW - MR - nx, nh = 7.5;
  const pay = [[t("netToPay"), money(inv.total)], [t("downPayment"), money(inv.paid || 0)], [t("remainder"), money(Math.max(rest, 0))]];
  box(nx, by, nw, nh * 3, null);
  pay.forEach(([k, v], i) => {
    const yy = by + i * nh;
    if (i) { stroke(); doc.line(nx, yy, nx + nw, yy); }
    font(9, "bold"); doc.text(`${k} :`, nx + 2.5, yy + 5.1);
    font(9.5, i === 0 ? "bold" : "normal"); doc.text(v, nx + nw - 2.5, yy + 5.1, { align: "right" });
  });
  stroke(); doc.line(nx + nw * 0.45, by, nx + nw * 0.45, by + nh * 3);

  // amount in words (French)
  if (lang === "fr") {
    const wy = by + bh + 8;
    font(8.5, "normal");
    doc.text(isSale ? "Arrêtée la présente facture à la somme de :" : "Montant total de la facture :", ML, wy);
    font(9, "bold");
    doc.text(doc.splitTextToSize(amountInFrenchWords(inv.total) + ".", CW).slice(0, 2), ML, wy + 4.6);
  }

  // ── FOOTER (every page) ───────────────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const fy = PH - 7;
    font(7.5, "normal", GREY);
    doc.text([companyName, co.taxId && `${t("taxIdShort")} ${co.taxId}`].filter(Boolean).join("  ·  "), ML, fy);
    if (isSale && p === pages) doc.text(t("thankYou"), PW / 2, fy, { align: "center" });
    doc.text(`${number}  ·  ${p}/${pages}`, PW - MR, fy, { align: "right" });
  }
  doc.__fileName = `${isSale ? "facture" : "facture-fournisseur"}-${number}-${String(party.name).replace(/[^\p{L}\p{N}_-]+/gu, "_")}.pdf`;
  return doc;
}

export function downloadInvoice(inv, opts = {}) {
  const doc = buildInvoice(inv, opts);
  doc.save(doc.__fileName);
}

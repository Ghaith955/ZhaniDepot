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
const GREY = [90, 90, 90];
const WHITE = [255, 255, 255];

/**
 * Black & white A4 invoice with the logo top-left.
 * inv: an order (sale) or a purchase (supplier invoice), with invoiceNumber and tax snapshot.
 * opts.kind: 'sale' | 'purchase' (defaults to inv.kind, then 'sale')
 * opts.settings: company settings (name, address, taxId ...)
 * opts.products / opts.clients: lists used when items/client are ids rather than populated objects
 */
export function downloadInvoice(inv, { kind = inv.kind || "sale", settings = {}, products = [], clients = [] } = {}) {
  const lang = pdfLang();
  const t = i18n.getFixedT(lang);
  const isSale = kind === "sale";
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const PW = 210, PH = 297, ML = 15, MR = 15, CW = PW - ML - MR;

  const font = (size, style = "normal", color = BLACK) => {
    doc.setFontSize(size); doc.setFont("helvetica", style); doc.setTextColor(...color);
  };
  const stroke = (lw = 0.25) => { doc.setDrawColor(...BLACK); doc.setLineWidth(lw); };
  const rect = (x, y, w, h, fill = false) => {
    stroke();
    if (fill) { doc.setFillColor(...BLACK); doc.rect(x, y, w, h, "FD"); } else doc.rect(x, y, w, h);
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
  const rate = inv.vatRate ?? settings.vatRate ?? 0;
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
  const productName = (item) =>
    item.product?.name || products.find((p) => p._id === (item.product?._id || item.product))?.name || "---";

  // ── HEADER: logo top-left, company details beside it, title top-right ──
  const LOGO = 24;
  doc.addImage(LOGO_MONO_PNG, "PNG", ML, 12, LOGO, LOGO);
  const cx = ML + LOGO + 5;
  font(15, "bold");
  doc.text(fit(companyName.toUpperCase(), 95), cx, 18);
  font(8.5, "normal", GREY);
  const coLines = [
    co.address,
    [co.phone && `${t("phone")} : ${co.phone}`, co.email].filter(Boolean).join("   "),
    [co.taxId && `${t("taxIdShort")} : ${co.taxId}`, co.tradeRegister && `${t("tradeRegisterShort")} : ${co.tradeRegister}`]
      .filter(Boolean).join("   ")
  ].filter(Boolean);
  coLines.forEach((l, i) => doc.text(fit(l, 100), cx, 23.5 + i * 4.3));

  font(isSale ? 22 : 15, "bold");
  doc.text(isSale ? t("invoice") : t("supplierInvoiceTitle"), PW - MR, 19, { align: "right" });
  font(9.5, "normal");
  doc.text(`${t("invoiceNo")} : `, PW - MR - doc.getTextWidth(number) - 1, 26, { align: "right" });
  font(9.5, "bold");
  doc.text(number, PW - MR, 26, { align: "right" });
  font(9.5, "normal");
  doc.text(`${t("invoiceDate")} : ${dateStr}`, PW - MR, 31, { align: "right" });
  if (!isSale && inv.supplierRef) doc.text(`${t("supplierRef")} : ${inv.supplierRef}`, PW - MR, 36, { align: "right" });

  stroke(0.6);
  doc.line(ML, 41, PW - MR, 41);

  // ── PARTY BOX (right) ─────────────────────────────────────────────
  const partyLines = [party.address, party.phone && `${t("phone")} : ${party.phone}`,
    party.taxId && `${t("taxIdShort")} : ${party.taxId}`].filter(Boolean);
  const bw = 88, bx = PW - MR - bw, by = 47, bh = 15 + partyLines.length * 4.6;
  rect(bx, by, bw, bh);
  font(7.5, "bold", GREY);
  doc.text((isSale ? t("billTo") : t("supplier")).toUpperCase(), bx + 4, by + 5.5);
  font(11.5, "bold");
  doc.text(fit(party.name, bw - 8), bx + 4, by + 11.5);
  font(9, "normal");
  partyLines.forEach((l, i) => doc.text(fit(l, bw - 8), bx + 4, by + 16.5 + i * 4.6));

  let y = by + bh + 10;

  // ── TABLE ─────────────────────────────────────────────────────────
  const cols = [
    { key: "desc", label: t("description"), w: CW * 0.46, align: "left" },
    { key: "qty", label: t("qty"), w: CW * 0.12, align: "center" },
    { key: "price", label: t("unitPriceHT"), w: CW * 0.21, align: "right" },
    { key: "sub", label: t("totalHT"), w: CW * 0.21, align: "right" }
  ];
  let x = ML;
  for (const c of cols) { c.x = x; x += c.w; }
  const cellText = (c, text, yy) => {
    const tx = c.align === "left" ? c.x + 2.5 : c.align === "center" ? c.x + c.w / 2 : c.x + c.w - 2.5;
    doc.text(text, tx, yy, { align: c.align });
  };
  const ROW = 8;
  const tableHead = () => {
    rect(ML, y, CW, ROW, true);
    font(8.5, "bold", WHITE);
    cols.forEach((c) => cellText(c, c.label, y + 5.4));
    y += ROW;
  };
  const verticals = (top, bottom) => {
    stroke();
    cols.slice(1).forEach((c) => doc.line(c.x, top, c.x, bottom));
    doc.line(ML, top, ML, bottom);
    doc.line(ML + CW, top, ML + CW, bottom);
  };

  tableHead();
  let bodyTop = y;
  inv.items.forEach((item) => {
    if (y > PH - 45) {                       // new page: close the grid and repeat the header
      verticals(bodyTop, y); doc.line(ML, y, ML + CW, y);
      doc.addPage(); y = 20; tableHead(); bodyTop = y;
    }
    const qty = item.quantity || 0;
    const unitHT = toHT(isSale ? item.price || 0 : item.unitCost || 0);
    font(9, "normal");
    cellText(cols[0], fit(productName(item), cols[0].w - 5), y + 5.4);
    cellText(cols[1], `${qty} ${t("pack")}`, y + 5.4);
    cellText(cols[2], money(unitHT), y + 5.4);
    cellText(cols[3], money(unitHT * qty), y + 5.4);
    y += ROW;
    stroke(0.1); doc.setDrawColor(170, 170, 170); doc.line(ML, y, ML + CW, y);
  });
  // a few empty lines keep short invoices looking like a printed form
  const minRows = 6 - inv.items.length;
  for (let i = 0; i < minRows && y < PH - 110; i++) y += ROW;
  verticals(bodyTop, y);
  stroke(); doc.line(ML, y, ML + CW, y);
  y += 7;

  // ── TOTALS (right) + amount in words (left) ───────────────────────
  if (y > PH - 75) { doc.addPage(); y = 20; }
  const tw = 80, tx = PW - MR - tw, TR = 7.5;
  const rows = [
    [t("totalHT"), money(totalHT)],
    ...(Number(rate) > 0 ? [[`${t("vat")} ${rate}%`, money(totalVAT)], [t("totalTTC"), money(totalTTC)]] : []),
    ...(stamp > 0 ? [[t("stampDuty"), money(stamp)]] : [])
  ];
  const ty0 = y;
  rows.forEach(([label, value]) => {
    rect(tx, y, tw, TR);
    font(9, "normal");
    doc.text(label, tx + 3, y + 5.1);
    doc.text(value, tx + tw - 3, y + 5.1, { align: "right" });
    y += TR;
  });
  rect(tx, y, tw, TR + 1.5, true);
  font(10.5, "bold", WHITE);
  doc.text(t("netToPay").toUpperCase(), tx + 3, y + 6);
  doc.text(money(inv.total), tx + tw - 3, y + 6, { align: "right" });
  y += TR + 1.5 + 6;
  font(9, "normal");
  doc.text(t("amountPaid"), tx + 3, y);
  doc.text(money(inv.paid || 0), tx + tw - 3, y, { align: "right" });
  y += 5.5;
  font(9, "bold");
  doc.text(t("balanceDue"), tx + 3, y);
  doc.text(money(Math.max(rest, 0)), tx + tw - 3, y, { align: "right" });

  // left column: amount in words (French invoices) and stamp/signature area
  const lw = tx - ML - 8;
  let ly = ty0 + 3;
  if (lang === "fr") {
    font(8.5, "normal");
    doc.text(isSale ? "Arrêtée la présente facture à la somme de :" : "Montant total de la facture :", ML, ly);
    font(9, "bold");
    const words = doc.splitTextToSize(amountInFrenchWords(inv.total) + ".", lw);
    doc.text(words, ML, ly + 5);
    ly += 5 + words.length * 4.4 + 6;
  }
  if (isSale) {
    const sh = 28;
    rect(ML, ly, lw, sh);
    font(8, "normal", GREY);
    doc.text(t("stampSignature"), ML + 3, ly + 5);
  }

  // ── FOOTER (every page) ───────────────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const fy = PH - 14;
    stroke(0.25);
    doc.line(ML, fy - 4, PW - MR, fy - 4);
    font(7.5, "normal", GREY);
    const left = [companyName, co.taxId && `${t("taxIdShort")} ${co.taxId}`].filter(Boolean).join("  ·  ");
    doc.text(left, ML, fy);
    if (isSale && p === pages) doc.text(t("thankYou"), PW / 2, fy, { align: "center" });
    doc.text(`${number}  ·  ${p}/${pages}`, PW - MR, fy, { align: "right" });
  }

  const safe = (s) => String(s).replace(/[^\p{L}\p{N}_-]+/gu, "_");
  doc.save(`${isSale ? "facture" : "facture-fournisseur"}-${number}-${safe(party.name)}.pdf`);
}

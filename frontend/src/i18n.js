import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import fr from './locales/fr.json';
import ar from './locales/ar.json';

export const LANGS = [
  { code: 'en', label: 'English', dir: 'ltr', locale: 'en-GB' },
  { code: 'fr', label: 'Français', dir: 'ltr', locale: 'fr-FR' },
  { code: 'ar', label: 'العربية', dir: 'rtl', locale: 'ar-TN-u-nu-latn' }
];

const saved = localStorage.getItem('lang');
const initial = LANGS.some((l) => l.code === saved) ? saved : 'en';

function applyLang(code) {
  const l = LANGS.find((x) => x.code === code) || LANGS[0];
  document.documentElement.lang = l.code;
  document.documentElement.dir = l.dir;
  document.title = l.code === 'ar' ? 'زهاني للمياه' : 'Zhani Eaux';
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
});

applyLang(initial);
i18n.on('languageChanged', (code) => {
  localStorage.setItem('lang', code);
  applyLang(code);
});

export default i18n;

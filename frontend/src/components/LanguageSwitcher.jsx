import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LANGS } from '../i18n';

export default function LanguageSwitcher() {
  const { i18n } = useTranslation();
  return (
    <div className="lang-switch">
      <Globe size={16} />
      <select value={i18n.language} onChange={(e) => i18n.changeLanguage(e.target.value)}>
        {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
    </div>
  );
}

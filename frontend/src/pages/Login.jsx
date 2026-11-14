import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sun, Moon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api, setToken } from '../api';
import { errText } from '../utils';
import { useTheme } from '../theme.jsx';
import { ErrorBox } from '../components/ui.jsx';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';

export default function Login() {
  const { t } = useTranslation();
  const { theme, toggle } = useTheme();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { token } = await api.post('/auth/login', form);
      setToken(token);
      navigate('/');
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-lang">
        <LanguageSwitcher />
        <button className="icon-btn" onClick={toggle} title={t('toggleTheme')}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
      </div>
      <div className="login-art">
        <div className="bubbles"><i /><i /><i /><i /><i /></div>
        <div className="brand big"><img className="brand-logo" src="/logo.svg" alt="" /> <span>ZHANI DEPOT</span></div>
        <h2>{t('loginTagline')}</h2>
        <p>{t('loginSub')}</p>
        <svg className="waves" viewBox="0 0 1200 120" preserveAspectRatio="none">
          <path className="w1" d="M0,60 C150,100 350,0 600,50 C850,100 1050,10 1200,60 L1200,120 L0,120 Z" />
          <path className="w2" d="M0,80 C200,30 400,110 600,70 C800,30 1000,100 1200,70 L1200,120 L0,120 Z" />
        </svg>
      </div>
      <form className="login-card" onSubmit={submit}>
        <h1>{t('welcomeBack')}</h1>
        <p className="muted">{t('signInSub')}</p>
        <ErrorBox msg={error} />
        <label className="field"><span>{t('username')}</span>
          <input value={form.username} autoFocus required
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </label>
        <label className="field"><span>{t('password')}</span>
          <input type="password" value={form.password} required
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        <button className="btn primary full" disabled={busy}>{busy ? t('signingIn') : t('signIn')}</button>
      </form>
    </div>
  );
}

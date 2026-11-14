import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Package, Users, ShoppingCart, Truck, FileText, LogOut, Plus,
  UserPlus, PackagePlus, Lock, Sun, Moon, Bell, Menu, PanelLeftClose
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api, setToken } from '../api';
import { useTheme } from '../theme.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import GlobalSearch from './GlobalSearch.jsx';

const nav = [
  { to: '/', key: 'dashboard', icon: LayoutDashboard, end: true },
  { to: '/products', key: 'products', icon: Package },
  { to: '/clients', key: 'clients', icon: Users },
  { to: '/orders', key: 'orders', icon: ShoppingCart },
  { to: '/purchases', key: 'purchases', icon: Truck },
  { to: '/invoices', key: 'invoices', icon: FileText }
];

const quick = [
  { to: '/orders?new=1', key: 'newOrder', icon: ShoppingCart },
  { to: '/purchases?new=1', key: 'newPurchase', icon: Truck },
  { to: '/clients?new=1', key: 'addClient', icon: UserPlus },
  { to: '/products?new=1', key: 'addProduct', icon: PackagePlus }
];

export default function Layout() {
  const { t } = useTranslation();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('collapsed') === '1');
  const [mobile, setMobile] = useState(false);
  const [low, setLow] = useState(0);

  useEffect(() => { localStorage.setItem('collapsed', collapsed ? '1' : '0'); }, [collapsed]);
  useEffect(() => { setMobile(false); }, [location.pathname]);
  useEffect(() => {
    api.get('/products/low-stock/list').then((l) => setLow(l.length)).catch(() => {});
  }, [location.pathname]);

  const logout = () => { setToken(null); navigate('/login'); };

  return (
    <div className={'app' + (collapsed ? ' collapsed' : '')}>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
      <aside className={'sidebar' + (mobile ? ' open' : '')}>
        <div className="brand">
          <img className="brand-logo" src="/logo.svg" alt="" />
          <span className="lbl">ZHANI DEPOT</span>
        </div>

        <nav>
          {nav.map(({ to, key, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-item" title={t(key)}>
              <Icon size={19} /> <span className="lbl">{t(key)}</span>
            </NavLink>
          ))}
        </nav>

        <div className="quick">
          <div className="quick-title">{t('quickActions')} <Plus size={14} /></div>
          {quick.map(({ to, key, icon: Icon }) => (
            <Link key={to} to={to} className="quick-item"><Icon size={15} /> <span>{t(key)}</span></Link>
          ))}
        </div>

        <div className="promo">
          <Lock size={18} />
          <strong>{t('privateLocal')}</strong>
          <p>{t('privateText')}</p>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMobile(true)} title={t('menu')}><Menu size={20} /></button>
          <button className="icon-btn collapse-btn" onClick={() => setCollapsed(!collapsed)} title={t('collapse')}><PanelLeftClose size={19} /></button>
          <GlobalSearch />
          <div className="top-right">
            <LanguageSwitcher />
            <button className="icon-btn" onClick={toggle} title={t('toggleTheme')}>
              {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <Link to="/products?low=1" className="icon-btn bell" title={t('lowBell', { n: low })}>
              <Bell size={19} />
              {low > 0 && <span className="bell-badge">{low}</span>}
            </Link>
            <Link to="/orders?new=1" className="round-btn" title={t('newOrder')}><Plus size={18} /></Link>
            <div className="user">
              <div className="avatar">{t('owner')[0]}</div>
              <div className="user-txt"><strong>{t('owner')}</strong><small>{t('depotManager')}</small></div>
            </div>
            <button className="icon-btn" onClick={logout} title={t('logout')}><LogOut size={18} /></button>
          </div>
        </header>
        <main className="content" key={location.pathname}><Outlet /></main>
      </div>
    </div>
  );
}

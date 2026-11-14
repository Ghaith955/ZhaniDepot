import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import {
  Wallet, TrendingUp, ShoppingBag, ArrowUpRight, ArrowDownRight, Droplets, CupSoda,
  ShoppingCart, Truck, Banknote, Users as Users2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, localeOf, relTime, errText } from '../utils';
import { useTheme } from '../theme.jsx';
import { Empty, Avatar } from '../components/ui.jsx';
import CountUp from '../components/CountUp.jsx';

const DAY = 86400000;
const sod = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const pct = (a, b) => (b > 0 ? ((a - b) / b) * 100 : null);
const profitOf = (o) => o.items.reduce((s, i) => s + (i.price - i.cost) * i.quantity, 0);
const sumBy = (arr, f) => arr.reduce((s, o) => s + f(o), 0);

function Trend({ p, label }) {
  if (p === null) return <em className="trend flat">—</em>;
  const up = p >= 0;
  return (
    <em className={'trend ' + (up ? 'up' : 'down')}>
      {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
      {Math.abs(p).toFixed(1)}% <span>{label}</span>
    </em>
  );
}

function Stat({ icon: Icon, color, label, value, p, pLabel }) {
  return (
    <div className="card stat lift">
      <div className={'stat-icon ' + color}><Icon size={24} /></div>
      <div className="stat-body">
        <small>{label}</small>
        <strong><CountUp value={value} format={fmt} /></strong>
        <Trend p={p} label={pLabel} />
      </div>
    </div>
  );
}

function Ring({ value }) {
  const [v, setV] = useState(0);
  useEffect(() => { const id = setTimeout(() => setV(value), 80); return () => clearTimeout(id); }, [value]);
  const r = 26, c = 2 * Math.PI * r;
  return (
    <svg width="68" height="68" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r={r} className="ring-bg" />
      <circle cx="32" cy="32" r={r} className="ring-fg" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 32 32)" />
    </svg>
  );
}

function Gauge({ value }) {
  const [v, setV] = useState(0);
  useEffect(() => { const id = setTimeout(() => setV(value), 80); return () => clearTimeout(id); }, [value]);
  const d = 'M 20 100 A 80 80 0 0 1 180 100';
  return (
    <svg viewBox="0 0 200 112" className="gauge">
      <path d={d} className="gauge-bg" pathLength="100" />
      <path d={d} className="gauge-fg" pathLength="100" strokeDasharray={`${v} 100`} />
      <text x="100" y="88" textAnchor="middle" className="gauge-num">{Math.round(value)}%</text>
    </svg>
  );
}

const stages = [
  { key: 'stageOut', cls: 'coral', test: (p) => p.stock <= 0 },
  { key: 'stageLow', cls: 'amber', test: (p) => p.stock > 0 && p.stock <= p.alertThreshold },
  { key: 'stageHealthy', cls: 'blue', test: (p) => p.stock > p.alertThreshold && p.stock <= p.alertThreshold * 3 },
  { key: 'stageFull', cls: 'teal', test: (p) => p.stock > p.alertThreshold * 3 }
];

export default function Dashboard() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [orders, setOrders] = useState(null);
  const [products, setProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [range, setRange] = useState(7);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/orders'), api.get('/products'), api.get('/clients'), api.get('/purchases')])
      .then(([o, p, c, pu]) => { setOrders(o); setProducts(p); setClients(c); setPurchases(pu); })
      .catch((e) => setError(errText(e)));
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!orders) {
    return (
      <>
        <div className="skeleton" style={{ height: 52, width: 280 }} />
        <div className="grid-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 110 }} />)}</div>
        <div className="skeleton" style={{ height: 300 }} />
      </>
    );
  }

  const dark = theme === 'dark';
  const ch = { grid: dark ? '#1c3252' : '#eef2f6', text: dark ? '#8fa3ba' : '#6b7a8d', soft: dark ? '#1d5a68' : '#a6dce1' };
  const tip = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)', boxShadow: 'var(--shadow)' };

  const ok = orders.filter((o) => o.status !== 'cancelled');
  const inRange = (list, a, b) => list.filter((o) => new Date(o.createdAt) >= a && new Date(o.createdAt) < b);
  const now = new Date();
  const t0 = sod(now), y0 = new Date(t0 - DAY), tomorrow = new Date(+t0 + DAY);
  const m0 = new Date(now.getFullYear(), now.getMonth(), 1);
  const lm0 = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const todayO = inRange(ok, t0, tomorrow), yestO = inRange(ok, y0, t0);
  const monthO = inRange(ok, m0, tomorrow), lastO = inRange(ok, lm0, m0);
  const todaySales = sumBy(todayO, (o) => o.total);
  const monthSales = sumBy(monthO, (o) => o.total);
  const monthProfit = sumBy(monthO, profitOf);
  const monthPaid = Math.min(sumBy(monthO, (o) => o.paid), monthSales);
  const collectPct = monthSales > 0 ? (monthPaid / monthSales) * 100 : 0;

  // 6 months of sales
  const months = [...Array(6)].map((_, i) => {
    const a = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const b = new Date(now.getFullYear(), now.getMonth() - (4 - i), 1);
    return { m: a.toLocaleDateString(localeOf(), { month: 'short' }), sales: sumBy(inRange(ok, a, b), (o) => o.total) };
  });

  // daily trend
  const trend = [...Array(range)].map((_, i) => {
    const a = new Date(+t0 - (range - 1 - i) * DAY), b = new Date(+a + DAY);
    return {
      day: a.toLocaleDateString(localeOf(), range === 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
      sales: sumBy(inRange(ok, a, b), (o) => o.total)
    };
  });

  // stock pipeline
  const staged = stages.map((s) => ({ ...s, list: products.filter(s.test) }));

  // clients overview
  const types = [
    { key: 'shop', color: '#0e9aa7' }, { key: 'coffeeshop', color: '#f26b4f' }, { key: 'restaurant', color: '#2f6fb5' }
  ].map((x) => ({ ...x, n: clients.filter((c) => c.type === x.key).length }));

  // top clients this month
  const byClient = {};
  monthO.forEach((o) => { const n = o.client?.name || t('deletedClient'); byClient[n] = (byClient[n] || 0) + o.total; });
  const top = Object.entries(byClient).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const owing = clients.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance);
  const totalOwed = sumBy(owing, (c) => c.balance);

  const activity = [
    ...orders.map((o) => ({ kind: 'order', at: o.createdAt, name: o.client?.name || t('deletedClient') })),
    ...purchases.map((p) => ({ kind: 'purchase', at: p.createdAt, name: p.supplier }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5);

  const dateText = now.toLocaleDateString(localeOf(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <>
      <div className="welcome">
        <h1>{t('welcomeBack')}</h1>
        <p>{t('dashSub')} <span className="date-pill">{dateText}</span></p>
      </div>

      <div className="grid-4">
        <Stat icon={ShoppingBag} color="teal" label={t('todaySales')} value={todaySales}
          p={pct(todaySales, sumBy(yestO, (o) => o.total))} pLabel={t('vsYesterday')} />
        <Stat icon={Wallet} color="navy" label={t('monthSales')} value={monthSales}
          p={pct(monthSales, sumBy(lastO, (o) => o.total))} pLabel={t('vsLastMonth')} />
        <Stat icon={TrendingUp} color="coral" label={t('monthProfit')} value={monthProfit}
          p={pct(monthProfit, sumBy(lastO, profitOf))} pLabel={t('vsLastMonth')} />
        <div className="card stat lift">
          <div className="ring-wrap">
            <Ring value={collectPct} />
            <b><CountUp value={collectPct} format={(v) => Math.round(v) + '%'} /></b>
          </div>
          <div className="stat-body">
            <small>{t('collectionRate')}</small>
            <strong>{Math.round(collectPct)}%</strong>
            <em className="trend flat">{t('collectedOf', { a: fmt(monthPaid), b: fmt(monthSales) })}</em>
          </div>
        </div>
      </div>

      <div className="grid-main">
        <div className="card">
          <div className="card-head"><h3>{t('stockPipeline')}</h3><Link className="link-btn" to="/products">{t('viewAll')}</Link></div>
          <div className="pipeline">
            {staged.map((s) => (
              <div className="stage-col" key={s.key}>
                <div className={'stage-head ' + s.cls}>
                  <strong>{t(s.key)}</strong>
                  <small>{t('productsCount', { n: s.list.length })}</small>
                </div>
                <div className="stage-sum">{t('packsN', { n: sumBy(s.list, (p) => p.stock) })}</div>
                {s.list.length === 0 && <div className="muted tiny">—</div>}
                {s.list.slice(0, 3).map((p) => (
                  <div className="chip-row" key={p._id}>
                    <span className={'mini-ic ' + s.cls}>{p.category === 'water' ? <Droplets size={13} /> : <CupSoda size={13} />}</span>
                    <span className="chip-name">{p.name}</span>
                    <b>{p.stock}</b>
                  </div>
                ))}
                {s.list.length > 3 && <Link to="/products" className="more">{t('moreN', { n: s.list.length - 3 })}</Link>}
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t('collectionProgress')}</h3></div>
          <div className="gauge-row">
            <Gauge value={collectPct} />
            <div className="gauge-stats">
              <div><small>{t('totalSales')}</small><strong>{fmt(monthSales)}</strong></div>
              <div><small className="g-teal">{t('collected')}</small><strong className="g-teal">{fmt(monthPaid)}</strong></div>
              <div><small className="g-coral">{t('remaining')}</small><strong className="g-coral">{fmt(monthSales - monthPaid)}</strong></div>
            </div>
          </div>
          <div className="mini-title">{t('monthlySales')}</div>
          <div className="chart-ltr" style={{ height: 120 }}>
            <ResponsiveContainer>
              <BarChart data={months} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="m" tickLine={false} axisLine={false} fontSize={11} stroke={ch.text} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tip} cursor={{ fill: 'transparent' }} />
                <Bar dataKey="sales" radius={[6, 6, 0, 0]}>
                  {months.map((_, i) => <Cell key={i} fill={i === months.length - 1 ? '#0e9aa7' : ch.soft} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid-3">
        <div className="card">
          <div className="card-head"><h3>{t('clientsOverview')}</h3><Link className="link-btn" to="/clients">{t('viewAll')}</Link></div>
          <div className="donut-row">
            <div className="donut chart-ltr">
              <ResponsiveContainer width="100%" height={170}>
                <PieChart>
                  <Pie data={clients.length ? types : [{ key: 'x', n: 1, color: ch.grid }]} dataKey="n" innerRadius={52} outerRadius={76} paddingAngle={clients.length ? 3 : 0} stroke="none">
                    {(clients.length ? types : [{ color: ch.grid }]).map((x, i) => <Cell key={i} fill={x.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center"><strong>{clients.length}</strong><small>{t('totalClients')}</small></div>
            </div>
            <div className="legend-list">
              {types.map((x) => (
                <div className="leg-row" key={x.key}>
                  <i style={{ background: x.color }} /> <span>{t(x.key)}</span>
                  <b>{x.n}</b>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t('leaderboard')}</h3><Link className="link-btn" to="/clients">{t('viewAll')}</Link></div>
          {top.length === 0 ? <Empty text={t('noSalesMonth')} icon={Users2} /> : top.map(([name, total]) => (
            <div className="lead-row" key={name}>
              <Avatar name={name} size={34} />
              <div className="lead-main">
                <div className="lead-top"><span>{name}</span><b>{fmt(total)}</b></div>
                <div className="bar"><div style={{ width: (total / top[0][1]) * 100 + '%' }} /></div>
              </div>
              <small className="lead-pct">{Math.round((total / monthSales) * 100)}%</small>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head"><h3>{t('unpaidTitle')}</h3><b className="text-red">{fmt(totalOwed)}</b></div>
          {owing.length === 0 ? <Empty text={t('noUnpaid')} icon={Banknote} /> : owing.slice(0, 5).map((c) => (
            <div className="row-item" key={c._id}>
              <Avatar name={c.name} size={34} />
              <div><strong>{c.name}</strong><small>{t(c.type)}</small></div>
              <Link to={`/clients?q=${encodeURIComponent(c.name)}`} className="pill-btn red">{fmt(c.balance)}</Link>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-main">
        <div className="card">
          <div className="card-head"><h3>{t('recentActivity')}</h3><Link className="link-btn" to="/orders">{t('viewAll')}</Link></div>
          {activity.length === 0 ? <Empty text={t('noOrders')} icon={ShoppingCart} /> : (
            <div className="timeline">
              {activity.map((a, i) => (
                <div className="tl-item" key={i}>
                  <div className={'tl-ic ' + (a.kind === 'order' ? 'teal' : 'navy')}>
                    {a.kind === 'order' ? <ShoppingCart size={18} /> : <Truck size={18} />}
                  </div>
                  <strong>{a.kind === 'order' ? t('actOrder') : t('actPurchase')}</strong>
                  <span>{a.name}</span>
                  <small>{relTime(a.at)}</small>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <h3>{t('salesTrend')}</h3>
            <div className="tabs">
              <button className={range === 7 ? 'on' : ''} onClick={() => setRange(7)}>{t('days7')}</button>
              <button className={range === 30 ? 'on' : ''} onClick={() => setRange(30)}>{t('days30')}</button>
            </div>
          </div>
          <div className="chart-ltr" style={{ height: 210 }}>
            <ResponsiveContainer>
              <AreaChart data={trend} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gT" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0e9aa7" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#0e9aa7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={ch.grid} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} stroke={ch.text} minTickGap={18} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={44} stroke={ch.text} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tip} />
                <Area type="monotone" dataKey="sales" stroke="#0e9aa7" strokeWidth={2.5} fill="url(#gT)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </>
  );
}

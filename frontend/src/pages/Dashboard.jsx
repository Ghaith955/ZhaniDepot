import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import {
  Wallet, TrendingUp, ShoppingBag, ArrowUpRight, ArrowDownRight,
  ShoppingCart, Truck, Banknote, Users as Users2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { fmt, localeOf, relTime, errText } from '../utils';
import { useTheme } from '../theme.jsx';
import { Empty } from '../components/ui.jsx';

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

function Kpi({ icon: Icon, label, value, children }) {
  return (
    <div className="kpi">
      <div className="kpi-label"><Icon size={15} />{label}</div>
      <strong>{value}</strong>
      {children}
    </div>
  );
}

const stages = [
  { key: 'stageOut', cls: 'dot-coral', test: (p) => p.stock <= 0 },
  { key: 'stageLow', cls: 'dot-amber', test: (p) => p.stock > 0 && p.stock <= p.alertThreshold },
  { key: 'stageHealthy', cls: 'dot-blue', test: (p) => p.stock > p.alertThreshold && p.stock <= p.alertThreshold * 3 },
  { key: 'stageFull', cls: 'dot-teal', test: (p) => p.stock > p.alertThreshold * 3 }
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
        <div className="skeleton" style={{ height: 44, width: 240 }} />
        <div className="skeleton" style={{ height: 96 }} />
        <div className="skeleton" style={{ height: 300 }} />
      </>
    );
  }

  const dark = theme === 'dark';
  const ch = {
    grid: dark ? '#213042' : '#e9edf2', text: dark ? '#98a6b6' : '#5d6a7a', soft: dark ? '#24485a' : '#bfe3e6',
    accent: '#0e8f9c', coral: dark ? '#ec8a73' : '#c8553d', blue: dark ? '#74a8e4' : '#2f6fb5'
  };
  const tip = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--text)', boxShadow: 'var(--pop-shadow)', fontSize: 13 };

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
    { key: 'shop', color: ch.accent }, { key: 'coffeeshop', color: ch.coral }, { key: 'restaurant', color: ch.blue }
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
      <div className="page-head">
        <div>
          <h1>{t('dashboard')}</h1>
          <p>{dateText}</p>
        </div>
      </div>

      <div className="card kpis">
        <Kpi icon={ShoppingBag} label={t('todaySales')} value={fmt(todaySales)}>
          <Trend p={pct(todaySales, sumBy(yestO, (o) => o.total))} label={t('vsYesterday')} />
        </Kpi>
        <Kpi icon={Wallet} label={t('monthSales')} value={fmt(monthSales)}>
          <Trend p={pct(monthSales, sumBy(lastO, (o) => o.total))} label={t('vsLastMonth')} />
        </Kpi>
        <Kpi icon={TrendingUp} label={t('monthProfit')} value={fmt(monthProfit)}>
          <Trend p={pct(monthProfit, sumBy(lastO, profitOf))} label={t('vsLastMonth')} />
        </Kpi>
        <Kpi icon={Banknote} label={t('collectionRate')} value={Math.round(collectPct) + '%'}>
          <em className="trend flat">{t('collectedOf', { a: fmt(monthPaid), b: fmt(monthSales) })}</em>
        </Kpi>
      </div>

      <div className="grid-main">
        <div className="card">
          <div className="card-head"><h3>{t('stockPipeline')}</h3><Link className="link-btn" to="/products">{t('viewAll')}</Link></div>
          <div className="levels">
            {staged.map((s) => (
              <div className="level" key={s.key}>
                <div className="level-head"><i className={s.cls} />{t(s.key)}<small>{s.list.length}</small></div>
                <div className="level-sum">{t('packsN', { n: sumBy(s.list, (p) => p.stock) })}</div>
                {s.list.length === 0 && <div className="muted tiny">—</div>}
                {s.list.slice(0, 3).map((p) => (
                  <div className="chip-row" key={p._id}>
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
          <div className="figures">
            <div><small>{t('totalSales')}</small><strong>{fmt(monthSales)}</strong></div>
            <div><small>{t('collected')}</small><strong className="f-teal">{fmt(monthPaid)}</strong></div>
            <div><small>{t('remaining')}</small><strong className="f-coral">{fmt(monthSales - monthPaid)}</strong></div>
          </div>
          <div className="split" role="img" aria-label={Math.round(collectPct) + '%'}>
            <i style={{ width: collectPct + '%' }} />
            {monthSales > 0 && <i style={{ width: 100 - collectPct + '%' }} />}
          </div>
          <div className="mini-title">{t('monthlySales')}</div>
          <div className="chart-ltr" style={{ height: 140 }}>
            <ResponsiveContainer>
              <BarChart data={months} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="m" tickLine={false} axisLine={false} fontSize={11} stroke={ch.text} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tip} cursor={{ fill: ch.grid }} />
                <Bar dataKey="sales" radius={[3, 3, 0, 0]} maxBarSize={28}>
                  {months.map((_, i) => <Cell key={i} fill={i === months.length - 1 ? ch.accent : ch.soft} />)}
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
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={clients.length ? types : [{ key: 'x', n: 1, color: ch.grid }]} dataKey="n" innerRadius={50} outerRadius={68} paddingAngle={clients.length ? 2 : 0} stroke="none">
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
              <div className="lead-main">
                <div className="lead-top"><span>{name}</span><b>{fmt(total)}</b></div>
                <div className="bar"><div style={{ width: (total / top[0][1]) * 100 + '%' }} /></div>
              </div>
              <small className="lead-pct">{Math.round((total / monthSales) * 100)}%</small>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head"><h3>{t('unpaidTitle')}</h3><b className="text-red num">{fmt(totalOwed)}</b></div>
          {owing.length === 0 ? <Empty text={t('noUnpaid')} icon={Banknote} /> : owing.slice(0, 5).map((c) => (
            <div className="row-item" key={c._id}>
              <div><strong>{c.name}</strong><small>{t(c.type)}</small></div>
              <Link to={`/clients?q=${encodeURIComponent(c.name)}`} className="amount-link">{fmt(c.balance)}</Link>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-main">
        <div className="card">
          <div className="card-head">
            <h3>{t('salesTrend')}</h3>
            <div className="tabs">
              <button className={range === 7 ? 'on' : ''} onClick={() => setRange(7)}>{t('days7')}</button>
              <button className={range === 30 ? 'on' : ''} onClick={() => setRange(30)}>{t('days30')}</button>
            </div>
          </div>
          <div className="chart-ltr" style={{ height: 220 }}>
            <ResponsiveContainer>
              <AreaChart data={trend} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={ch.grid} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} stroke={ch.text} minTickGap={18} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={44} stroke={ch.text} />
                <Tooltip formatter={(v) => fmt(v)} contentStyle={tip} />
                <Area type="monotone" dataKey="sales" stroke={ch.accent} strokeWidth={2} fill={ch.accent} fillOpacity={0.08} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>{t('recentActivity')}</h3><Link className="link-btn" to="/orders">{t('viewAll')}</Link></div>
          {activity.length === 0 ? <Empty text={t('noOrders')} icon={ShoppingCart} /> : activity.map((a, i) => (
            <div className="row-item" key={i}>
              <span className="row-ic">{a.kind === 'order' ? <ShoppingCart size={15} /> : <Truck size={15} />}</span>
              <div><strong>{a.name}</strong><small>{a.kind === 'order' ? t('actOrder') : t('actPurchase')}</small></div>
              <span className="row-time">{relTime(a.at)}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

"""JSON API used by the React app. Same routes and payloads as the former Node/Express backend."""
import hmac
from collections import defaultdict
from datetime import datetime, time
from decimal import Decimal

from django.conf import settings as conf
from django.contrib.auth.hashers import check_password
from django.db import transaction
from django.db.models import F, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from . import serializers as S
from .http import ApiError, body, dec, integer, make_token, methods, no_content, ok, owner_required
from .invoicing import compute_totals, next_number
from .models import Client, Order, OrderItem, Product, Purchase, PurchaseItem, Settings


def api(**handlers):
    """Owner-only JSON endpoint with one handler per HTTP method."""
    return csrf_exempt(owner_required(methods(**handlers)))


def _pk(value, label):
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ApiError(f'Unknown {label}')


# ── auth ─────────────────────────────────────────────────────────────
@csrf_exempt
def login(request):
    if request.method != 'POST':
        return ok({'error': 'Method not allowed'}, 405)
    data = body(request)
    username, password = str(data.get('username') or ''), str(data.get('password') or '')
    valid = (
        hmac.compare_digest(username.encode(), conf.OWNER_USERNAME.encode())
        and bool(conf.OWNER_PASSWORD_HASH)
        and check_password(password, conf.OWNER_PASSWORD_HASH)
    )
    if not valid:
        return ok({'error': 'Wrong username or password'}, 401)
    return ok({'token': make_token()})


# ── products ─────────────────────────────────────────────────────────
PRODUCT_FIELDS = {
    'name': ('name', str), 'category': ('category', str),
    'unitsPerPack': ('units_per_pack', lambda v: integer(v, 'units per pack', 1)),
    'buyPrice': ('buy_price', lambda v: dec(v, 'buy price', 0)),
    'sellPrice': ('sell_price', lambda v: dec(v, 'sell price', 0)),
    'stock': ('stock', lambda v: integer(v, 'stock')),
    'alertThreshold': ('alert_threshold', lambda v: integer(v, 'alert threshold', 0)),
}
CLIENT_FIELDS = {
    'name': ('name', str), 'type': ('type', str), 'phone': ('phone', str),
    'address': ('address', str), 'taxId': ('tax_id', str),
}


def _apply(obj, data, fields):
    for key, (attr, convert) in fields.items():
        if key in data:
            setattr(obj, attr, convert(data[key]) if data[key] is not None else '')
    obj.full_clean()
    obj.save()
    return obj


def crud(model, fields, to_json, extra_create=None):
    def list_(request):
        return ok([to_json(o) for o in model.objects.all()])

    def create(request):
        data = body(request)
        obj = model(**(extra_create(data) if extra_create else {}))
        return ok(to_json(_apply(obj, data, fields)), 201)

    def get(request, pk):
        return ok(to_json(get_object_or_404(model, pk=pk)))

    def update(request, pk):
        return ok(to_json(_apply(get_object_or_404(model, pk=pk), body(request), fields)))

    def delete(request, pk):
        model.objects.filter(pk=pk).delete()
        return no_content()

    return api(GET=list_, POST=create), api(GET=get, PUT=update, DELETE=delete)


products, product_detail = crud(Product, PRODUCT_FIELDS, S.product)
# balance is only changed by orders and payments, except an opening balance at creation
clients, client_detail = crud(Client, CLIENT_FIELDS, S.client,
                              extra_create=lambda d: {'balance': dec(d.get('balance'), 'balance')})


def _low_stock():
    return Product.objects.filter(stock__lte=F('alert_threshold'))


low_stock = api(GET=lambda request: ok([S.product(p) for p in _low_stock()]))


# ── clients: payments and history ────────────────────────────────────
def _payment(request, pk):
    amount = dec(body(request).get('amount'), 'amount')
    if amount <= 0:
        raise ApiError('Invalid amount')
    get_object_or_404(Client, pk=pk)
    Client.objects.filter(pk=pk).update(balance=F('balance') - amount)
    return ok(S.client(Client.objects.get(pk=pk)))


client_payment = api(POST=_payment)


def _orders_qs():
    return Order.objects.select_related('client').prefetch_related('items__product')


client_orders = api(GET=lambda request, pk: ok(
    [S.order(o, client_detail='id') for o in _orders_qs().filter(client_id=pk)]))


# ── orders (sales invoices) ──────────────────────────────────────────
def _list_orders(request):
    return ok([S.order(o) for o in _orders_qs()])


def _create_order(request):
    data = body(request)
    items = data.get('items') or []
    if not data.get('client') or not isinstance(items, list) or not items:
        raise ApiError('Client and items required')
    paid = dec(data.get('paid'), 'amount paid', 0)

    with transaction.atomic():
        client = Client.objects.filter(pk=_pk(data['client'], 'client')).first()
        if not client:
            raise ApiError('Unknown client')

        lines, wanted = [], defaultdict(int)
        for it in items:
            product = Product.objects.filter(pk=_pk(it.get('product'), 'product')).first()
            if not product:
                raise ApiError('Unknown product')
            qty = integer(it.get('quantity'), 'quantity', 1)
            wanted[product.pk] += qty
            if product.stock < wanted[product.pk]:
                raise ApiError(f'Not enough stock for {product.name} (have {product.stock})')
            # the price can be lowered (or raised) on this order only; the catalogue price never changes
            price = product.sell_price if it.get('price') in (None, '') else dec(it.get('price'), 'price', 0)
            lines.append((product, qty, price))

        amount = sum(price * q for _, q, price in lines)
        s = Settings.get()
        totals = compute_totals(amount, s.vat_rate, s.prices_include_vat, s.stamp_duty)
        order = Order.objects.create(
            invoice_number=next_number('FAC'), client=client, paid=paid, previous_balance=client.balance,
            vat_rate=s.vat_rate, prices_include_vat=s.prices_include_vat, stamp_duty=s.stamp_duty, **totals)
        for product, qty, price in lines:
            OrderItem.objects.create(order=order, product=product, quantity=qty, price=price,
                                     list_price=product.sell_price, cost=product.buy_price)
            Product.objects.filter(pk=product.pk).update(stock=F('stock') - qty)
        Client.objects.filter(pk=client.pk).update(balance=F('balance') + totals['total'] - paid)

    return ok(S.order(_orders_qs().get(pk=order.pk), client_detail='id'), 201)


orders = api(GET=_list_orders, POST=_create_order)


# ── purchases (supplier invoices) ────────────────────────────────────
def _purchases_qs():
    return Purchase.objects.prefetch_related('items__product')


def _create_purchase(request):
    data = body(request)
    supplier = str(data.get('supplier') or '').strip()
    items = data.get('items') or []
    if not supplier or not isinstance(items, list) or not items:
        raise ApiError('Supplier and items required')
    paid = dec(data.get('paid'), 'amount paid', 0)

    with transaction.atomic():
        lines = []
        for it in items:
            product = Product.objects.filter(pk=_pk(it.get('product'), 'product')).first()
            if not product:
                raise ApiError('Unknown product')
            lines.append((product, integer(it.get('quantity'), 'quantity', 1), dec(it.get('unitCost'), 'unit cost', 0)))

        amount = sum(cost * qty for _, qty, cost in lines)
        s = Settings.get()
        # Unit costs follow the same TTC/HT rule as sell prices; no stamp duty on purchases
        totals = compute_totals(amount, s.vat_rate, s.prices_include_vat, 0)
        purchase = Purchase.objects.create(
            invoice_number=next_number('ACH'), supplier=supplier,
            supplier_ref=str(data.get('supplierRef') or '').strip(), paid=paid,
            vat_rate=s.vat_rate, prices_include_vat=s.prices_include_vat, stamp_duty=0, **totals)
        for product, qty, cost in lines:
            PurchaseItem.objects.create(purchase=purchase, product=product, quantity=qty, unit_cost=cost)
            # Restock and remember the latest buy price
            Product.objects.filter(pk=product.pk).update(stock=F('stock') + qty, buy_price=cost)

    return ok(S.purchase(_purchases_qs().get(pk=purchase.pk)), 201)


purchases = api(GET=lambda request: ok([S.purchase(p) for p in _purchases_qs()]), POST=_create_purchase)


# ── invoices: sales + supplier invoices in one list ──────────────────
def _invoices(request):
    sales = [(o.created_at, {'kind': 'sale', 'party': o.client.name if o.client else None,
                             **S.order(o, client_detail='full', product_names=True)}) for o in _orders_qs()]
    supplier = [(p.created_at, {'kind': 'purchase', 'party': p.supplier, **S.purchase(p)}) for p in _purchases_qs()]
    return ok([d for _, d in sorted(sales + supplier, key=lambda x: x[0], reverse=True)])


invoices = api(GET=_invoices)


# ── settings ─────────────────────────────────────────────────────────
COMPANY_FIELDS = {'name': 'company_name', 'address': 'company_address', 'phone': 'company_phone',
                  'email': 'company_email', 'taxId': 'company_tax_id', 'tradeRegister': 'company_trade_register'}


def _update_settings(request):
    data = body(request)
    s = Settings.get()
    for key, attr in COMPANY_FIELDS.items():
        if key in (data.get('company') or {}):
            setattr(s, attr, str(data['company'][key] or '').strip())
    if 'vatRate' in data:
        rate = dec(data['vatRate'], 'VAT rate', 0)
        if rate > 100:
            raise ApiError('Invalid VAT rate')
        s.vat_rate = rate.quantize(Decimal('0.01'))
    if 'pricesIncludeVat' in data:
        s.prices_include_vat = bool(data['pricesIncludeVat'])
    if 'stampDuty' in data:
        s.stamp_duty = dec(data['stampDuty'], 'stamp duty', 0)
    s.full_clean()
    s.save()
    return ok(S.settings(s))


settings = api(GET=lambda request: ok(S.settings(Settings.get())), PUT=_update_settings)


# ── dashboard summary ────────────────────────────────────────────────
def _dashboard(request):
    today = timezone.localdate()
    start_day = timezone.make_aware(datetime.combine(today, time.min))
    start_month = start_day.replace(day=1)
    valid = _orders_qs().exclude(status='cancelled')

    def summarize(since):
        qs = list(valid.filter(created_at__gte=since))
        return {
            'orders': len(qs),
            # stamp duty is collected for the state, not a sale
            'sales': sum(float(o.total - o.stamp_duty) for o in qs),
            'profit': sum(float((i.price - i.cost) * i.quantity) for o in qs for i in o.items.all()),
        }

    top = (Order.objects.exclude(status='cancelled').filter(created_at__gte=start_month, client__isnull=False)
           .values('client__name').annotate(total=Sum('total')).order_by('-total')[:5])
    return ok({
        'today': summarize(start_day),
        'month': summarize(start_month),
        'totalOwedByClients': float(Client.objects.aggregate(t=Sum('balance'))['t'] or 0),
        'lowStock': [{'_id': str(p.pk), 'name': p.name, 'stock': p.stock, 'alertThreshold': p.alert_threshold}
                     for p in _low_stock()],
        'topClients': [{'name': t['client__name'], 'total': float(t['total'])} for t in top],
    })


dashboard = api(GET=_dashboard)

"""Model -> JSON in the exact shape the React app uses (camelCase, string "_id")."""
from django.utils import timezone


def sid(pk):
    return None if pk is None else str(pk)


def num(d):
    return float(d) if d is not None else 0


def iso(dt):
    return timezone.localtime(dt).isoformat() if dt else None


def product(p):
    return {
        '_id': sid(p.pk), 'name': p.name, 'category': p.category,
        'unitsPerPack': p.units_per_pack, 'buyPrice': num(p.buy_price), 'sellPrice': num(p.sell_price),
        'stock': p.stock, 'alertThreshold': p.alert_threshold,
        'createdAt': iso(p.created_at), 'updatedAt': iso(p.updated_at),
    }


def client(c):
    return {
        '_id': sid(c.pk), 'name': c.name, 'type': c.type, 'phone': c.phone, 'address': c.address,
        'taxId': c.tax_id, 'balance': num(c.balance),
        'createdAt': iso(c.created_at), 'updatedAt': iso(c.updated_at),
    }


def _invoice_fields(d):
    return {
        '_id': sid(d.pk), 'invoiceNumber': d.invoice_number,
        'vatRate': num(d.vat_rate), 'pricesIncludeVat': d.prices_include_vat, 'stampDuty': num(d.stamp_duty),
        'totalHT': num(d.total_ht), 'totalVAT': num(d.total_vat), 'totalTTC': num(d.total_ttc),
        'total': num(d.total), 'paid': num(d.paid),
        'createdAt': iso(d.created_at), 'updatedAt': iso(d.updated_at),
    }


def _item_product(item, with_name):
    if item.product_id is None:
        return None
    return {'_id': sid(item.product_id), 'name': item.product.name} if with_name else sid(item.product_id)


def order(o, client_detail='brief', product_names=False):
    """client_detail: 'id' | 'brief' (name, type) | 'full'."""
    if o.client_id is None:
        c = None
    elif client_detail == 'id':
        c = sid(o.client_id)
    elif client_detail == 'full':
        c = client(o.client)
    else:
        c = {'_id': sid(o.client_id), 'name': o.client.name, 'type': o.client.type}
    return {
        **_invoice_fields(o), 'client': c, 'status': o.status,
        'previousBalance': None if o.previous_balance is None else num(o.previous_balance),
        'items': [{
            '_id': sid(i.pk), 'product': _item_product(i, product_names),
            'quantity': i.quantity, 'price': num(i.price), 'cost': num(i.cost),
            'listPrice': num(i.list_price if i.list_price is not None else i.price),
        } for i in o.items.all()],
    }


def purchase(p):
    return {
        **_invoice_fields(p), 'supplier': p.supplier, 'supplierRef': p.supplier_ref,
        'items': [{
            '_id': sid(i.pk), 'product': _item_product(i, True),
            'quantity': i.quantity, 'unitCost': num(i.unit_cost),
        } for i in p.items.all()],
    }


def settings(s):
    return {
        '_id': 'main',
        'company': {
            'name': s.company_name, 'address': s.company_address, 'phone': s.company_phone,
            'email': s.company_email, 'taxId': s.company_tax_id, 'tradeRegister': s.company_trade_register,
        },
        'vatRate': num(s.vat_rate), 'pricesIncludeVat': s.prices_include_vat, 'stampDuty': num(s.stamp_duty),
    }

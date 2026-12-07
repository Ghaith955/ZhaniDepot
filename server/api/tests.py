import json

from django.contrib.auth.hashers import make_password
from django.test import TestCase, override_settings


@override_settings(OWNER_USERNAME='patron', OWNER_PASSWORD_HASH=make_password('test1234'))
class ApiTests(TestCase):
    def call(self, method, url, data=None, auth=True, status=None):
        headers = {'HTTP_AUTHORIZATION': f'Bearer {self.token}'} if auth else {}
        r = getattr(self.client, method)('/api' + url, data=json.dumps(data) if data is not None else None,
                                         content_type='application/json', **headers)
        if status is not None:
            self.assertEqual(r.status_code, status, r.content)
        return r.json() if r.content else None

    def setUp(self):
        self.token = ''
        self.token = self.call('post', '/auth/login', {'username': 'patron', 'password': 'test1234'}, auth=False, status=200)['token']
        self.call('put', '/settings', {
            'company': {'name': 'Depot Test', 'address': 'Rue X', 'phone': '', 'email': '', 'taxId': '123/A', 'tradeRegister': ''},
            'vatRate': 19, 'pricesIncludeVat': True, 'stampDuty': 1,
        }, status=200)
        self.product = self.call('post', '/products', {'name': 'Eau 1.5L', 'category': 'water', 'buyPrice': 3,
                                                       'sellPrice': 4.76, 'stock': 100, 'alertThreshold': 10}, status=201)
        self.cli = self.call('post', '/clients', {'name': 'Cafe Test', 'type': 'coffeeshop', 'taxId': '765/B'}, status=201)

    def test_auth(self):
        self.call('post', '/auth/login', {'username': 'patron', 'password': 'wrong'}, auth=False, status=401)
        self.assertEqual(self.call('get', '/products', auth=False, status=401)['error'], 'Not logged in')
        self.token = 'garbage'
        self.assertEqual(self.call('get', '/products', status=401)['error'], 'Session expired')

    def test_ids_are_strings(self):
        self.assertIsInstance(self.product['_id'], str)
        self.assertEqual(self.call('get', '/products/' + self.product['_id'], status=200)['name'], 'Eau 1.5L')

    def test_sale_invoice_totals_and_balance(self):
        o1 = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 10}], 'paid': 20}, status=201)
        o2 = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 1}]}, status=201)
        self.assertEqual(o1['invoiceNumber'][-4:], '0001')
        self.assertTrue(o1['invoiceNumber'].startswith('FAC-'))
        self.assertEqual(o2['invoiceNumber'][-4:], '0002')
        self.assertEqual((o1['totalHT'], o1['totalVAT'], o1['totalTTC'], o1['stampDuty'], o1['total']), (40, 7.6, 47.6, 1, 48.6))
        self.assertEqual(self.call('get', '/clients/' + self.cli['_id'])['balance'], 34.36)   # (48.6-20) + 5.76
        self.assertEqual(self.call('get', '/products/' + self.product['_id'])['stock'], 89)
        orders = self.call('get', '/orders', status=200)
        self.assertEqual(orders[0]['client']['name'], 'Cafe Test')
        self.assertEqual(orders[0]['items'][0]['product'], self.product['_id'])   # id only, like before

    def test_prices_ht_setting(self):
        self.call('put', '/settings', {'pricesIncludeVat': False, 'stampDuty': 0}, status=200)
        o = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 10}]}, status=201)
        self.assertEqual((o['totalHT'], o['totalVAT'], o['total']), (47.6, 9.044, 56.644))

    def test_stock_and_validation_errors(self):
        r = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 60},
                                                                              {'product': self.product['_id'], 'quantity': 60}]}, status=400)
        self.assertIn('Not enough stock for Eau 1.5L', r['error'])
        self.call('post', '/orders', {'client': '999', 'items': [{'product': self.product['_id'], 'quantity': 1}]}, status=400)
        self.call('post', '/products', {'name': 'X', 'category': 'juice'}, status=400)
        self.assertEqual(self.call('get', '/products/' + self.product['_id'])['stock'], 100)   # nothing half-saved

    def test_purchase_supplier_invoice(self):
        p = self.call('post', '/purchases', {'supplier': 'SOTEST', 'supplierRef': 'F-889', 'paid': 100,
                                             'items': [{'product': self.product['_id'], 'quantity': 50, 'unitCost': 3.57}]}, status=201)
        self.assertTrue(p['invoiceNumber'].startswith('ACH-'))
        self.assertEqual((p['totalHT'], p['totalVAT'], p['total'], p['supplierRef']), (150, 28.5, 178.5, 'F-889'))
        self.assertEqual(p['items'][0]['product']['name'], 'Eau 1.5L')
        prod = self.call('get', '/products/' + self.product['_id'])
        self.assertEqual((prod['stock'], prod['buyPrice']), (150, 3.57))

    def test_invoices_list_and_dashboard(self):
        self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 10}], 'paid': 20}, status=201)
        self.call('post', '/purchases', {'supplier': 'SOTEST', 'items': [{'product': self.product['_id'], 'quantity': 5, 'unitCost': 3}]}, status=201)
        inv = self.call('get', '/invoices', status=200)
        self.assertEqual(sorted(i['kind'] for i in inv), ['purchase', 'sale'])
        sale = next(i for i in inv if i['kind'] == 'sale')
        self.assertEqual((sale['party'], sale['client']['taxId']), ('Cafe Test', '765/B'))
        dash = self.call('get', '/dashboard', status=200)
        self.assertEqual(dash['today']['sales'], 47.6)          # stamp duty excluded
        self.assertAlmostEqual(dash['today']['profit'], 17.6)   # (4.76-3) x 10

    def test_payment_and_client_delete_keeps_invoice(self):
        self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 1}]}, status=201)
        self.assertEqual(self.call('post', f"/clients/{self.cli['_id']}/payment", {'amount': 5.76}, status=200)['balance'], 0)
        self.call('post', f"/clients/{self.cli['_id']}/payment", {'amount': -1}, status=400)
        self.call('delete', '/clients/' + self.cli['_id'], status=204)
        self.assertIsNone(self.call('get', '/orders')[0]['client'])

    def test_put_does_not_change_balance(self):
        self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 1}]}, status=201)
        c = self.call('get', '/clients/' + self.cli['_id'])
        self.call('put', '/clients/' + self.cli['_id'], {**c, 'name': 'Cafe 2', 'balance': 0}, status=200)
        c2 = self.call('get', '/clients/' + self.cli['_id'])
        self.assertEqual((c2['name'], c2['balance']), ('Cafe 2', 5.76))

    def test_vat_rate_is_adjustable_and_kept_per_invoice(self):
        self.call('put', '/settings', {'vatRate': 0, 'stampDuty': 0}, status=200)
        o0 = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 10}]}, status=201)
        self.assertEqual((o0['vatRate'], o0['totalVAT'], o0['totalHT'], o0['totalTTC']), (0, 0, 47.6, 47.6))
        self.call('put', '/settings', {'vatRate': 19}, status=200)
        o19 = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 10}]}, status=201)
        self.assertEqual(o19['vatRate'], 19)
        self.assertGreater(o19['totalVAT'], 0)
        first = next(o for o in self.call('get', '/orders') if o['_id'] == o0['_id'])
        self.assertEqual((first['vatRate'], first['totalVAT']), (0, 0))   # old invoice keeps its rate
        self.call('put', '/settings', {'vatRate': 101}, status=400)

    def test_price_can_be_lowered_on_one_order(self):
        self.call('put', '/settings', {'vatRate': 0, 'stampDuty': 0}, status=200)
        before = self.call('get', '/clients/' + self.cli['_id'])['balance']
        o = self.call('post', '/orders', {'client': self.cli['_id'], 'paid': 10,
                                          'items': [{'product': self.product['_id'], 'quantity': 10, 'price': 4}]}, status=201)
        self.assertEqual((o['total'], o['items'][0]['price'], o['items'][0]['listPrice']), (40, 4, 4.76))
        self.assertEqual(o['previousBalance'], before)
        self.assertEqual(self.call('get', '/clients/' + self.cli['_id'])['balance'], before + 30)
        catalogue = next(p for p in self.call('get', '/products') if p['_id'] == self.product['_id'])
        self.assertEqual(catalogue['sellPrice'], 4.76)                 # the product price is untouched
        default = self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 1}]}, status=201)
        self.assertEqual(default['items'][0]['price'], 4.76)            # no price sent: catalogue price
        self.call('post', '/orders', {'client': self.cli['_id'], 'items': [{'product': self.product['_id'], 'quantity': 1, 'price': -1}]}, status=400)

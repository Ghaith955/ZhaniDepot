from django.db import models

MONEY = dict(max_digits=14, decimal_places=3, default=0)   # Tunisian dinar: 3 decimals (millimes)


class Product(models.Model):
    CATEGORIES = [('water', 'Water'), ('soda', 'Soda')]
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=20, choices=CATEGORIES)
    units_per_pack = models.PositiveIntegerField(default=6)
    buy_price = models.DecimalField(**MONEY)
    sell_price = models.DecimalField(**MONEY)
    stock = models.IntegerField(default=0)                 # in packs
    alert_threshold = models.IntegerField(default=10)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']


class Client(models.Model):
    TYPES = [('shop', 'Shop'), ('coffeeshop', 'Coffee shop'), ('restaurant', 'Restaurant')]
    name = models.CharField(max_length=200)
    type = models.CharField(max_length=20, choices=TYPES, default='shop')
    phone = models.CharField(max_length=50, blank=True, default='')
    address = models.CharField(max_length=300, blank=True, default='')
    tax_id = models.CharField(max_length=50, blank=True, default='')       # Matricule fiscal
    balance = models.DecimalField(**MONEY)                                 # what the client owes
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']


class InvoiceFields(models.Model):
    """Tax snapshot taken when the document is created: later setting changes never alter it."""
    invoice_number = models.CharField(max_length=30, unique=True)
    vat_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    prices_include_vat = models.BooleanField(default=True)
    stamp_duty = models.DecimalField(**MONEY)
    total_ht = models.DecimalField(**MONEY)
    total_vat = models.DecimalField(**MONEY)
    total_ttc = models.DecimalField(**MONEY)
    total = models.DecimalField(**MONEY)                   # net to pay = TTC + stamp duty
    paid = models.DecimalField(**MONEY)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
        ordering = ['-created_at', '-id']


class Order(InvoiceFields):
    STATUSES = [('pending', 'Pending'), ('delivered', 'Delivered'), ('cancelled', 'Cancelled')]
    client = models.ForeignKey(Client, null=True, on_delete=models.SET_NULL, related_name='orders')
    status = models.CharField(max_length=20, choices=STATUSES, default='delivered')
    previous_balance = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)  # client debt before this order


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items')
    product = models.ForeignKey(Product, null=True, on_delete=models.SET_NULL)
    quantity = models.PositiveIntegerField()
    price = models.DecimalField(**MONEY)                   # price charged (may be lowered on the order)
    list_price = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)  # catalogue price then
    cost = models.DecimalField(**MONEY)                    # buy price at the time (for profit)

    class Meta:
        ordering = ['id']


class Purchase(InvoiceFields):
    supplier = models.CharField(max_length=200)
    supplier_ref = models.CharField(max_length=100, blank=True, default='')   # supplier's own invoice no.


class PurchaseItem(models.Model):
    purchase = models.ForeignKey(Purchase, on_delete=models.CASCADE, related_name='items')
    product = models.ForeignKey(Product, null=True, on_delete=models.SET_NULL)
    quantity = models.PositiveIntegerField()
    unit_cost = models.DecimalField(**MONEY)

    class Meta:
        ordering = ['id']


class Settings(models.Model):
    """Single row (pk=1): company details printed on invoices and the tax rules."""
    company_name = models.CharField(max_length=200, blank=True, default='')
    company_address = models.CharField(max_length=300, blank=True, default='')
    company_phone = models.CharField(max_length=50, blank=True, default='')
    company_email = models.CharField(max_length=200, blank=True, default='')
    company_tax_id = models.CharField(max_length=50, blank=True, default='')        # Matricule fiscal
    company_trade_register = models.CharField(max_length=50, blank=True, default='')  # Registre de commerce
    vat_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    prices_include_vat = models.BooleanField(default=True)                           # product prices are TTC
    stamp_duty = models.DecimalField(max_digits=14, decimal_places=3, default=1)     # timbre fiscal (DT)

    @classmethod
    def get(cls):
        return cls.objects.get_or_create(pk=1)[0]


class Counter(models.Model):
    """Yearly invoice number series, e.g. key='FAC-2026', seq=12."""
    key = models.CharField(max_length=20, primary_key=True)
    seq = models.PositiveIntegerField(default=0)

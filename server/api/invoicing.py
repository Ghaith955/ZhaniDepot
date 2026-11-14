from decimal import Decimal, ROUND_HALF_UP

from django.db.models import F
from django.utils import timezone

from .models import Counter

MILLIME = Decimal('0.001')


def r3(d):
    return Decimal(d).quantize(MILLIME, rounding=ROUND_HALF_UP)


def next_number(prefix):
    """Next number of a yearly series: FAC-2026-0001, ACH-2026-0001 ... (call inside a transaction)."""
    key = f'{prefix}-{timezone.localdate().year}'
    Counter.objects.get_or_create(key=key)
    Counter.objects.filter(key=key).update(seq=F('seq') + 1)
    seq = Counter.objects.get(key=key).seq
    return f'{key}-{seq:04d}'


def compute_totals(amount, vat_rate, prices_include_vat, stamp_duty=Decimal(0)):
    """amount = sum of entered prices x quantities (TTC or HT depending on the setting)."""
    rate = Decimal(vat_rate) / 100
    amount = Decimal(amount)
    ht = amount / (1 + rate) if prices_include_vat else amount
    ttc = amount if prices_include_vat else amount * (1 + rate)
    ht, ttc = r3(ht), r3(ttc)
    return {
        'total_ht': ht,
        'total_vat': ttc - ht,
        'total_ttc': ttc,
        'total': ttc + r3(stamp_duty),
    }

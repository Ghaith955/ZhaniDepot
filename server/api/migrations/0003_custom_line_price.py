from django.db import migrations, models
from django.db.models import F


def backfill(apps, schema_editor):
    # old lines were always sold at the catalogue price: no fake discount on old invoices
    apps.get_model('api', 'OrderItem').objects.update(list_price=F('price'))


class Migration(migrations.Migration):
    dependencies = [('api', '0002_vat_default_zero')]

    operations = [
        migrations.AddField('orderitem', 'list_price',
                            models.DecimalField(blank=True, decimal_places=3, max_digits=14, null=True)),
        migrations.AddField('order', 'previous_balance',
                            models.DecimalField(blank=True, decimal_places=3, max_digits=14, null=True)),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]

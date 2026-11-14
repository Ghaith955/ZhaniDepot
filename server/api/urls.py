from django.urls import path

from . import views

urlpatterns = [
    path('auth/login', views.login),
    path('products', views.products),
    path('products/low-stock/list', views.low_stock),
    path('products/<int:pk>', views.product_detail),
    path('clients', views.clients),
    path('clients/<int:pk>', views.client_detail),
    path('clients/<int:pk>/payment', views.client_payment),
    path('clients/<int:pk>/orders', views.client_orders),
    path('orders', views.orders),
    path('purchases', views.purchases),
    path('invoices', views.invoices),
    path('settings', views.settings),
    path('dashboard', views.dashboard),
]

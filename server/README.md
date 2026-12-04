# Zhani Eaux (زهاني للمياه) - Server (Django + SQLite)

JSON API for the React app in `../frontend`. Data is stored in one SQLite file (`data/depot.sqlite3`),
so there is no separate database program to install or start.

## Development

```
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python manage.py set_owner          # choose the login; writes .env (add DEBUG=1 to it)
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py runserver 5000
```

Then in `../frontend`: `npm run dev` and open http://localhost:5173 (Vite forwards `/api` to port 5000).

Tests: `.venv\Scripts\python manage.py test api` (needs `DEBUG=1` in `.env` or the environment).

After changing `api/models.py`: `python manage.py makemigrations api`. Migrations are applied
automatically when the packaged app starts.

## Layout

- `api/models.py` - products, clients, orders (sales invoices), purchases (supplier invoices), settings, invoice counters
- `api/views.py` - all endpoints (same routes and JSON as the former Node backend)
- `api/serializers.py` - model to JSON (camelCase, `_id` as text)
- `api/invoicing.py` - invoice numbers (FAC-2026-0001 / ACH-2026-0001) and HT / TVA / TTC / timbre totals
- `serve.py` - production entry point (migrate + waitress), used by the all-in-one folder

## Endpoints (all need `Authorization: Bearer <token>` except login)

- `POST /api/auth/login` `{username, password}`
- `/api/products` (CRUD) + `GET /api/products/low-stock/list`
- `/api/clients` (CRUD) + `POST /:id/payment {amount}` + `GET /:id/orders`
- `/api/orders` GET, POST `{client, items:[{product, quantity}], paid}`
- `/api/purchases` GET, POST `{supplier, supplierRef, items:[{product, quantity, unitCost}], paid}`
- `/api/invoices` GET (sales + supplier invoices)
- `/api/settings` GET, PUT (company details, TVA rate, timbre fiscal, prices TTC/HT)
- `/api/dashboard` GET

## All-in-one folder for the client

From the project root: `server\.venv\Scripts\python tools\build_release.py`
creates `release/ZhaniEaux/` and `release/ZhaniEaux.zip` (portable Python + this server + built frontend).

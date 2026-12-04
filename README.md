# Zhani Eaux (زهاني للمياه)

Management app for a water and soft-drink depot: products and stock, clients and debts,
orders, supplier purchases, and invoices (factures) with TVA, timbre fiscal and PDF export.

- `server/` - Django + SQLite JSON API ([server/README.md](server/README.md))
- `frontend/` - React + Vite interface, in French, English and Arabic ([frontend/README.md](frontend/README.md))
- `tools/build_release.py` - builds the all-in-one Windows folder for the client (portable Python, nothing to install)
- `tools/make_icons.py` - regenerates the icons from `frontend/public/logo.svg` and `logo-mono.svg`

## Run in development

```
cd server
.venv\Scripts\python manage.py runserver 5000

cd frontend
npm run dev
```

Open http://localhost:5173. First-time setup of each part is described in its own README.

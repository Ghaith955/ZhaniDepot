# C4 Level 3 — Components of the API server

| Component | File | What it does |
|---|---|---|
| **Routes** | `server/api/urls.py` | Maps each `/api/…` URL to a handler |
| **Auth guard** | `server/api/http.py` (`owner_required`, `make_token`) | Signs a 12-hour token at login; rejects requests without a valid one |
| **Catalogue and clients** | `server/api/views.py` (`crud`) | Generic list / create / read / update / delete for products and clients |
| **Sales** | `server/api/views.py` (`_create_order`) | In one transaction: check stock, price the lines, compute totals, number the invoice, lower stock, raise client debt |
| **Purchases** | `server/api/views.py` (`_create_purchase`) | In one transaction: raise stock, update buy price, number the supplier invoice |
| **Payments** | `server/api/views.py` (`_payment`) | Lowers a client's debt |
| **Invoicing rules** | `server/api/invoicing.py` | HT / VAT / TTC / stamp-duty totals (rounded to the millime) and yearly numbers FAC-2026-0001, ACH-2026-0001 |
| **Settings** | `server/api/views.py` (`_update_settings`) | Company details, VAT rate (0–100 %, default 0), prices TTC or HT, stamp duty |
| **Dashboard** | `server/api/views.py` (`_dashboard`) | Read-only summaries |
| **Serializers** | `server/api/serializers.py` | Database rows → camelCase JSON |
| **Error handler** | `server/api/middleware.py` | Turns every error on `/api/` into `{"error": "…"}` |
| **Models** | `server/api/models.py` | Product, Client, Order(+items), Purchase(+items), Settings, Counter |

```mermaid
C4Component
    title API server — components
    Container(web, "Web app", "React")
    ContainerDb(db, "Database", "SQLite")
    Container_Boundary(api, "API server (Django)") {
        Component(routes, "Routes", "urls.py")
        Component(auth, "Auth guard", "http.py", "12-hour signed token")
        Component(crud, "Catalogue and clients", "views.crud")
        Component(sales, "Sales", "views._create_order")
        Component(purch, "Purchases", "views._create_purchase")
        Component(pay, "Payments", "views._payment")
        Component(rules, "Invoicing rules", "invoicing.py", "Totals, VAT, numbering")
        Component(dash, "Dashboard", "views._dashboard")
    }
    Rel(web, routes, "JSON /api")
    Rel(routes, auth, "Every call except login")
    Rel(auth, crud, "")
    Rel(auth, sales, "")
    Rel(auth, purch, "")
    Rel(auth, pay, "")
    Rel(auth, dash, "")
    Rel(sales, rules, "Totals + FAC number")
    Rel(purch, rules, "Totals + ACH number")
    Rel(crud, db, "")
    Rel(sales, db, "One transaction")
    Rel(purch, db, "One transaction")
    Rel(pay, db, "")
    Rel(dash, db, "Read only")
```

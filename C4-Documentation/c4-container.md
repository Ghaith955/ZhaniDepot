# C4 Level 2 — Containers

Everything runs on the depot PC. In development, Vite serves the React app on port 5173 and forwards `/api` to Django on port 5000. In the packaged Windows folder, one Django process (waitress) serves both.

| Container | Technology | Responsibility | Code |
|---|---|---|---|
| **Web app** | React 18 + Vite, i18next (FR/EN/AR), Recharts, jsPDF | Screens, forms, charts, invoice PDF | `frontend/src/` |
| **API server** | Django + waitress, Python | JSON API, login tokens, totals and VAT, invoice numbering, stock and debt updates | `server/api/` |
| **Database** | SQLite file | All business data | `server/data/depot.sqlite3` |
| **Config** | `.env` file | Owner username, password hash, secret key | `server/.env` |
| **Launcher** | Bundled Python + `start.py` | Starts the server, opens the browser, makes shortcuts | `tools/release/` |

```mermaid
C4Container
    title Zhani Eaux — containers (one Windows PC)
    Person(owner, "Depot owner")
    System_Boundary(pc, "Depot PC") {
        Container(web, "Web app", "React + Vite", "Screens, charts, PDF invoices in FR/EN/AR")
        Container(api, "API server", "Django + waitress", "Business rules, login, numbering")
        ContainerDb(db, "Database", "SQLite", "Products, clients, orders, purchases, settings")
        Container(env, "Config", ".env", "Owner login hash + secret key")
        Container(launcher, "Launcher", "Python start.py", "Starts server, opens browser")
    }
    Rel(owner, web, "Uses", "Browser")
    Rel(web, api, "Calls", "JSON over HTTP /api, Bearer token")
    Rel(api, db, "Reads and writes", "Django ORM")
    Rel(api, env, "Checks login against")
    Rel(launcher, api, "Starts")
```

## API (all under `/api/`, token required except login)

`auth/login` · `products` · `products/:id` · `products/low-stock/list` · `clients` · `clients/:id` · `clients/:id/payment` · `clients/:id/orders` · `orders` · `purchases` · `invoices` · `settings` · `dashboard`

Full read/write table: [docs/backend-map.md](../docs/backend-map.md).

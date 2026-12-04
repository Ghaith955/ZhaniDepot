# Backend map — Zhani Eaux (زهاني للمياه)

Django + SQLite JSON API in `server/`. One file holds all the data: `server/data/depot.sqlite3`.
Code: models in `server/api/models.py`, routes in `server/api/urls.py`, handlers in `server/api/views.py`.

## Data model

```mermaid
erDiagram
    CLIENT ||--o{ ORDER : "places"
    ORDER ||--|{ ORDER_ITEM : "contains"
    PRODUCT ||--o{ ORDER_ITEM : "sold as"
    PURCHASE ||--|{ PURCHASE_ITEM : "contains"
    PRODUCT ||--o{ PURCHASE_ITEM : "bought as"

    PRODUCT {
        string name
        string category "water or soda"
        int units_per_pack
        decimal buy_price
        decimal sell_price
        int stock "in packs"
        int alert_threshold
    }
    CLIENT {
        string name
        string type "shop, coffeeshop, restaurant"
        string phone
        string address
        string tax_id "matricule fiscal"
        decimal balance "what the client owes"
    }
    ORDER {
        string invoice_number "FAC-2026-0001"
        string status
        decimal total_ht
        decimal total_vat
        decimal total_ttc
        decimal stamp_duty "timbre fiscal"
        decimal total
        decimal paid
    }
    ORDER_ITEM {
        int quantity
        decimal price "sell price at the time"
        decimal cost "buy price at the time"
    }
    PURCHASE {
        string invoice_number "ACH-2026-0001"
        string supplier "free text, no table"
        string supplier_ref
        decimal total
        decimal paid
    }
    PURCHASE_ITEM {
        int quantity
        decimal unit_cost
    }
```

Two tables stand alone:

- **Settings** (one row): company details printed on invoices, VAT rate (default 19 %), whether prices include VAT, stamp duty (default 1 DT).
- **Counter**: one running number per invoice prefix and year, used to number `FAC-…` and `ACH-…` invoices.

Deleting a client or a product keeps its old orders and purchases: the link becomes empty (`SET_NULL`) and the screens show "deleted client". Deleting an order or purchase deletes its lines.

## What each endpoint touches

Every route starts with `/api/`. All of them need a login token except `auth/login`.

```mermaid
flowchart LR
    subgraph API["/api/…"]
        L[auth/login]
        P[products · products/:id]
        LS[products/low-stock/list]
        C[clients · clients/:id]
        CP[clients/:id/payment]
        CO[clients/:id/orders]
        O[orders]
        PU[purchases]
        I[invoices]
        S[settings]
        D[dashboard]
    end
    ENV[(.env owner login)]
    PR[(Product)]
    CL[(Client)]
    OR[(Order + items)]
    PH[(Purchase + items)]
    ST[(Settings)]
    CN[(Counter)]

    L -. checks .-> ENV
    P --> PR
    LS -. reads .-> PR
    C --> CL
    CP -- "balance −" --> CL
    CO -. reads .-> OR
    O -- creates --> OR
    O -- "stock −" --> PR
    O -- "balance + unpaid" --> CL
    O -- next number --> CN
    O -. VAT, stamp .-> ST
    PU -- creates --> PH
    PU -- "stock +, buy price" --> PR
    PU -- next number --> CN
    I -. reads .-> OR
    I -. reads .-> PH
    S --> ST
    D -. reads .-> OR
    D -. reads .-> CL
    D -. reads .-> PR
```

| Endpoint | Methods | Reads | Writes |
|---|---|---|---|
| `auth/login` | POST | owner username + password hash from `server/.env` | nothing; returns a token |
| `products` | GET, POST | Product | Product |
| `products/:id` | GET, PUT, DELETE | Product | Product |
| `products/low-stock/list` | GET | Product where stock ≤ alert threshold | — |
| `clients` | GET, POST | Client | Client (an opening balance is allowed only at creation) |
| `clients/:id` | GET, PUT, DELETE | Client | Client (balance can't be edited here) |
| `clients/:id/payment` | POST `{amount}` | Client | Client: balance goes down by the amount |
| `clients/:id/orders` | GET | Order + items | — |
| `orders` | GET, POST | Order, Client, Product, Settings | new Order + items; each product's stock goes down; the client's balance goes up by what's unpaid; Counter +1 |
| `purchases` | GET, POST | Purchase, Product, Settings | new Purchase + items; each product's stock goes up and its buy price is updated; Counter +1 |
| `invoices` | GET | Orders and Purchases, merged newest first | — |
| `settings` | GET, PUT | Settings | Settings |
| `dashboard` | GET | Orders, Clients, Products | — |

Creating an order or a purchase runs inside one database transaction, so a failure halfway leaves stock, balances and invoice numbers unchanged.

## How login works

1. There is one account, the owner. Its username and a **hash** of its password live in `server/.env` (set with `manage.py set_owner`). The password itself is never stored.
2. `POST /api/auth/login` compares the username and checks the password against the hash. If both match, it returns a signed token.
3. The React app sends that token on every request as `Authorization: Bearer <token>`.
4. The token is signed with the server's `SECRET_KEY` and expires after **12 hours**. After that, the API answers 401 "Session expired" and the app goes back to the login page.
5. Errors on `/api/` always come back as JSON `{"error": "…"}`, which the app shows as-is.

## In plain words

The backend is a small, single-user bookkeeping engine. **Products** are what you sell, counted in packs. **Clients** are shops, cafés and restaurants, each with a running balance of what they owe.

- When you record an **order**, the server takes the packs out of stock, prices them with VAT and stamp duty, gives the order the next invoice number (`FAC-year-0001`, …), and adds anything left unpaid to the client's balance.
- When a client **pays**, their balance goes down.
- When you record a **purchase** from a supplier, the packs go back into stock and the product's buy price updates to the latest cost. The purchase gets its own number series (`ACH-year-0001`, …).
- **Invoices** isn't a separate table: it's orders and purchases listed together.
- The **dashboard** only reads; it never changes anything.

Everything sits in one SQLite file on the PC, behind one owner login that lasts 12 hours. In the packaged Windows version, the same Django server also serves the built React app, so the client opens a single address.

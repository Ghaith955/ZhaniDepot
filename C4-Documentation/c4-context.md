# C4 Level 1 — System context

**Zhani Eaux (زهاني للمياه)** is a stock, sales and invoicing app for one water and soft-drink depot. It runs on the depot's own Windows PC and needs no internet.

## People and outside systems

| Who / what | Role | How they use the system |
|---|---|---|
| **Depot owner** | The only user | Logs in, records sales to clients and purchases from suppliers, takes payments, prints invoices, watches stock and debts |
| **Clients** (shops, cafés, restaurants) | Buy packs on credit or cash | Never touch the app; they receive printed invoices (FAC-…) and pay the owner |
| **Suppliers** | Deliver stock | Never touch the app; their deliveries are entered as purchases (ACH-…) |
| **Web browser** on the PC | Shows the app | Opens `http://127.0.0.1:<port>` |
| **Printer / PDF viewer** | Output | Invoices are generated as PDF in the browser |

```mermaid
C4Context
    title Zhani Eaux — system context
    Person(owner, "Depot owner", "Runs the depot; the only account")
    Person_Ext(client, "Client", "Shop, café or restaurant")
    Person_Ext(supplier, "Supplier", "Delivers water and soda packs")
    System(app, "Zhani Eaux", "Stock, sales, debts and invoices — offline on one PC")
    Rel(owner, app, "Records sales, purchases and payments", "Browser")
    Rel(app, client, "Printed sales invoice FAC-…", "PDF")
    Rel(supplier, owner, "Delivers stock + supplier invoice")
    Rel(client, owner, "Pays what they owe")
```

## Main user journeys

1. **Sell:** pick a client → add products and quantities → enter what was paid → the app removes stock, adds the unpaid part to the client's debt and numbers the invoice → print it.
2. **Get paid:** open a client → enter an amount → their debt goes down.
3. **Restock:** record a supplier delivery → stock goes up and the product's buy price updates.
4. **Check the day:** dashboard shows today's and this month's sales, profit, collection rate, low stock and who owes money.

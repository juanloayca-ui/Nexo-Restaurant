# Operating guide

This guide describes the generic workflow. Individual deployments should add their own private operating procedures.

## Front of house

1. Open the room view.
2. Select a table.
3. Add products and optional preparation notes.
4. Send the draft items to the kitchen.
5. Mark delivered items when they reach the table.
6. Mark the table for payment and close it after payment is confirmed outside the system.

Nexo Restaurant records order totals but does not process payments or issue tax receipts.

## Kitchen

Open `/cocina` on the kitchen display. Tickets refresh automatically and are ordered by age. The kitchen action marks that a ticket left the kitchen; delivery to the table remains a separate front-of-house action.

## Menu administration

Use `/carta` to create and edit products, categories, prices, availability, and dish photos. This route is administrative and must not be exposed without access control.

## Sales and expenses

- `/ventas` provides sales summaries and spreadsheet export.
- `/gastos` records expenses.
- `/gastos/panel` reports expenses.
- `/gastos/productos` manages expense categories and products.

These routes may contain commercially sensitive and personal information. Restrict access appropriately.

## Connectivity

The application requires network access. Keep an offline operating procedure available for connectivity failures.

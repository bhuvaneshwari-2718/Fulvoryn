# Database

MySQL 8.4 and Flyway manage relational integrity. `V1__commerce.sql` defines commerce tables, `V2__catalog.sql` seeds the original six products and five warehouses, and `V3__outbox.sql` adds the event transport records. `V4__inventory_audit.sql` records an administrator’s stock changes with the actor and reason.

| Relationship | Purpose |
| --- | --- |
| Account → cart lines → product | Customer-owned cart, one row per SKU |
| Account → warehouse assignment → warehouse | Explicit warehouse-manager scope |
| Warehouse → inventory ← product | One availability counter pair per SKU and hub, checked against invalid reservations |
| Account → customer order → order lines | Owner, price snapshot, allocation decision and delivery details |
| Order → shipment → shipment lines | Independent warehouse tasks and line quantities |
| Order → order event, event outbox, processed event | Actor timeline, retryable delivery and receipt deduplication |

Checkout locks the customer row before touching the cart. It locks the small network inventory in warehouse/SKU order before allocation so simultaneous checkouts cannot plan against the same available units. This intentionally serializes inventory planning on the demo dataset. Money uses decimal values in rupees. Shipment updates lock the parent order first and accept an expected shipment status to reject stale actions.

`V5__customer_catalog.sql` adds 24 parent products, four independently stocked variant SKUs and customer-owned profile, wishlist and saved-address records. It adds inventory rows without overwriting existing counts.

`V6__login_sessions.sql` adds session expiry and revocation plus refresh credential digests. Used digests stay with their session until expiry so replay can be detected.

`V7__payment_ledger.sql` records charge and refund outcomes and backfills charge outcomes from the previous synchronous checkout states. Cancellation restores quantities from the original shipment lines.

`V8__customer_returns.sql` records item-level requests against the original order line. Order-level locking serializes eligibility and refunds. Approved refunds record the original merchandise unit price without shipping charges. Returns do not add stock before a future warehouse disposition step.

`V9__warehouse_transfers.sql` records dispatched and received stock, warehouse endpoints, quantities, and actors. Dispatch debits only available source stock. Receipt credits destination inventory once, even when simultaneous requests arrive.

`V10__checkout_reservations.sql` persists per-SKU checkout allocations and payment reconciliation deadlines. Background processing locks the pending order before finalizing a payment and reads inventory lines in warehouse/SKU order. Transactional settlement updates stock, the ledger, order status and outbox together.

`V11__allocation_policies.sql` adds immutable policy versions and a single active pointer. New orders link to the exact policy used at checkout and record their effective delivery limit and promised delivery timestamp. Older orders retain their decision snapshots.

`V12__inventory_history.sql` adds the movement journal and alert state. It seeds current low-stock alerts without rewriting historical inventory. `V13__administrative_management.sql` adds account/product visibility flags and an administrative change audit.

`V14__return_logistics.sql` adds the return destination, parcel reference and warehouse inspection. It derives destinations for eligible historical returns without replacing their ledger entries. `V15__event_operations.sql` adds the stock-alert outbox and durable dead-letter records keyed by Kafka topic, partition and offset.

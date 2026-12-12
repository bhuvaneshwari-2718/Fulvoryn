# Architecture

Nginx serves the React build and forwards same-origin `/api/` requests to Spring Boot. The browser holds its short-lived access token and rotating refresh credential in memory. MySQL stores login sessions and refresh credential digests. Every authenticated request checks that its session is active. Spring Security validates the signature, issuer, expiry, and endpoint role. SQL scopes customer data to the token subject and warehouse tasks to explicit assignments. Redis bounds authentication attempts per connecting peer and action.

The catalog reads through Spring Data JPA and Hibernate. Commerce writes use Spring transactions and parameterized JdbcClient SQL so stock locks and guarded updates are explicit. Flyway manages migrations. MySQL owns the catalog, carts, orders, stock, shipments, order timeline, and transactional outbox.

Checkout takes a consistent warehouse snapshot under inventory locks and invokes the allocation engine already used by the Fulfilment Lab. The Lab still operates on independent fictional inputs. Sandbox approval converts the reservation into a stock deduction and creates shipments. Decline and a simulated timeout release it within the same transaction and keep the cart. The sandbox provider returns deterministic payment references and outcomes to the ledger. A pre-pick cancellation locks the order against warehouse advances, records a full sandbox refund and restores the allocated stock. Deferred sandbox checkout persists the inventory reservation and payment deadline together. A reconciler settles due outcomes under the pending order lock. Expiry takes precedence over settlement when the deadline has elapsed. The order stores the evaluated candidates and decisions as JSON and links to its immutable production policy version. Checkout combines the requested and configured delivery limits and records an estimated delivery deadline for the selected route.

After transaction commit, a scheduled publisher sends outbox envelopes to Kafka. Publication can retry, and a crash between send and commit can produce duplicates. The consumer deduplicates durable inbox rows by event ID. The consumer records receipt instead of mutating order state. No exactly-once claim is made.

The Kafka consumer retries processing errors twice at one-second intervals by default. Set `FULVORYN_KAFKA_RETRY_ATTEMPTS` and `FULVORYN_KAFKA_RETRY_DELAY_MS` on the API to adjust the policy. Invalid JSON and unsupported schema versions go directly to `fulvoryn.order-events.v1.DLT`. A failed dead-letter send is surfaced to the listener so the source record can be retried. Automated replay and alerting remain pending.

Inventory mutations use a shared ledger inside the same transaction as the stock change. Movement rows record the previous and new quantities, actor, origin operation and reference. Low-stock alerts open when availability crosses down to three or fewer units and resolve when availability rises above three. Operations can inspect stock history across warehouses. Warehouse history remains assignment-scoped.

## Return logistics and event operations

```mermaid
flowchart LR
  Web["React storefront and workspaces"] --> Nginx
  Nginx --> API["Spring Boot API"]
  API --> MySQL[("MySQL orders, inventory and audit records")]
  API --> Redis[("Redis sign-in throttling")]
  MySQL --> Publisher["Transactional outbox workers"]
  Publisher --> Kafka
  Kafka --> Inbox["Idempotent inbox and alert consumer"]
  Inbox --> MySQL
  Kafka --> DLT["Dead-letter topics"]
  DLT --> Inspect["Admin inspection and canonical replay"]
  Inspect --> MySQL
```

A return is routed to a warehouse that shipped the SKU. The customer can record a parcel reference, or an administrator can record a manual receipt. An assigned manager records the final inspection after receipt and refund. A sellable return adds stock once under a row lock. A write-off records the inspection without increasing inventory.

Inventory commits append Kafka stock-alert events when available stock crosses the alert threshold. Consumers keep the first delivery timestamp for each event ID. Order events correlate by order ID, and stock events correlate by warehouse and SKU. Administrators can requeue the canonical outbox record for an inspected dead letter. Replayed broker payloads never replace stored event content.

Login throttling keeps a peer-wide limit of 60 attempts per minute and a tighter limit of 15 per normalized account and peer. Registration and refresh retain their separate limits. Hosted proxy trust and multi-replica key rotation remain deployment checks.

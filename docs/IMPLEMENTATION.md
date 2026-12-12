# Implementation checklist

- [x] Preserve the Lab and the deterministic Java allocation engine.
- [x] Add Flyway, MySQL, JPA-backed catalog and role-scoped bearer authentication.
- [x] Add persistent cart, shared multi-warehouse allocation, synchronous sandbox checkout and immediate reservation compensation.
- [x] Add assigned warehouse picking, packing, dispatch and delivery, customer tracking and database-backed order counts.
- [x] Add Redis authentication throttling, a Kafka outbox publisher and a deduplicating event inbox.
- [x] Add the administrative inventory view, low-stock filter and audited stock adjustment.
- [x] Configure the five-service Compose stack, reverse proxy and health checks.

- [x] Add 30 catalog products, SKU-level variants, original imagery, product routes, wishlist, profile and saved addresses.

- [x] Configure durable JWT key rings and key rotation, refresh-token rotation and replay detection, and server-side logout.

- [x] Add read-only delivery quotes, a sandbox payment provider and ledger, timeout compensation, and pre-pick cancellation with a full sandbox refund.

- [x] Configure Kafka retries and dead-letter routing and verify unsupported-schema quarantine on a real broker.

- [x] Add Lab delivery limits, standalone warehouse capacity and scoring details, and a weighted strategy chart.

- [x] Publish runtime OpenAPI schemas and authorization metadata.

- [x] Add post-delivery return requests, administrator receipt or rejection, and idempotent partial merchandise refunds.

- [x] Add warehouse-scoped inventory, transfer dispatch and receipt, and movement history for transfers.

- [x] Persist deferred sandbox payment holds and reconcile delayed approval, decline and expiry.

- [x] Version production allocation policies, apply order delivery limits, and expose persisted candidate comparisons.

- [x] Add operations order and shipment search, inventory drill-downs, stock movement history, and transactional low-stock alert state.
- [x] Add administrative account status and role changes, product creation and visibility controls, and warehouse operating settings.

- [x] Exercise payment settlement during a transient Kafka outage and verify queued event delivery after recovery.
- [x] Verify and capture desktop and mobile views for all five application experiences in Linux.

- [x] Add audited administrative warehouse assignments that apply to live warehouse sessions.
- [x] Track return parcels, inspect at the assigned warehouse, and restock sellable returns once.
- [x] Deliver deduplicated stock alerts through Kafka and expose shipment, payments and on-time delivery analytics.
- [x] Correlate event delivery and enable administrator-only replay from the original outbox.

- [x] Run the React component suite, API acceptance suite, Playwright walkthrough, and automated accessibility checks at desktop and mobile widths.

## Outstanding release checks

- Windows Docker Desktop startup has not been run in this Linux environment. The bundled cloud build hit disk exhaustion, while Linux Compose with host-built artifacts passed its health checks.
- Full Java dependency vulnerability scanning remains pending because the cloud proxy blocks the OSV and NVD feeds.
- The shared environment contains the written design requirements. Pixel comparison against a separate approved mockup image was not available.
- Hosted per-client proxy trust and live JWT key rotation across replicas require a hosted deployment.
- Return parcel references are recorded manually. No external carrier, label purchase, or pickup service is configured.

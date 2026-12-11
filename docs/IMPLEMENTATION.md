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

## Remaining acceptance work

| Area | Outstanding work |
| --- | --- |
| Security | Warehouse assignment administration, expanded authorization coverage, live rolling-rotation verification across replicas, and trusted per-client proxy rate limits for hosted use. |
| Catalog and customer experiences | Add return shipping logistics, warehouse inspection and disposition. |
| Payments and inventory | Add event-driven delivery for low-stock notifications. External provider integration is outside the sandbox workflow. |
| Operations, Warehouse and Admin | Add warehouse assignment administration, remaining dashboard analytics and management modules, and warehouse return inspection and disposition. |
| Kafka and auditing | Add operational alert consumers, richer event tracing, and dead-letter replay tooling. |
| Lab and release | Add comprehensive error response examples, full JUnit integration and frontend component suites, role-wide accessibility review and browser coverage, Java dependency audit, Windows Docker Desktop verification, and a PR after acceptance. |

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

## Remaining acceptance work

| Area | Outstanding work |
| --- | --- |
| Security | Remaining admin endpoints, expanded authorization coverage, live rolling-rotation verification across replicas, and trusted per-client proxy rate limits for hosted use. |
| Catalog and customer experiences | Add return shipping logistics, warehouse inspection and disposition. |
| Payments and inventory | Add unified inventory movement history and proactive low-stock alerts. External provider integration is outside the sandbox workflow. |
| Operations, Warehouse and Admin | Extend operations beyond order counts and warehouse beyond shipment tasks. Add detailed order and shipment search, candidate and policy inspection, changeable/versioned policies, dashboard drill-downs, administrative and operations inventory drill-downs, and the remaining Administration Console modules. |
| Kafka and auditing | Add operational alert consumers, richer event tracing, dead-letter replay tooling and transient broker failure verification. |
| Lab and release | Add order-level service promises and configurable production policies, comprehensive error response examples, full JUnit integration and frontend component suites, role-wide accessibility review and browser coverage, Java dependency audit, Windows Docker Desktop verification, and a PR after acceptance. |

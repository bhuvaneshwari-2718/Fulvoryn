# Implementation checklist

- [x] Inspect the checkout and toolchain, then define the first integrated workflow.
- [x] Establish the Java 21 API and React client, then implement and verify isolated allocation simulations.
- [ ] Add MySQL/Flyway, authentication, refresh sessions and scoped roles.
- [ ] Add catalog, inventory, cart and transactional reservations. Integrate checkout with the same allocation engine.
- [ ] Add sandbox payments and compensation, shipments, transfers, returns and refunds.
- [ ] Add the Kafka outbox, idempotent consumers, retry/dead-letter handling, and justified Redis use.
- [ ] Complete the storefront, operations control tower, warehouse workspace and administration console.
- [ ] Expand the lab to policy and capacity overrides, then verify all workflows with integration, concurrency and browser tests.
- [ ] Complete Compose, Nginx, CI and operational, interview and resume documentation.

The lab also has a local smoke test, a CI workflow, and a two-service Compose definition. Full-platform deployment and the remaining documentation depend on the outstanding modules.

## Remaining acceptance work

| Area | Outstanding work |
| --- | --- |
| Data and security | Design the MySQL schema and ER diagram, add Flyway and repeatable transactional fixtures, implement password and token lifecycle, rate limits, CSRF/CORS policies, resource ownership and warehouse scope. |
| Commerce | Add at least 30 products and variants, storefront navigation and product photography, catalog search and filtering, persisted wishlist and cart, addresses, server-priced checkout, order history and tracking. |
| Inventory and payment | Add atomic stock reservation and expiry, deterministic sandbox payment and callback deduplication, payment and cancellation compensation, reconciliation, partial returns and refunds. Prove race handling against MySQL. |
| Fulfilment | Connect checkout to the Java engine. Persist candidates, decisions, policy versions and explanations. Model service levels, tasks, shipment transitions, transfers and inventory movements. |
| Events and workspaces | Add Kafka outbox and idempotent consumers, retry/dead-letter processing, event tracing, scoped warehouse operations, database-backed metrics, administrative controls and audit logs. Add Redis where a concrete caching or rate-limiting use is established. |
| Lab refinements | Add individual score contributions, richer candidate comparisons, promised service-level constraints, and strategy charts. |
| Release verification | Add OpenAPI, full integration and concurrency suites, storefront and workspace browser coverage, complete infrastructure, dependency scanning for Java, and the remaining deployment, interview and resume documentation. |

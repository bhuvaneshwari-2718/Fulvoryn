# Testing

Use a fresh, separately named Compose project for integration tests. The test fixtures place orders and consume stock. Existing application volumes should remain attached to their own project.

```bash
mvn -B -f backend/pom.xml verify
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run build
```

The CI workflow runs the Compose health checks, customer and authorization API cases, OpenAPI contract test, browser flows, return and transfer tests, and Kafka delivery and dead-letter checks. With Compose running and the demo password exported, run the deferred payment cases with:

```bash
node --test frontend/scripts/reconciliation-api.cjs
```

Set `FULVORYN_URL` if the local Docker port differs from 8080. The deferred tests cover concurrent submission of one request ID, single capture and refund, an observable reservation hold, timeout recovery, and declined payment compensation. The test suite uses the real MySQL database and the sandbox provider. Browser scripts use Playwright and accept `FULVORYN_CHROMIUM` for a supplied Chromium executable.

A complete Java dependency audit and independent Windows Docker Desktop run remain pending. The cloud build can package host-built artifacts using `FULVORYN_BUILD_TARGET=prebuilt`. Leave persisted data intact when rebuilding.

Run `node --test frontend/scripts/policies-api.cjs` to verify production policy publication, stale-update rejection, historical order inspection, and delivery promises. This test changes the active policy temporarily and should run in the isolated test project.

The enterprise checks use `workspaces-api.cjs` for order and shipment search, movement history, alert transitions and cross-warehouse scope, and `directory-api.cjs` for account revocation, catalog visibility and warehouse settings. Run the scripts sequentially when they share demo accounts.

## Transient Kafka outage check

Set `COMPOSE_PROJECT_NAME` and `FULVORYN_URL` for a disposable, already running test project, then run `bash scripts/verify-broker-outage.sh`. The check stops only that project's Kafka service. It verifies that a deferred sandbox payment settles once while Kafka is offline and that the committed events reach the inbox after restarting Kafka. The script preserves all volumes.

The acceptance run passed 10 Java tests and 22 distinct live API cases across the verified phases. Playwright verified the five application experiences, including checkout, warehouse dispatch and receipt, customer returns, operations inspection, policy publication and directory settings. The storefront and Lab were checked at five viewport widths, and the operational workspaces were captured and checked for overflow at 375px. All five Linux Compose services became healthy with host-built artifacts. Frontend audit reported zero known npm vulnerabilities. A full Java dependency audit and Windows Docker Desktop verification remain pending.

# Testing

Use a fresh, separately named Compose project for integration tests. The test fixtures place orders and consume stock. Existing application volumes should remain attached to their own project.

```bash
mvn -B -f backend/pom.xml verify
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run test
npm --prefix frontend run build
```

The CI workflow runs the Compose health checks, customer and authorization API cases, OpenAPI contract test, browser flows, return and transfer tests, and Kafka delivery and dead-letter checks. With Compose running and the demo password exported, run the deferred payment cases with:

```bash
node --test frontend/scripts/reconciliation-api.cjs
```

Set `FULVORYN_URL` if the local Docker port differs from 8080. The deferred tests cover concurrent submission of one request ID, single capture and refund, an observable reservation hold, timeout recovery, and declined payment compensation. The test suite uses the real MySQL database and the sandbox provider. Browser scripts use Playwright and accept `FULVORYN_CHROMIUM` for a supplied Chromium executable.

The project owner verified Windows Docker Desktop startup. A complete Java dependency audit remains pending. The cloud build can package host-built artifacts using `FULVORYN_BUILD_TARGET=prebuilt`. Leave persisted data intact when rebuilding.

Run `node --test frontend/scripts/policies-api.cjs` to verify production policy publication, stale-update rejection, historical order inspection, and delivery promises. This test changes the active policy temporarily and should run in the isolated test project.

The enterprise checks use `workspaces-api.cjs` for order and shipment search, movement history, alert transitions and cross-warehouse scope, and `directory-api.cjs` for account revocation, catalog visibility and warehouse settings. Run the scripts sequentially when they share demo accounts.

## Transient Kafka outage check

Set `COMPOSE_PROJECT_NAME` and `FULVORYN_URL` for a disposable, already running test project, then run `bash scripts/verify-broker-outage.sh`. The check stops only that project's Kafka service. It verifies that a deferred sandbox payment settles once while Kafka is offline and that the committed events reach the inbox after restarting Kafka. The script preserves all volumes.

## Release audit commands

With an isolated Compose project healthy and its demo password exported, run:

```bash
node --test --test-concurrency=1 frontend/scripts/*-api.cjs
node frontend/scripts/commerce-browser.cjs
node frontend/scripts/accessibility-browser.cjs
node frontend/scripts/smoke.cjs
bash scripts/verify-events.sh
bash scripts/verify-dead-letter.sh
bash scripts/verify-broker-outage.sh
```

The API suite runs sequentially because tests share demo accounts, stock and allocation policies. It verifies real MySQL transactions and sends failed or repeated events to the real Kafka broker. The React suite uses Vitest, Testing Library and jsdom.

The final Linux run passed 10 Java tests, 25 live API cases, and 4 React component tests. Frontend lint, type checking, and production packaging passed. The npm audit reported zero known vulnerabilities after the Vitest update. The Playwright walkthrough and Lab scenarios passed. The accessibility script reported no axe violations for the selected WCAG A/AA rules on the five tested screens at 375px and 1440px, and keyboard activation of the skip link reached the main content. This covers the tested screens and rules.

All five services passed Linux Compose health checks using host-built artifacts. A separate bundled source-build attempt exhausted the cloud builder's disk. The project owner verified Windows Docker Desktop startup. OSV and NVD returned proxy denials, so the full Java audit remains outstanding.

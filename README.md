# Fulvoryn

### Intelligent Commerce & Fulfilment Orchestration Platform

**Every Order. The Optimal Route.**

An enterprise-inspired Java Full Stack application featuring intelligent multi-warehouse fulfilment, explainable allocation algorithms, inventory optimization and event-driven order management.

## Watch the demo

[![Watch the 60-second Fulvoryn walkthrough](docs/demo/fulvoryn-demo-thumbnail.jpg)](https://bhuvaneshwari-2718.github.io/Fulvoryn/)

[**Watch Demo**](https://bhuvaneshwari-2718.github.io/Fulvoryn/) · 60 seconds · 1080p · [Download MP4](docs/demo/Fulvoryn-Demo.mp4)

Follow a sandbox order split across two warehouses, then see shipment fulfilment, live operations metrics, inventory administration, and the Fulfilment Lab.

## Technology Stack

Java 21 | Spring Boot | Spring Security | React | TypeScript | MySQL | Redis | Apache Kafka | Docker

## Project Status

Under development.

## Fulfilment Lab

The lab compares six allocation strategies against the same order and five fictional warehouse inventories. Change the destination, basket, warehouse availability, stock, capacity, shipping rates and policy weights, then inspect the Java engine's selected shipments and inventory shortfalls. Runs are isolated in memory and need no credentials.

- [Allocation model and API](docs/ALLOCATION_ENGINE.md)
- [Delivery checklist and remaining scope](docs/IMPLEMENTATION.md)
- [Desktop walkthrough capture](docs/images/lab-desktop.png)
- [Mobile walkthrough capture](docs/images/lab-mobile.png)

## Run with Docker Desktop

Use PowerShell from the repository root. Copy the local environment template if you want the demo accounts. The template values are demo-only and the host port binds to loopback.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d --wait
```

Open [http://localhost:8080](http://localhost:8080) **on the same machine that ran Docker**. The root opens the Fulfilment Lab. The Storefront has 30 products with original catalog imagery, variant detail pages, and customer wishlist, profile and saved addresses. The warehouse, operations and administrator demo accounts open their own workspaces after sign-in.

| Experience | Demo email |
| --- | --- |
| Customer | `shopper@fulvoryn.example` |
| Mumbai warehouse manager | `warehouse@fulvoryn.example` |
| Delhi warehouse manager | `delhi-warehouse@fulvoryn.example` |
| Operations manager | `operations@fulvoryn.example` |
| Administrator | `admin@fulvoryn.example` |

All demo accounts use `FulvorynLocal2026!` with the provided template. The password seeds accounts once. Do not use these demo credentials outside a local installation. MySQL, Redis and Kafka have named volumes. Use `docker compose down` to stop without deleting those data volumes.

Cloud loopback addresses are internal to the cloud machine. This Cloud environment advertises SSH and has no configured HTTP preview. A hosted cloud link requires an HTTP preview for the app port in **Edit Environment → HTTP Previews** and a listener reachable on that port.

## Verify

- Backend: `mvn -B -f backend/pom.xml verify`.
- Frontend: `npm --prefix frontend ci`, then `npm --prefix frontend run lint` and `npm --prefix frontend run build`.
- From the root, set `FULVORYN_DEMO_PASSWORD` for the test process and run `node --test frontend/scripts/commerce-api.cjs` against a fresh, disposable demo database. The tests create orders and consume inventory.
- Install Chromium with `cd frontend; npx playwright install chromium`, then run `node scripts/commerce-browser.cjs` from that directory. Set `FULVORYN_URL` to override the default local Docker URL, `FULVORYN_CHROMIUM` for existing Chromium, and `FULVORYN_SCREENSHOT_DIR` to save captures.

See [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [API](docs/API.md), [interview guide](docs/INTERVIEW_GUIDE.md), and [continuation checklist](docs/IMPLEMENTATION.md).

## Verified captures

[Storefront](docs/images/storefront.png) · [Warehouse](docs/images/warehouse.png) · [Operations](docs/images/operations.png) · [Administration](docs/images/administration.png)

The restricted cloud Docker builder could not resolve Maven Central while building inside a container. The cloud verification built artifacts on the host, then ran the same five services with `FULVORYN_BUILD_TARGET=prebuilt`. The project owner verified that the bundled Compose build starts on Windows Docker Desktop.

Deferred checkout keeps stock reserved while the sandbox payment is pending. Choose a delayed approval, delayed decline, or expiry in checkout and watch Order History for the outcome. The pending order owns its basket, so new cart changes are unaffected when the worker settles. See [Testing](docs/TESTING.md).

Operations can search orders and shipments, inspect stored allocation decisions, and drill down into stock history and open low-stock alerts. Administrators can manage non-administrator accounts, products, warehouse operating settings and production allocation policy versions.

### Responsive screenshots

| Workspace | Desktop | Mobile |
| --- | --- | --- |
| Storefront | [Desktop](docs/images/storefront.png) | [Mobile](docs/images/storefront-mobile.png) |
| Operations | [Desktop](docs/images/operations.png) | [Mobile](docs/images/operations-mobile.png) |
| Warehouse | [Desktop](docs/images/warehouse.png) | [Mobile](docs/images/warehouse-mobile.png) |
| Administration | [Desktop](docs/images/administration.png) | [Mobile](docs/images/administration-mobile.png) |
| Fulfilment Lab | [Desktop](docs/images/lab-desktop.png) | [Mobile](docs/images/lab-mobile.png) |

Operations can monitor correlated Kafka delivery and stock-alert transitions. Administrators can audit warehouse assignments and inspect dead letters before replaying a matching original event. Customers can record a return parcel reference, and assigned warehouse managers can restock or write off inspected returns.

[Architecture and event flow](docs/ARCHITECTURE.md) · [Database and migrations](docs/DATABASE.md) · [Testing](docs/TESTING.md) · [Interview guide](docs/INTERVIEW_GUIDE.md) · [Resume summary](docs/RESUME.md)

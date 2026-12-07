# Fulvoryn

### Intelligent Commerce & Fulfilment Orchestration Platform

**Every Order. The Optimal Route.**

An enterprise-inspired Java Full Stack application featuring intelligent multi-warehouse fulfilment, explainable allocation algorithms, inventory optimization and event-driven order management.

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

### Run locally

With Java 21, Maven 3.9+, and Node.js 24 installed, run these commands from separate terminals at the repository root.

```sh
mvn -f backend/pom.xml package
java -jar backend/target/fulvoryn-0.1.0.jar --server.address=127.0.0.1 --server.port=8090
```

```sh
cd frontend
npm ci
npm run dev -- --port 3000 --strictPort
```

Open `http://localhost:3000`. For Compose, build the backend JAR and frontend distribution first with `mvn -f backend/pom.xml package` and `npm --prefix frontend run build`. Then run `docker compose up --build` to package those artifacts in the Java and Nginx runtime images. Stop any local development server first to free port 3000.

### Verify

```sh
mvn -B -f backend/pom.xml verify
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend audit
```

With both services running, install the browser with `cd frontend && npx playwright install chromium`, then run `npm run smoke` from that directory. Set `FULVORYN_CHROMIUM` to use installed Chromium or `FULVORYN_SCREENSHOT_DIR` to keep browser captures.

### Current scope

This branch implements the isolated Fulfilment Lab. Checkout, persistence, role-based access and the other application workspaces are pending. The fixture inventory and estimated rates represent a fictional network.

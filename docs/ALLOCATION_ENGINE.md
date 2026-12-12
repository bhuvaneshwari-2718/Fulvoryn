# Allocation engine

`AllocationEngine` accepts a basket and a warehouse snapshot. The Spring MVC `SimulationController` builds the snapshot from five editable warehouse fixtures and exposes two endpoints.

| Method | Path | Contract |
| --- | --- | --- |
| GET | `/api/lab/scenarios` | Six named fixtures and validated simulation inputs |
| POST | `/api/lab/simulate` | Accepts a fixture-shaped input and returns candidate eligibility plus six decisions |

Input contains a destination, a map of requested product quantities, the availability, capacity, stock and rupee base rate of each warehouse, and three integer weights totaling 100. Invalid quantities, unknown fixture names, missing warehouses and invalid weights return HTTP 400.

## Feasibility and scoring

Warehouses are filtered by operational status, nonzero processing capacity and relevant inventory. For each of the at most 32 subsets, a flow graph connects the source to each warehouse by processing capacity, then connects warehouses to products by stock. Product-to-sink edges encode demand. Breadth-first augmenting paths maximize allocated units in each subset. Residual edges permit earlier assignments to be undone when a constrained product needs the capacity.

Strategies rank the computed feasible plans by unfulfilled units first. The strategy-specific comparator then uses route order, latest arrival, shipping cost, relevant stock, a weighted score, or shipment count. Warehouse names, sorted product names and a fixed graph traversal make the output deterministic. Baseline uses the first warehouse alphabetically that can fill the basket, falling back to the fewest shipments when splitting is necessary.

Shipping uses a base fee plus ₹0.04 per straight-line kilometre per used warehouse, rounded half-up to two decimal places. Estimated days equal one day plus distance divided by 650 km, rounded up. The order's estimate is the latest shipment arrival. These are schematic estimates.

Balanced scoring adds weighted cost, days and shipment count. Cost and days are divided by the respective maximum across evaluated plans. Shipment count is divided by the number of eligible warehouses. A zero denominator contributes zero. Lower scores rank first.

The flow proves the maximum allocatable quantity per subset within this model. A single deterministic flow is evaluated per subset. Strategies that reward a particular allocation among equally feasible flows, such as highest relevant stock, are limited to the resulting candidate set. The lab models neither road routing nor promised service levels.

## Isolation

Each request computes its result in memory. There is no transactional data store behind this version of the lab, so no order, inventory or payment records can change during a run.

The Lab accepts an optional maximum delivery time of one to thirty days. Warehouses that exceed the limit are excluded before flow planning. A candidate row reports what that hub can allocate by itself and its weighted contributions on the same scale as the plan scores. The strategy chart compares the weighted scores, with fulfilment quantity taking priority over the displayed score. Checkout uses the unconstrained engine entry point for now.

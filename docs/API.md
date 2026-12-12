# API

All paths are served through the same Nginx origin. Protected requests send an Authorization bearer token. Roles and ownership are checked on the server.

| Endpoints | Access and behavior |
| --- | --- |
| GET `/api/catalog`, `/api/catalog/{sku}`, `/api/catalog/destinations` | Public. Search, category filter, zero-based pagination, product details and supported delivery cities. |
| POST `/api/auth/register`, `/api/auth/login` | Public, rate limited. Accept email and password. Registration creates customers only. |
| POST `/api/auth/refresh`, POST `/api/auth/logout` | Refresh rotates the submitted credential. Logout uses the access token and revokes its login session. Reusing a consumed refresh credential revokes that session. |
| GET `/api/shop/cart`, PUT `/api/shop/cart/{sku}` | Customer. Quantity zero removes the row. |
| GET/PUT `/api/shop/profile`, GET/POST `/api/shop/addresses`, PUT/DELETE `/api/shop/addresses/{id}`, GET `/api/shop/wishlist`, PUT/DELETE `/api/shop/wishlist/{sku}` | Customer-only profile, address book and wishlist. Address IDs are scoped to the authenticated owner. |
| POST `/api/shop/checkout` | Customer. Accepts a UUID request ID, destination, delivery address and APPROVE, DECLINE or TIMEOUT for immediate sandbox outcomes. ASYNC_APPROVE, ASYNC_DECLINE and ASYNC_TIMEOUT create a pending order; read order details for settlement. Retries with the same customer/request ID return the existing order. |
| GET `/api/shop/delivery-quote?destination=…` | Customer. Uses current stock and the active policy without reserving stock. An optional maximumDays sets a stricter delivery constraint. |
| POST `/api/shop/orders/{id}/cancel` | Customer. Cancels an owned order still awaiting picking, restores stock and records a sandbox refund. Repeat requests return the existing cancellation. |
| GET `/api/shop/orders`, `/api/shop/orders/{id}` | Customer. Returns owned orders, shipment estimates, payment activity and timeline. |
| GET `/api/warehouse/tasks`, POST `/api/warehouse/tasks/{id}/advance` | Warehouse manager. Advance requires the current status and an assigned warehouse. |
| GET `/api/operations/metrics` | Operations manager. Returns live counts grouped by order status. |
| GET `/api/admin/inventory`, GET `/api/admin/inventory/audit`, PUT `/api/admin/inventory/{warehouse}/{sku}` | Administrator. Query inventory and low-stock rows, inspect stock adjustments, and adjust counts with an expected previous quantity and a reason. |
| GET `/api/lab/scenarios`, POST `/api/lab/simulate` | Public. Isolated test fixtures and allocation simulation. |
| GET/POST `/api/shop/orders/{order}/returns` | Customer. Inspect eligibility and request a return for an owned delivered order item. |
| GET `/api/admin/returns`, PUT `/api/admin/returns/{returnId}` | Administrator. Inspect the queue and resolve requests with RECEIVE or REJECT. Receipt records a partial merchandise refund. |
| GET `/api/warehouse/inventory`, POST `/api/warehouse/transfers`, PUT `/api/warehouse/transfers/{transfer}/receive` | Warehouse manager. Inspect assigned stock and related transfers. Dispatch from an assigned source using a request UUID, then receive at the assigned destination. |

| GET/POST `/api/admin/allocation-policies` | Administrator. Read history or publish a version using the expected active version. |
| GET `/api/operations/allocation/{order}` | Operations. Inspect the stored policy, promise and candidate decision JSON for an order. |
| GET `/api/operations/orders`, `/api/operations/orders/{order}`, `/api/operations/shipments` | Operations. Search by ID or city and status, and view shipment, payment and timeline details. |
| GET `/api/operations/inventory`, `/api/operations/inventory/{warehouse}/{sku}/history` | Operations. Inventory search, open low-stock alerts and stock movement history. |
| GET `/api/warehouse/inventory/{warehouse}/{sku}/history` | Warehouse manager. View history for an assigned warehouse. |
| GET/PUT `/api/admin/directory/accounts`, GET/POST/PUT `/api/admin/directory/products`, GET/PUT `/api/admin/directory/warehouses`, GET `/api/admin/directory/audit` | Administrator. Directory PUTs target a resource ID or SKU. Account changes revoke sessions. |
| GET/PUT `/api/admin/directory/accounts/{id}/warehouses` | Administrator. Replace a warehouse manager's assignment set and audit additions and removals. |
| PUT `/api/shop/orders/{order}/returns/{returnId}/dispatch` | Customer. Record the parcel reference for an owned return. |
| GET `/api/warehouse/returns`, PUT `/api/warehouse/returns/{returnId}/inspect` | Warehouse manager. Inspect a received return for an assigned warehouse and record RESTOCK or WRITE_OFF. |
| GET `/api/operations/events/{order}`, `/api/operations/stock-alert-events` | Operations. Read order correlation and outbox/inbox delivery, and recent consumed stock events. |
| GET `/api/operations/analytics`, `/api/admin/analytics` | Operations or administrator on their respective route. Read shipment, payment, alert and delivery-promise metrics. |
| GET `/api/admin/dead-letters`, PUT `/api/admin/dead-letters/{id}/replay` | Administrator. Inspect failed messages and requeue a matching original outbox event once per dead-letter record. |

The running service publishes its OpenAPI JSON at `GET /api/openapi`. The generated spec includes request and response models, public operations, bearer authentication and role requirements for protected routes.

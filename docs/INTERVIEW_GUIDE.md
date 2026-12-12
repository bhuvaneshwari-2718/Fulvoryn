# Interview guide

- How is overselling prevented? In `Orders.checkout`, MySQL locks inventory before the engine reads its snapshot. Guarded reservation writes and database checks enforce the stock invariant. Approval consumes on-hand stock, while decline releases the reservation.
- Why share the allocation engine? `AllocationEngine.compare` is independent of persistence. Checkout uses actual stock and fixture policy weights. The Lab uses editable simulation data and cannot write commerce records.
- Why use an outbox? `Orders.recordEvent` writes the timeline and outbox in the order transaction. `OrderEvents` publishes committed records later. Since publication can repeat after a crash, the consumer deduplicates using the event ID.
- What protects other customers' orders? Spring Security validates the role, then the SQL in `Orders.detail` filters by both order ID and token subject. `Orders.advance` checks warehouse assignment and expected shipment status.
- Why use JPA and explicit SQL together? JPA handles read-oriented catalog queries and pagination. JdbcClient exposes the exact row locks, checkout boundaries, and state predicates needed for commerce write paths.

- Why lock transfer inventory in warehouse order? Dispatch uses the same lock ordering as checkout. It debits available source stock inside the transaction. Receipt locks destination stock before applying a conditional transition so concurrent retries return the recorded receipt and credit stock exactly once.
- How is an item refund bounded? The return references the delivered order line. The order lock serializes open and approved return quantities, and the refund uses the original unit price. Shipping is outside the merchandise refund calculation.
- How are failed messages isolated? The Kafka error handler retries processing failures within a configured budget and sends poison records to a dead-letter topic. The broker integration test sends an unsupported schema followed by a valid marker to confirm the partition keeps progressing.

- What happens if payment never returns? A deferred reservation persists its expiry with the order. The worker takes the pending order lock and atomically posts one timeout, releases reserved stock, and publishes the resulting event through the outbox.

- Why version allocation policies? Editing the active policy creates a new immutable version. Operations can still explain an older order using the weights, strategy, candidate scores and explanation saved at checkout.

- Why put alert state and history in the stock transaction? A failed checkout or stock adjustment must roll back its journal and alerts along with inventory. A single stock writer records the change against the locked counts.

- Why separate refund from restock? A refund settles payment. Only an assigned warehouse manager can inspect the item and restore sellable stock. The return row lock makes repeated inspection requests safe.
- Why replay a canonical outbox record? The dead letter can contain invalid or damaged payload data. Replay starts from the stored original, uses the same event ID, and records the administrator who requested it.

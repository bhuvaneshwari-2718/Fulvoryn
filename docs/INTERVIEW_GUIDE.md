# Interview guide

- How is overselling prevented? In `Orders.checkout`, MySQL locks inventory before the engine reads its snapshot. Guarded reservation writes and database checks enforce the stock invariant. Approval consumes on-hand stock, while decline releases the reservation.
- Why share the allocation engine? `AllocationEngine.compare` is independent of persistence. Checkout uses actual stock and fixture policy weights. The Lab uses editable simulation data and cannot write commerce records.
- Why use an outbox? `Orders.recordEvent` writes the timeline and outbox in the order transaction. `OrderEvents` publishes committed records later. Since publication can repeat after a crash, the consumer deduplicates using the event ID.
- What protects other customers' orders? Spring Security validates the role, then the SQL in `Orders.detail` filters by both order ID and token subject. `Orders.advance` checks warehouse assignment and expected shipment status.
- Why use JPA and explicit SQL together? JPA handles read-oriented catalog queries and pagination. JdbcClient exposes the exact row locks, checkout boundaries, and state predicates needed for commerce write paths.

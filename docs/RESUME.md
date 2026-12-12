# Project description

Built Fulvoryn's multi-warehouse order workflow using Java 21, Spring Boot, React, and MySQL. Reused a deterministic allocation engine for commerce and isolated simulations, implemented JWT-scoped customer and warehouse workflows, and added transactionally consistent stock conversion, sandbox failure compensation, and Kafka outbox delivery with event-ID deduplication.

Implemented audited warehouse assignments, tracked returns with idempotent restocking, correlated Kafka stock-alert delivery, and admin-only replay from canonical outbox records. Added React component tests and automated release checks for five role experiences.

# Architecture

Nginx serves the React build and forwards same-origin `/api/` requests to Spring Boot. The browser holds its short-lived access token and rotating refresh credential in memory. MySQL stores login sessions and refresh credential digests. Every authenticated request checks that its session is active. Spring Security validates the signature, issuer, expiry, and endpoint role. SQL scopes customer data to the token subject and warehouse tasks to explicit assignments. Redis bounds authentication attempts per connecting peer and action.

The catalog reads through Spring Data JPA and Hibernate. Commerce writes use Spring transactions and parameterized JdbcClient SQL so stock locks and guarded updates are explicit. Flyway manages migrations. MySQL owns the catalog, carts, orders, stock, shipments, order timeline, and transactional outbox.

Checkout takes a consistent warehouse snapshot under inventory locks and invokes the allocation engine already used by the Fulfilment Lab. The Lab still operates on independent fictional inputs. Sandbox approval converts the reservation into a stock deduction and creates shipments. Decline releases it within the same transaction and keeps the cart. This synchronous flow does not model delayed payment or expiring reservations. The order stores the evaluated candidates and decisions as JSON.

After transaction commit, a scheduled publisher sends outbox envelopes to Kafka. Publication can retry, and a crash between send and commit can produce duplicates. The consumer deduplicates durable inbox rows by event ID. The consumer records receipt instead of mutating order state. No exactly-once claim is made.

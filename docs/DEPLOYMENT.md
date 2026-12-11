# Deployment

For a local demo, use the Docker Desktop steps in [README](../README.md). The single HTTP endpoint is on loopback. Compose keeps MySQL, Redis and Kafka data in named volumes. Applying a new version should leave the volumes in place. Flyway applies additive migrations on API startup.

## JWT signing keys

For durable signatures, set `FULVORYN_JWT_ACTIVE_KEY` to the current key ID and inject `FULVORYN_JWT_KEYS` as a comma-separated list of `id:base64` entries. Generate each key from at least 32 random bytes and keep the list in deployment secret storage. The built-in development fallback generates an ephemeral key at process start when the list is empty.

To rotate, deploy the new and previous keys to every replica first. Next, deploy the new active key ID. Retain the old verification key for at least the 20-minute access-token lifetime plus clock skew, then remove it. Retiring a key immediately invalidates access tokens signed with it. An active database refresh session can obtain a new access token after rotation.

A refresh credential is random and only its SHA-256 digest is stored. Each refresh rotates the credential under a session row lock. Reusing a consumed credential revokes the session. Sign-out revokes access and refresh for that session. Browser credentials stay in memory, so a full reload requires signing in again. This local demo does not configure a hosted TLS endpoint.

## Dependency verification

A targeted GitHub Advisory Database check identified advisories affecting the old Kafka client's transitive `org.lz4:lz4-java:1.8.0`. The runtime now uses Kafka clients 3.9.2 and `at.yawk.lz4:lz4-java:1.15.0`. Maven's resolved dependency tree excludes the old artifact. The same advisory query returned zero records for the replacement version. This targeted check leaves the full Java dependency audit outstanding. Both OSV and the NVD feed returned proxy denials in the cloud environment.

`FULVORYN_KAFKA_COMPRESSION=lz4` enables LZ4 on the Compose API producer so the broker round-trip can exercise the replacement codec.

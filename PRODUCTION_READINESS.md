# Production Readiness Roadmap

This document is based on the current Docker Compose deployment and the five Spring services: API gateway, auth service, URL service, redirect service, and analytics service.

## Current architecture

```mermaid
flowchart LR
    Client[Client] -->|HTTP requests: credentials or bearer token| Nginx[Nginx :80]
    Nginx --> Gateway[API Gateway :8080]
    Gateway -->|register or login| Auth[Auth Service :8084]
    Auth -->|store users and password hashes| AuthDB[(minify_auth database)]
    Auth -. JWT response through gateway .-> Gateway
    Gateway -. HTTP response .-> Nginx
    Nginx -. HTTP response .-> Client
    PublicKey[Shared RSA public key] -. signature verification .-> Gateway
    Gateway -->|authenticated API routes| URL[URL Service :8081]
    Gateway -->|authenticated API routes| Analytics[Analytics Service :8083]
    Gateway -->|public short-code redirect| Redirect[Redirect Service :8082]
    URL -->|minify database| Postgres[(PostgreSQL :5432)]
    Redirect --> Redis[(Redis)]
    Redirect -->|cache miss| URL
    Redirect -->|click event| Kafka[Kafka]
    Kafka --> Analytics
    Analytics -->|minify database| Postgres
```

Registration and login are public. URL management and analytics routes require a JWT; public redirects remain anonymous. The gateway does not call the auth service for each request: it validates RS256 signatures and the `mini.fy` issuer using its bundled public key. Tokens currently expire after 15 minutes. Accounts are not yet connected to created links, so this provides authentication at the gateway but no per-user resource authorization.

The project is a solid local-development foundation. It is not yet safe or reliable enough for public production traffic. Work through the priorities below in order.

## P0: Complete before exposing the public URL

| Gap | Why it matters | Required change |
| --- | --- | --- |
| Auth exists, but gateway checks can be bypassed and abuse remains unbounded | The gateway requires a valid JWT for URL and analytics APIs, but Compose publishes backend service ports directly. Authenticated users also have no per-user link ownership, and public registration/login have no rate limits. | Keep backend services on private networks with only the gateway published; enforce ownership in URL and analytics operations; rate-limit registration, login, create, and redirect traffic; add account recovery and token/key rotation procedures before public launch. |
| URL validation is incomplete | `longUrl` only receives a blank check. Malformed URLs and dangerous schemes can be stored and redirected to. | Use a request DTO with Bean Validation. Permit only `http` and `https`, enforce a maximum URL length, reject user-info and control characters, and return a clear `400` response. |
| No consistent error responses | `IllegalArgumentException` currently becomes a generic server error. | Add `@RestControllerAdvice` with stable JSON errors: `timestamp`, `requestId`, `code`, `message`, and `status`. Return `400` for invalid input and `404` for missing/expired codes. |
| No expiration enforcement | The model has `expiresAt`, but links never expire and cached entries can outlive intended validity. | Define expiration behavior, enforce it in URL lookup and redirect, evict Redis on expiration/deletion, and return `410 Gone` for expired links. |
| Unsafe production database lifecycle | Auth uses `ddl-auto=validate` and Flyway, while the other services still need production migration coverage. In addition, the Postgres init script creates `minify_auth.users` before Flyway runs its V1 migration, so a fresh Compose database can leave Flyway facing a non-empty schema without its history table. | Let Flyway own the auth schema (or explicitly baseline/adopt the pre-created table with a verified migration procedure); remove duplicate schema creation from the Postgres init script. Set `ddl-auto=validate` and use migrations for every service. |
| JWT private key is local-only and provisioning is undocumented | `auth-service/keys/private.pem` is ignored by Git and mounted into Compose from the host. The public key is tracked in both the auth service and gateway. A fresh clone has no private key, and tokens cannot be issued until an RSA PKCS#8 private key matching the checked-in public key is supplied. | Provision the matching private key through a secret manager or deployment secret mount. Document and automate key generation/rotation, keep private material out of source control and images, and update the gateway trust key safely during rotation. |
| Secrets and infrastructure ports are exposed | Local `.env` is ignored and `.env.example` is tracked, but Compose publishes Postgres, Redis, Kafka, controller, and several backend service ports to the host. The auth private key is also supplied from an ignored local file. | Use a secret manager or injected secrets; do not commit secrets; expose only the public edge proxy. Put data and backend services on private networks. |
| No TLS/domain/edge policy | Plain HTTP is not suitable for a public short-link service. | Terminate TLS at a managed load balancer/reverse proxy, redirect HTTP to HTTPS, configure the canonical public domain, and add HSTS once HTTPS is stable. |

### API contract baseline

Use explicit DTOs rather than `Map<String, String>`. The create endpoint should document and validate its request and response. Include an idempotency key for clients that retry creates so a network timeout does not create multiple short links.

### Auth implementation audit

The current implementation provides `POST /api/v1/auth/register` and `POST /api/v1/auth/login`, validates email/password shape, normalizes email case, hashes passwords with BCrypt, and returns a 15-minute RS256 JWT with subject, issuer, issued-at, expiry, and email claims. The API gateway checks JWT signatures and issuer locally. Validation failures return `400`, duplicate registration returns `409`, and invalid credentials return `401`.

The following items block a production claim for auth:

- The private key is present only in the developer's ignored working tree. Git reports `.env` and `auth-service/keys/private.pem` as ignored; `.env.example` and both public-key copies are tracked. No key-generation or deployment-secret provisioning flow is included.
- Compose publishes backend ports, so callers can bypass the gateway's JWT filter. The auth service itself has a security configuration, but the URL, redirect, and analytics services do not independently validate bearer tokens.
- The users table is created by both `docker/postgres/init/01-auth-database.sh` and Flyway migration V1. The init script should not pre-create Flyway-managed objects on a fresh database.
- There is no rate limiting, lockout or abuse control on public registration/login, token revocation, key rotation procedure, or account recovery. Tokens remain valid until their 15-minute expiry.
- URL records have no user ownership, and the analytics endpoint has no user-scoped authorization. A valid account token currently grants gateway access to these APIs without resource-level checks.

The local Git check for sensitive files found no tracked `.env` or private key. It found `.env` and `auth-service/keys/private.pem` ignored by `.gitignore`; `.env.example` and the two public PEM files are tracked. Public keys are not secret, but the checked-in copies must remain synchronized with the private signing key.

## P1: Reliability and data correctness

| Gap | Current behavior | Production direction |
| --- | --- | --- |
| Short-code collision race | The code checks `existsById` then saves. Concurrent requests can still select the same code. | Keep the database primary key, catch duplicate-key failures, and retry code generation a bounded number of times. Consider a longer code or an ID-based encoding as volume grows. |
| Redirect dependency failures | `RestClient` has no explicit connect/read timeouts, retry policy, or fallback. | Configure short timeouts, bounded retries only for safe reads, circuit breaking, and clear `503` responses. Record dependency latency and failure metrics. |
| Redis behavior is underspecified | A one-hour cache is set, but no invalidation exists for deletion, expiration, or destination updates. | Define cache keys, TTL, eviction rules, and cache-miss behavior. Treat Redis as a cache, never the only source of a link. |
| Kafka delivery is not durable end-to-end | Click events contain only the code; producer send results are ignored; consumers are not idempotent. | Publish an event with `eventId`, `code`, timestamp, and schema version. Enable producer acknowledgements/idempotence, handle failed sends, configure retries and a dead-letter topic, and deduplicate consumer events by `eventId`. |
| Analytics count is eventually consistent | Redirects can succeed before the analytics count is updated. | Document eventual consistency. Use an atomic database increment or a dedicated aggregation design; do not rely on entity read-modify-write under consumer concurrency. |
| Single-node Kafka | One broker has no failover. | Use a managed Kafka provider or at least a multi-broker production cluster with replication, retention, ACLs, backups, and monitoring. |
| No backups or recovery test | Volumes alone are not a backup plan. | Schedule encrypted PostgreSQL backups, set retention, test restore regularly, and document RPO/RTO targets. |

## P1: Deployment hardening

- Create `application-local.yml`, `application-staging.yml`, and `application-prod.yml`; activate production configuration only through environment/profile settings.
- Run containers as a non-root user and use minimal, pinned base-image digests. Scan images in CI.
- Add `.dockerignore` files so `target/`, IDE files, source-control metadata, and secrets are excluded from build contexts.
- Add restart policies, CPU/memory limits, graceful shutdown, and readiness/liveness probes.
- Do not use `container_name` in production orchestration; service discovery and horizontal scaling need multiple replicas.
- Replace single-host Compose with a managed platform, Kubernetes, ECS, or equivalent when availability/scaling is needed.
- Add CI for formatting, unit tests, integration tests against PostgreSQL/Redis/Kafka, dependency scanning, image scanning, and deployment promotion.

## Observability design

Observability has three signals: metrics tell you *how much*, logs explain *what happened*, and traces show *where time went*. Add all three before load testing so failures are explainable.

### 1. Metrics: Spring Boot + Prometheus + Grafana

Every service already includes Actuator. Add the Micrometer Prometheus registry dependency to each service, enable the Prometheus endpoint, and expose only the endpoints needed by infrastructure.

Recommended production configuration:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,info,prometheus
  endpoint:
    health:
      probes:
        enabled: true
      show-details: never
  metrics:
    tags:
      application: ${spring.application.name}
      environment: ${APP_ENV:local}
```

Keep `/actuator/prometheus` private: Prometheus should scrape it over an internal network, not through the public gateway. Use `/actuator/health/liveness` and `/actuator/health/readiness` for orchestrator probes.

Create a Prometheus scrape configuration with one target per service, for example:

```yaml
scrape_configs:
  - job_name: minify-services
    metrics_path: /actuator/prometheus
    static_configs:
      - targets:
          - url-service:8081
          - redirect-service:8082
          - analytics-service:8083
          - api-gateway:8080
```

Start with these dashboards:

| Dashboard | Required signals |
| --- | --- |
| Gateway/API health | request rate, 4xx/5xx rate, p50/p95/p99 latency, active requests |
| Redirect reliability | redirect rate, status codes, upstream URL-service latency/errors, Redis hit rate |
| Database health | Hikari connection pool saturation, query latency, PostgreSQL connections, disk, backup status |
| Kafka pipeline | consumer lag, records produced/consumed, failed sends, dead-letter count, consumer processing latency |
| Business metrics | links created, redirects, unique codes, analytics lag, expired-link requests |

Avoid high-cardinality metric labels. Never label metrics with the short code, raw URL, user ID, IP address, or request ID.

### 2. Structured logging

Replace `System.out.println` in redirect and analytics services with SLF4J:

```java
private static final Logger log = LoggerFactory.getLogger(AnalyticsService.class);
log.info("Processed click event: code={}, clickCount={}", code, analytics.getClickCount());
```

Use JSON logs in production and include these fields in every record:

```text
timestamp, level, service, environment, version, traceId, spanId,
requestId, method, path, status, latencyMs, errorCode
```

Add a gateway filter that accepts or creates `X-Request-ID`, puts it in MDC, returns it to the caller, and propagates it to downstream HTTP and Kafka headers. Do not log raw destination URLs, authorization headers, cookies, database passwords, or personally identifiable data.

Ship logs to a central system such as Loki, OpenSearch, or a cloud logging platform. Configure retention and redact sensitive fields before logs leave the service.

### 3. Distributed tracing

Add Micrometer Tracing with an OpenTelemetry bridge and export traces by OTLP to an OpenTelemetry Collector. Propagate trace context through:

```text
gateway -> URL service
gateway -> redirect service -> URL service
redirect service -> Kafka -> analytics service
```

Sample aggressively in local/staging and use head/tail sampling in production. Retain all error traces, but sample successful high-volume redirect traffic to control cost. Link Prometheus exemplars to traces when your backend supports it.

### 4. Alerts and service objectives

Define a small initial set of SLOs before configuring alerts:

| User journey | Initial SLO |
| --- | --- |
| Create short URL | 99.9% successful requests per 30 days; p95 under 500 ms |
| Redirect | 99.95% successful redirects per 30 days; p95 under 200 ms excluding destination-site time |
| Analytics freshness | 99% of click events reflected within 60 seconds |

Alert on user impact, not every noisy infrastructure event:

- elevated gateway 5xx rate;
- redirect p95 latency or failure-rate breach;
- Kafka consumer lag breaching freshness target;
- dead-letter messages above zero;
- PostgreSQL connection-pool exhaustion or backup failure;
- disk-space/runaway memory risk.

## k6 performance testing

k6 should test the public gateway, never the internal services directly. Run it only against a disposable/staging environment because it creates rows and click events.

Suggested test progression:

1. **Smoke:** 1 virtual user, create one link, redirect it, read analytics.
2. **Baseline:** 10–25 virtual users for 5 minutes; establish normal latency and Redis hit behavior.
3. **Load:** increase to the expected sustained traffic plus 30% headroom.
4. **Stress:** raise traffic until the system violates an SLO; find the bottleneck and verify graceful degradation.
5. **Soak:** run expected traffic for several hours; detect memory leaks, connection leaks, and Kafka lag growth.

Minimal k6 scenario (`load-tests/redirect.js`):

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    redirects: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 20,
      stages: [
        { target: 50, duration: '2m' },
        { target: 50, duration: '5m' },
        { target: 0, duration: '1m' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<200'],
  },
};

export default function () {
  const response = http.get(`${__ENV.BASE_URL}/${__ENV.CODE}`, {
    redirects: 0,
  });
  check(response, { 'returns redirect': (r) => r.status === 302 });
  sleep(1);
}
```

Run it with a known test code:

```bash
k6 run -e BASE_URL=https://staging.example.com -e CODE=testCode load-tests/redirect.js
```

In CI, keep only smoke tests. Run heavier load, stress, and soak tests on demand or on a scheduled staging environment. Store the k6 summary and compare it with a known baseline before accepting regressions.

## Recommended implementation order

1. Request/response DTOs, URL validation, centralized error handling, and expiration rules.
2. Flyway, production profiles, secret handling, and removal of publicly exposed data-service ports.
3. Actuator Prometheus metrics, JSON logs with request IDs, Grafana dashboards, and basic alerts.
4. Kafka event contract, producer failure handling, retry/DLT configuration, and idempotent analytics consumption.
5. Integration tests and a k6 smoke suite in CI.
6. Distributed tracing, SLO alerting, backup/restore drills, and a staging deployment pipeline.
7. Horizontal scaling, managed stateful services, and formal security review before major public launch.

## Definition of "production ready"

Before public launch, demonstrate all of the following in staging:

- Create, redirect, expiry, and not-found behavior have integration tests.
- A failed Redis/Kafka/URL-service dependency produces controlled responses and actionable telemetry.
- PostgreSQL can be restored from a tested backup.
- Dashboards show request health, Kafka lag, dependency failures, and business counts.
- Alerts reach an owner and have a short runbook.
- A k6 baseline meets the defined redirect and create SLOs.
- Secrets are not in source control, telemetry does not expose sensitive values, and public endpoints are rate-limited.

## Deliberately not proposed yet

Do not add Kubernetes, service discovery, a service mesh, multi-region replication, or a custom analytics platform until the basic security, migrations, telemetry, load profile, and single-region reliability work above demonstrates a real need. Those tools add operational cost without fixing the current highest-risk gaps.

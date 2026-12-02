# Minify - URL Shortener Platform

Minify is a Spring Boot microservice project that creates short URLs, redirects users to their destinations, and records click analytics asynchronously.

## Architecture

```mermaid
flowchart LR
    Client[Client / Browser / Postman] --> Gateway[API Gateway :8080]
    Gateway -->|POST /api/v1/urls| URL[URL Service :8081]
    Gateway -->|GET short code| Redirect[Redirect Service :8082]
    Gateway -->|GET analytics by code| Analytics[Analytics Service :8083]

    URL --> Postgres[(PostgreSQL)]
    Redirect --> Redis[(Redis cache)]
    Redirect -->|Cache miss| URL
    Redirect -->|url-clicked event| Kafka[Kafka]
    Kafka --> Analytics
    Analytics --> Postgres
```

### Services

| Service | Port | Responsibility |
| --- | ---: | --- |
| API gateway | `8080` | Public entry point and routing to backend services. |
| URL service | `8081` | Creates short URLs and stores the source-of-truth link records in PostgreSQL. |
| Redirect service | `8082` | Resolves a short code, uses Redis as a cache, sends a click event, and returns an HTTP redirect. |
| Analytics service | `8083` | Consumes Kafka click events and exposes click-count statistics. |
| PostgreSQL | `5432` | Persistent link and analytics data. |
| Redis | `6379` | Redirect lookup cache. |
| Kafka | `29092` | Asynchronous click-event transport. |

## Current strengths

- Clear separation of link creation, redirect handling, and analytics.
- API gateway provides one public API port for the application services.
- Redis prevents every redirect from requiring a database/API lookup.
- Kafka decouples redirect latency from analytics processing.
- PostgreSQL provides durable primary storage.
- Docker Compose provides a reproducible local stack.
- Kafka, Redis, and PostgreSQL have readiness checks; dependent services wait for their required infrastructure.
- Service images use multi-stage builds, keeping runtime images separate from Maven build tooling.

## Current limitations

This is a local-development foundation, not yet a public-production deployment.

- No authentication, authorization, rate limiting, abuse prevention, or CAPTCHA.
- URL input validation and API error responses are incomplete.
- Link expiry exists in the model but is not enforced.
- Database schema changes use Hibernate `ddl-auto=update`; Flyway migrations are not yet present.
- Kafka analytics handling is not yet idempotent and has no retry/dead-letter strategy.
- No production secret manager, TLS termination, backup/restore procedure, CI pipeline, or image scanning.
- Actuator is present, but Prometheus metrics, JSON logs, distributed tracing, dashboards, alerts, and SLOs are not configured.
- Docker Compose is designed for local development and uses single instances of Kafka, Redis, and PostgreSQL.

See [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) for the full prioritized production and observability roadmap.

## Run locally

Prerequisites: Docker Desktop with Docker Compose enabled.

Copy `.env.example` to `.env`, then replace `POSTGRES_PASSWORD` and
`SPRING_DATASOURCE_PASSWORD` with the same strong local password. The `.env`
file is ignored by Git; commit only `.env.example` when configuration keys change.

```powershell
docker compose up --build -d
docker compose ps
```

The first build downloads Java/Maven dependencies and may take several minutes.

To watch a service's logs:

```powershell
docker compose logs -f analytics-service
```

To stop the stack:

```powershell
docker compose down
```

To also remove local database/cache/message data:

```powershell
docker compose down -v
```

> `docker compose down -v` permanently removes the local PostgreSQL, Redis, and Kafka volumes.

## API quick start

Create a short URL:

```http
POST http://localhost:8080/api/v1/urls
Content-Type: application/json

{
  "longUrl": "https://example.com"
}
```

Example response:

```json
{
  "code": "Ab3xYz9",
  "shortUrl": "http://localhost:8080/Ab3xYz9",
  "longUrl": "https://example.com"
}
```

Redirect through the public gateway:

```http
GET http://localhost:8080/Ab3xYz9
```

Read click analytics:

```http
GET http://localhost:8080/api/v1/analytics/Ab3xYz9
```

`POST /api/v1/urls` must not have a trailing slash. `GET /api/v1/urls/` is not an endpoint.

## Future scope

1. Add DTO validation, consistent error responses, expiry/deletion behavior, and idempotent link creation.
2. Add Flyway migrations, production profiles, private data-service networking, secrets, and TLS.
3. Add Prometheus, Grafana dashboards, structured JSON logging, request IDs, OpenTelemetry tracing, and alerting.
4. Harden the Kafka pipeline with durable event schemas, retries, a dead-letter topic, and idempotent analytics consumption.
5. Add integration tests, CI checks, container/dependency security scanning, and k6 smoke/load tests.
6. Move stateful services to managed production infrastructure and scale services only after load-test evidence requires it.

The detailed scope, acceptance criteria, metrics, alerts, and starter k6 scenario are in [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md).

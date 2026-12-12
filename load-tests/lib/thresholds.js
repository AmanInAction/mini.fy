function positiveNumber(value, name, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number.`);
  }
  return parsed;
}

export function thresholdsFromEnv() {
  const p90 = positiveNumber(__ENV.K6_P90_MS, 'K6_P90_MS', 500);
  const p95 = positiveNumber(__ENV.K6_P95_MS, 'K6_P95_MS', 1000);
  const failureRate = positiveNumber(__ENV.K6_FAILURE_RATE, 'K6_FAILURE_RATE', 0.01);
  if (failureRate > 1) {
    throw new Error('K6_FAILURE_RATE must be no greater than 1.');
  }

  return {
    http_req_duration: [`p(90)<${p90}`, `p(95)<${p95}`],
    http_req_failed: [`rate<${failureRate}`],
    checks: ['rate>0.95'],
  };
}

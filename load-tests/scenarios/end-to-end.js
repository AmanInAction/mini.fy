import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import {
  BASE_URL,
  boundedRequestLimit,
  optionsForScenario,
} from '../config/options.js';
import {
  getAnalytics,
  redirectOnce,
  waitForAnalyticsIncrease,
} from '../lib/helpers.js';

export const options = optionsForScenario();

const MAX_JOURNEYS = boundedRequestLimit('K6_MAX_JOURNEYS', 5, 100);
const POLL_ATTEMPTS = boundedRequestLimit('K6_ANALYTICS_POLL_ATTEMPTS', 10, 100);
const POLL_INTERVAL_SECONDS = Number(__ENV.K6_ANALYTICS_POLL_INTERVAL || 0.25);
if (!Number.isFinite(POLL_INTERVAL_SECONDS) || POLL_INTERVAL_SECONDS <= 0) {
  throw new Error('K6_ANALYTICS_POLL_INTERVAL must be a positive number of seconds.');
}

export default function () {
  if (exec.scenario.iterationInTest >= MAX_JOURNEYS) {
    sleep(1);
    return;
  }

  const longUrl = `https://example.com/k6-load-test/${Date.now()}/${__VU}/${exec.vu.iterationInInstance}`;
  const created = http.post(
    `${BASE_URL}/api/v1/urls`,
    JSON.stringify({ longUrl }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'POST /api/v1/urls' },
    },
  );
  check(created, {
    'journey creates URL with 200': (res) => res.status === 200,
  });
  if (created.status !== 200) {
    return;
  }

  const body = created.json();
  const validCode = typeof body.code === 'string' && /^[A-Za-z0-9]{7}$/.test(body.code);
  check(created, {
    'journey receives a code and matching destination': () => (
      validCode && body.longUrl === longUrl
    ),
  });
  if (!validCode || body.longUrl !== longUrl) {
    return;
  }

  const previousCount = getAnalytics(body.code);
  const redirect = redirectOnce(body.code, longUrl);
  if (redirect.status === 302) {
    waitForAnalyticsIncrease(
      body.code,
      previousCount,
      POLL_ATTEMPTS,
      POLL_INTERVAL_SECONDS,
    );
  }
}

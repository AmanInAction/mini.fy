import exec from 'k6/execution';
import { sleep } from 'k6';
import { boundedRequestLimit, optionsForScenario } from '../config/options.js';
import { parseCodes, getAnalytics, getUrlDestination, redirectOnce, waitForAnalyticsIncrease } from '../lib/helpers.js';

export const options = optionsForScenario();

const CODES = parseCodes();
const MAX_REDIRECTS = boundedRequestLimit('K6_MAX_REDIRECTS', 20, 1000);
const POLL_ATTEMPTS = boundedRequestLimit('K6_ANALYTICS_POLL_ATTEMPTS', 10, 100);
const POLL_INTERVAL_SECONDS = Number(__ENV.K6_ANALYTICS_POLL_INTERVAL || 0.25);
if (!Number.isFinite(POLL_INTERVAL_SECONDS) || POLL_INTERVAL_SECONDS <= 0) {
  throw new Error('K6_ANALYTICS_POLL_INTERVAL must be a positive number of seconds.');
}

export function setup() {
  const destinations = {};
  for (const code of CODES) {
    destinations[code] = getUrlDestination(code);
  }
  return destinations;
}

export default function (destinations) {
  if (exec.scenario.iterationInTest >= MAX_REDIRECTS) {
    sleep(1);
    return;
  }

  const code = CODES[(__VU - 1) % CODES.length];
  const previousCount = getAnalytics(code);
  const response = redirectOnce(code, destinations[code]);
  if (response.status === 302) {
    waitForAnalyticsIncrease(code, previousCount, POLL_ATTEMPTS, POLL_INTERVAL_SECONDS);
  }
}

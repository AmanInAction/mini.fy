import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, optionsForScenario } from '../config/options.js';
import { getAnalytics, getUrlDestination, redirectOnce } from '../lib/helpers.js';

export const options = optionsForScenario();

export default function () {
  const health = http.get(`${BASE_URL}/actuator/health`, {
    tags: { name: 'GET /actuator/health' },
  });
  check(health, {
    'gateway health endpoint returns 200': (res) => res.status === 200,
    'gateway health status is UP': (res) => res.status === 200 && res.json('status') === 'UP',
  });

  getAnalytics('k6-smoke-probe');

  const code = __ENV.K6_EXISTING_CODE;
  if (code) {
    if (!/^[A-Za-z0-9]{7}$/.test(code)) {
      throw new Error('K6_EXISTING_CODE must be a seven-character alphanumeric short code.');
    }
    const destination = getUrlDestination(code);
    redirectOnce(code, destination);
  }
}

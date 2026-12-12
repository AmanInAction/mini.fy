import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL } from '../config/options.js';

export function parseCodes() {
  const codes = (__ENV.K6_CODES || '').split(',').map((code) => code.trim()).filter(Boolean);
  if (codes.length === 0) {
    throw new Error('Set K6_CODES to one or more existing short codes, separated by commas.');
  }
  if (codes.some((code) => !/^[A-Za-z0-9]{7}$/.test(code))) {
    throw new Error('Every K6_CODES entry must be a seven-character alphanumeric short code.');
  }
  return codes;
}

export function getUrlDestination(code) {
  const response = http.get(`${BASE_URL}/api/v1/urls/${encodeURIComponent(code)}`, {
    tags: { name: 'GET /api/v1/urls/{code}' },
  });
  check(response, {
    'URL lookup returns 200': (res) => res.status === 200,
  });
  if (response.status !== 200) {
    throw new Error(`URL lookup failed with HTTP ${response.status}.`);
  }

  const body = response.json();
  check(response, {
    'URL lookup returns the requested code and a destination': () => (
      body.code === code && typeof body.longUrl === 'string' && body.longUrl.length > 0
    ),
  });
  if (body.code !== code || typeof body.longUrl !== 'string' || body.longUrl.length === 0) {
    throw new Error('URL lookup returned an unexpected response body.');
  }
  return body.longUrl;
}

export function redirectOnce(code, expectedDestination) {
  const response = http.get(`${BASE_URL}/${encodeURIComponent(code)}`, {
    redirects: 0,
    tags: { name: 'GET /{code}' },
  });
  check(response, {
    'redirect returns 302 without following it': (res) => res.status === 302,
    'redirect location matches the stored destination': (res) => (
      res.status === 302 && res.headers.Location === expectedDestination
    ),
  });
  return response;
}

export function getAnalytics(code) {
  const response = http.get(`${BASE_URL}/api/v1/analytics/${encodeURIComponent(code)}`, {
    tags: { name: 'GET /api/v1/analytics/{code}' },
  });
  check(response, {
    'analytics lookup returns 200': (res) => res.status === 200,
  });
  if (response.status !== 200) {
    throw new Error(`Analytics lookup failed with HTTP ${response.status}.`);
  }

  const body = response.json();
  check(response, {
    'analytics response contains the requested code and a click count': () => (
      body.code === code && Number.isFinite(body.clickCount)
    ),
  });
  if (body.code !== code || !Number.isFinite(body.clickCount)) {
    throw new Error('Analytics lookup returned an unexpected response body.');
  }
  return body.clickCount;
}

export function waitForAnalyticsIncrease(code, previousCount, attempts, intervalSeconds) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const clickCount = getAnalytics(code);
    if (clickCount > previousCount) {
      return true;
    }
    if (attempt + 1 < attempts) {
      sleep(intervalSeconds);
    }
  }
  check(false, {
    'analytics count increases after redirect': (increased) => increased,
  });
  return false;
}

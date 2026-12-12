import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { BASE_URL, boundedRequestLimit } from '../config/options.js';

const URL_COUNT = boundedRequestLimit('K6_MULTI_URL_COUNT', 500, 1000);
const REDIRECTS_ATTEMPTED = new Counter('redirects_attempted');
const REDIRECTS_SUCCEEDED = new Counter('redirects_succeeded');

export const options = {
  scenarios: {
    workload: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '10s', target: 5 },
        { duration: '1s', target: 20 },
        { duration: '60s', target: 20 },
      ],
    },
  },
  thresholds: {
    checks: ['rate>0.95'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{phase:redirect}': ['p(90)<500', 'p(95)<1000'],
  },
};

function createTestUrl(index, runId) {
  const longUrl = `https://example.com/k6-multicode/${runId}/${index}`;
  const response = http.post(
    `${BASE_URL}/api/v1/urls`,
    JSON.stringify({ longUrl }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'POST /api/v1/urls', phase: 'setup' },
    },
  );
  check(response, {
    'URL creation returns 200': (res) => res.status === 200,
  });
  if (response.status !== 200) {
    throw new Error(`URL creation failed with HTTP ${response.status} for test URL ${index}.`);
  }

  const body = response.json();
  if (
    typeof body.code !== 'string'
    || !/^[A-Za-z0-9]{7}$/.test(body.code)
    || body.longUrl !== longUrl
  ) {
    throw new Error(`URL creation returned an invalid response for test URL ${index}.`);
  }
  return { code: body.code, longUrl };
}

export function setup() {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const destinations = {};
  const codes = [];

  for (let index = 0; index < URL_COUNT; index += 1) {
    const created = createTestUrl(index, runId);
    if (destinations[created.code]) {
      throw new Error(`URL service returned duplicate short code ${created.code}.`);
    }
    destinations[created.code] = created.longUrl;
    codes.push(created.code);
  }

  console.log(`Created ${codes.length} test URLs for this run.`);
  console.log(`K6_CODES=${codes.join(',')}`);
  return { codes, destinations };
}

export default function (data) {
  const index = Math.floor(Math.pow(Math.random(), 3) * data.codes.length);
  const code = data.codes[index];
  const response = http.get(`${BASE_URL}/${encodeURIComponent(code)}`, {
    redirects: 0,
    tags: { name: 'GET /{code}', phase: 'redirect' },
  });

  REDIRECTS_ATTEMPTED.add(1);
  const redirected = response.status === 302
    && response.headers.Location === data.destinations[code];
  check(response, {
    'redirect returns 302 with the stored destination': () => redirected,
  });
  if (redirected) {
    REDIRECTS_SUCCEEDED.add(1);
  }
}

function readAnalyticsBatch(codes) {
  const requests = codes.map((code) => ({
    method: 'GET',
    url: `${BASE_URL}/api/v1/analytics/${encodeURIComponent(code)}`,
    params: {
      tags: { name: 'GET /api/v1/analytics/{code}', phase: 'verification' },
    },
  }));
  const responses = http.batch(requests);
  let totalClicks = 0;

  responses.forEach((response, index) => {
    const body = response.status === 200 ? response.json() : null;
    const valid = body !== null
      && body.code === codes[index]
      && Number.isFinite(body.clickCount);
    check(response, {
      'analytics returns a click count for each test URL': () => valid,
    });
    if (!valid) {
      throw new Error(
        `Analytics lookup failed or returned an invalid response for code ${codes[index]} `
        + `(HTTP ${response.status}).`,
      );
    }
    totalClicks += body.clickCount;
  });

  return totalClicks;
}

export function teardown(data) {
  sleep(10);

  let totalClicks = 0;
  for (let start = 0; start < data.codes.length; start += 50) {
    totalClicks += readAnalyticsBatch(data.codes.slice(start, start + 50));
  }

  console.log(
    `Analytics clickCount total for ${data.codes.length} test URLs after a 10-second settle: `
    + `${totalClicks}. Compare with redirects_succeeded in the k6 summary.`,
  );
}

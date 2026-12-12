import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { BASE_URL, boundedRequestLimit, optionsForScenario } from '../config/options.js';

export const options = optionsForScenario();

const MAX_URLS = boundedRequestLimit('K6_MAX_URLS', 10, 1000);

export default function () {
  if (exec.scenario.iterationInTest >= MAX_URLS) {
    sleep(1);
    return;
  }

  const longUrl = `https://example.com/k6-load-test/${Date.now()}/${__VU}/${exec.vu.iterationInInstance}`;
  const response = http.post(
    `${BASE_URL}/api/v1/urls`,
    JSON.stringify({ longUrl }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'POST /api/v1/urls' },
    },
  );
  check(response, {
    'URL creation returns 200': (res) => res.status === 200,
  });
  if (response.status !== 200) {
    return;
  }

  const body = response.json();
  check(response, {
    'created URL has a valid code and matches the submitted destination': () => (
      typeof body.code === 'string'
      && /^[A-Za-z0-9]{7}$/.test(body.code)
      && body.longUrl === longUrl
      && typeof body.shortUrl === 'string'
      && body.shortUrl.endsWith(`/${body.code}`)
    ),
  });
}

import { sleep } from 'k6';
import exec from 'k6/execution';
import { boundedRequestLimit, optionsForScenario } from '../config/options.js';
import { parseCodes, getUrlDestination, redirectOnce } from '../lib/helpers.js';

export const options = optionsForScenario();

const CODES = parseCodes();
const MAX_REDIRECTS = boundedRequestLimit('K6_MAX_REDIRECTS', 100, 5000);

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
  redirectOnce(code, destinations[code]);
}

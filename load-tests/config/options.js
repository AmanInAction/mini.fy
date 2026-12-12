import { thresholdsFromEnv } from '../lib/thresholds.js';

const PROFILE_DEFINITIONS = {
  smoke: {
    executor: 'constant-vus',
    vus: 1,
    duration: '10s',
  },
  baseline: {
    executor: 'constant-vus',
    vus: 5,
    duration: '30s',
  },
  load: {
    executor: 'constant-vus',
    vus: 20,
    duration: '2m',
  },
  stress: {
    executor: 'ramping-vus',
    startVUs: 1,
    maxVUs: 30,
    stages: [
      { target: 5, duration: '1m' },
      { target: 10, duration: '1m' },
      { target: 20, duration: '1m' },
      { target: 30, duration: '1m' },
      { target: 0, duration: '1m' },
    ],
  },
  spike: {
    executor: 'ramping-vus',
    startVUs: 1,
    maxVUs: 20,
    stages: [
      { target: 5, duration: '20s' },
      { target: 20, duration: '10s' },
      { target: 20, duration: '10s' },
      { target: 5, duration: '20s' },
    ],
  },
};

function positiveInteger(value, name, fallback, maximum) {
  if (value === undefined || value === '') {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}.`);
  }
  return parsed;
}

function durationValue(value, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }
  if (!/^[1-9]\d*[smh]$/.test(value)) {
    throw new Error('K6_DURATION must be a positive number followed by s, m, or h.');
  }
  return value;
}

function buildProfile() {
  const name = __ENV.K6_PROFILE || 'smoke';
  const definition = PROFILE_DEFINITIONS[name];
  if (!definition) {
    throw new Error(`Unknown K6_PROFILE "${name}". Choose: ${Object.keys(PROFILE_DEFINITIONS).join(', ')}.`);
  }

  if (definition.executor === 'constant-vus') {
    return {
      name,
      executor: definition.executor,
      vus: positiveInteger(__ENV.K6_VUS, 'K6_VUS', definition.vus, 100),
      duration: durationValue(__ENV.K6_DURATION, definition.duration),
    };
  }

  const maxVUs = positiveInteger(__ENV.K6_MAX_VUS, 'K6_MAX_VUS', definition.maxVUs, 100);
  const stages = definition.stages.map((stage) => ({
    target: stage.target === 0
      ? 0
      : Math.max(1, Math.round((stage.target / definition.maxVUs) * maxVUs)),
    duration: stage.duration,
  }));
  return {
    name,
    executor: definition.executor,
    startVUs: 1,
    maxVUs,
    stages,
  };
}

export function getBaseUrl() {
  const baseUrl = (__ENV.BASE_URL || 'http://localhost').replace(/\/+$/, '');
  const match = baseUrl.match(/^(https?):\/\/(\[[^\]]+\]|[^/:?#]+)(?::\d+)?$/i);
  if (!match || baseUrl.indexOf('@') !== -1) {
    throw new Error('BASE_URL must be an http(s) origin without credentials, path, query, or fragment.');
  }

  const hostname = match[2].toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  if (!isLocal && (__ENV.K6_ALLOW_NON_LOCAL !== 'true' || __ENV.K6_CONFIRM_OWNED_TARGET !== 'true')) {
    throw new Error(
      'Non-local BASE_URL requires K6_ALLOW_NON_LOCAL=true and K6_CONFIRM_OWNED_TARGET=true. '
      + 'Only use an environment you own; third-party targets are prohibited.',
    );
  }

  return baseUrl;
}

export const BASE_URL = getBaseUrl();
export const PROFILE = buildProfile();

export function optionsForScenario() {
  const scenario = {
    executor: PROFILE.executor,
  };

  if (PROFILE.executor === 'constant-vus') {
    scenario.vus = PROFILE.vus;
    scenario.duration = PROFILE.duration;
  } else {
    scenario.startVUs = PROFILE.startVUs;
    scenario.stages = PROFILE.stages;
  }

  return {
    scenarios: { workload: scenario },
    thresholds: thresholdsFromEnv(),
  };
}

export function boundedRequestLimit(name, fallback, maximum) {
  return positiveInteger(__ENV[name], name, fallback, maximum);
}

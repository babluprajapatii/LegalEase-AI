import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import {
  healthCheckHandler,
  livenessCheckHandler,
  metricsHandler,
  readinessCheckHandler,
  requestTelemetryMiddleware,
  resetMetricsForTests,
  type HealthCheckResponse,
  type LivenessResponse,
  type MetricsResponse,
} from '../../backend/src/handlers/observability';
import { getSecret } from '../../backend/src/config/secrets';

function createMockResponse<T>() {
  let statusSet = 0;
  let body: T | null = null;
  const res = {
    status: (code: number) => {
      statusSet = code;
      return {
        json: (data: T) => {
          body = data;
        },
      };
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusSet,
    getBody: () => body,
  };
}

test('deploymentObservability - livenessCheckHandler returns HTTP 200 alive status', async () => {
  const mockReq = {} as Request;
  const mock = createMockResponse<LivenessResponse>();

  await livenessCheckHandler(mockReq, mock.res);

  const jsonResponse = mock.getBody();
  assert.equal(mock.getStatus(), 200);
  assert.ok(jsonResponse);
  assert.equal(jsonResponse.status, 'alive');
  assert.ok(jsonResponse.timestamp);
  assert.ok(typeof jsonResponse.uptimeSeconds === 'number');
});

test('deploymentObservability - healthCheckHandler & readinessCheckHandler report accurate unconfigured states without hardcoded connected labels', async () => {
  const savedKey = process.env.FIREBASE_PRIVATE_KEY;
  const savedEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const savedCreds = process.env.GOOGLE_APPLICATION_CREDENTIALS;

  const mockReq = {} as Request;
  const healthMock = createMockResponse<HealthCheckResponse>();
  const readyMock = createMockResponse<HealthCheckResponse>();

  await healthCheckHandler(mockReq, healthMock.res);
  await readinessCheckHandler(mockReq, readyMock.res);

  const jsonResponse = healthMock.getBody();
  const readyJson = readyMock.getBody();
  assert.ok(jsonResponse);
  assert.ok(readyJson);
  assert.ok([200, 503].includes(healthMock.getStatus()));
  assert.ok(jsonResponse.timestamp);
  assert.ok(typeof jsonResponse.uptimeSeconds === 'number');
  assert.notEqual(jsonResponse.status, 'healthy');
  assert.ok(jsonResponse.ai);
  assert.equal(jsonResponse.ai.provider, 'rule-based-fallback');
  assert.equal(jsonResponse.ai.sdkPackage, 'built-in');
  assert.equal(jsonResponse.ai.sdkDeprecated, false);

  if (!savedKey && !savedEmail && !savedCreds) {
    assert.equal(jsonResponse.services.firebaseAuth, 'not_configured');
    assert.equal(jsonResponse.services.firestore, 'not_configured');
    assert.equal(jsonResponse.services.cloudStorage, 'disabled');
    assert.equal(readyMock.getStatus(), 503);
    assert.equal(readyJson.status, 'not_ready');
  }

  // In explicit GCS mode without credentials, cloudStorage reports 'not_configured'
  const savedStorageMode = process.env.STORAGE_MODE;
  process.env.STORAGE_MODE = 'gcs';
  try {
    const gcsHealthMock = createMockResponse<HealthCheckResponse>();
    await healthCheckHandler(mockReq, gcsHealthMock.res);
    if (!savedKey && !savedEmail && !savedCreds) {
      assert.equal(gcsHealthMock.getBody()?.services.cloudStorage, 'not_configured');
    }
  } finally {
    if (savedStorageMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = savedStorageMode;
  }

  // Vertex AI must never claim 'connected' without credentials/probe
  assert.ok(['fallback_only', 'configured', 'fallback_active'].includes(jsonResponse.services.vertexAI));
});

test('deploymentObservability - metricsHandler reports real tracked request counts instead of hardcoded telemetry', async () => {
  resetMetricsForTests();

  const mockReq = {} as Request;
  const initialMock = createMockResponse<MetricsResponse>();
  await metricsHandler(mockReq, initialMock.res);

  const initialJson = initialMock.getBody();
  assert.equal(initialMock.getStatus(), 200);
  assert.ok(initialJson);
  assert.ok(initialJson.timestamp);
  assert.ok(typeof initialJson.memoryUsageMB === 'number');
  assert.ok(initialJson.system.platform);
  assert.equal(initialJson.metrics.totalRequestsProcessed, 0);
  assert.equal(initialJson.metrics.activeSessionsCount, 0);
  assert.equal(initialJson.metrics.averageResponseTimeMs, 0);

  // Simulate one real HTTP request flowing through middleware
  const emitter = new EventEmitter();
  const fakeRes = emitter as unknown as Response;
  let nextCalled = false;
  requestTelemetryMiddleware(mockReq, fakeRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  // During active request, activeSessionsCount === 1
  const activeMock = createMockResponse<MetricsResponse>();
  await metricsHandler(mockReq, activeMock.res);
  assert.equal(activeMock.getBody()?.metrics.activeSessionsCount, 1);

  emitter.emit('finish');
  const finishedMock = createMockResponse<MetricsResponse>();
  await metricsHandler(mockReq, finishedMock.res);
  const finishedJson = finishedMock.getBody();
  assert.equal(finishedJson?.metrics.totalRequestsProcessed, 1);
  assert.equal(finishedJson?.metrics.activeSessionsCount, 0);
  assert.ok(typeof finishedJson?.metrics.averageResponseTimeMs === 'number');
});

test('deploymentObservability - getSecret falls back to process.env in local development environment', async () => {
  process.env.TEST_SECRET_KEY = 'mock_secret_value';
  const val = await getSecret('TEST_SECRET_KEY');

  assert.equal(val, 'mock_secret_value');
  delete process.env.TEST_SECRET_KEY;
});

test('deploymentObservability - getSecret gracefully handles production fallback when Secret Manager is unauthenticated', async () => {
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  delete process.env.USE_LOCAL_SECRETS;
  process.env.TEST_PROD_SECRET = 'prod_env_fallback';

  const val = await getSecret('TEST_PROD_SECRET');
  assert.equal(val, 'prod_env_fallback');

  process.env.NODE_ENV = originalEnv;
  delete process.env.TEST_PROD_SECRET;
});

test('deploymentObservability - verifies no server private secrets exist in frontend directory', () => {
  const fs = require('fs');
  const path = require('path');

  const frontendDir = path.resolve(__dirname, '../../frontend/src');
  const files: string[] = [];

  function walk(dir: string) {
    for (const item of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, item);
      if (fs.statSync(fullPath).isDirectory()) {
        walk(fullPath);
      } else if (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx')) {
        files.push(fullPath);
      }
    }
  }

  walk(frontendDir);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf-8');
    assert.equal(
      content.includes('FIREBASE_PRIVATE_KEY'),
      false,
      `File ${file} contains FIREBASE_PRIVATE_KEY`,
    );
    assert.equal(
      content.includes('FIREBASE_CLIENT_EMAIL'),
      false,
      `File ${file} contains FIREBASE_CLIENT_EMAIL`,
    );
    assert.equal(content.includes('JWT_SECRET'), false, `File ${file} contains JWT_SECRET`);
  }
});

import { createHash, timingSafeEqual } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { getFirebaseAdmin, getFirebaseAuth, getFirestoreDb } from '../config/firebase';
import { getGCSBucket } from '../config/storage';
import { env } from '../config/env';
import { aiService, AIServiceStatus } from '../services/aiService';
import { documentService } from '../services/documentService';
import { resolveEncryptionKeyring } from '../utils/textEncryption';
import { formatSafeError, logger } from '../utils/logging';

const startTime = Date.now();
const DEPENDENCY_CHECK_TIMEOUT_MS = 2500;

let totalRequestsProcessed = 0;
let inFlightRequests = 0;
let totalResponseTimeMs = 0;

export function resetMetricsForTests(): void {
  totalRequestsProcessed = 0;
  inFlightRequests = 0;
  totalResponseTimeMs = 0;
}

export function requestTelemetryMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  inFlightRequests += 1;
  let completed = false;

  const finalize = () => {
    if (completed) return;
    completed = true;
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    totalRequestsProcessed += 1;
    totalResponseTimeMs += Math.max(0, Date.now() - startedAt);
  };

  res.on('finish', finalize);
  res.on('close', finalize);
  next();
}

export type DependencyStatus =
  | 'connected'
  | 'configured'
  | 'not_configured'
  | 'disabled'
  | 'bucket_missing'
  | 'unavailable'
  | 'fallback_only'
  | 'fallback_active';

export interface LivenessResponse {
  status: 'alive';
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  version: string;
}

export interface HealthCheckResponse {
  status: 'healthy' | 'unhealthy' | 'degraded' | 'ready' | 'not_ready';
  timestamp: string;
  uptimeSeconds: number;
  environment: string;
  version: string;
  services: {
    firebaseAuth: DependencyStatus;
    firestore: DependencyStatus;
    cloudStorage: DependencyStatus;
    encryption?: DependencyStatus;
    vertexAI: DependencyStatus;
  };
  ai?: AIServiceStatus;
}

export interface MetricsResponse {
  timestamp: string;
  uptimeSeconds: number;
  memoryUsageMB: number;
  system: {
    platform: string;
    nodeVersion: string;
  };
  metrics: {
    totalRequestsProcessed: number;
    activeSessionsCount: number;
    averageResponseTimeMs: number;
    firestoreDailyUsage?: {
      dateUtc: string;
      reads: number;
      writes: number;
      deletes: number;
    };
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} health probe timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function evaluateDependencies(): Promise<{
  services: HealthCheckResponse['services'];
  aiStatus: AIServiceStatus;
  coreReady: boolean;
  coreUnavailable: boolean;
}> {
  const runtimeEnv = process.env.NODE_ENV || env.NODE_ENV;
  const isTest = runtimeEnv === 'test';
  const hasCredentials = Boolean(
    (env.FIREBASE_PRIVATE_KEY && env.FIREBASE_CLIENT_EMAIL) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
  );

  let firebaseAuth: DependencyStatus = 'not_configured';
  if (hasCredentials) {
    try {
      const app = getFirebaseAdmin();
      getFirebaseAuth();
      firebaseAuth = app.name === 'fallback-app' ? 'not_configured' : 'configured';
    } catch {
      firebaseAuth = 'unavailable';
    }
  }

  let firestore: DependencyStatus = 'not_configured';
  if (hasCredentials) {
    if (isTest) {
      firestore = 'configured';
    } else {
      try {
        await withTimeout(
          getFirestoreDb().listCollections(),
          DEPENDENCY_CHECK_TIMEOUT_MS,
          'Firestore',
        );
        firestore = 'connected';
      } catch (err) {
        logger.warn('Firestore readiness probe failed', { error: formatSafeError(err) });
        firestore = 'unavailable';
      }
    }
  }

  const storageMode = process.env.STORAGE_MODE || env.STORAGE_MODE;
  let cloudStorage: DependencyStatus = storageMode === 'gcs' ? 'not_configured' : 'disabled';
  if (storageMode === 'gcs' && env.GCS_BUCKET_NAME && hasCredentials) {
    if (isTest) {
      cloudStorage = 'configured';
    } else {
      try {
        const [exists] = await withTimeout(
          getGCSBucket().exists(),
          DEPENDENCY_CHECK_TIMEOUT_MS,
          'GCS',
        );
        cloudStorage = exists ? 'connected' : 'bucket_missing';
      } catch (err) {
        logger.warn('GCS readiness probe failed', { error: formatSafeError(err) });
        cloudStorage = 'unavailable';
      }
    }
  }

  let encryption: DependencyStatus = storageMode === 'firestore_text_only' ? 'not_configured' : 'disabled';
  if (storageMode === 'firestore_text_only') {
    try {
      resolveEncryptionKeyring(process.env);
      encryption = 'configured';
    } catch {
      encryption = 'not_configured';
    }
  }

  // Non-billing diagnostic check — never invokes generateContent on health probes
  const aiStatus = aiService.getServiceStatus();
  const vertexAI: DependencyStatus = aiStatus.runtimeStatus;

  const storageReady = storageMode === 'gcs' ? cloudStorage === 'connected' : encryption === 'configured';
  const storageUnavailable =
    storageMode === 'gcs' && (cloudStorage === 'unavailable' || cloudStorage === 'bucket_missing');

  const coreReady =
    firebaseAuth === 'configured' && firestore === 'connected' && storageReady;
  const coreUnavailable =
    firebaseAuth === 'unavailable' || firestore === 'unavailable' || storageUnavailable;

  return {
    services: {
      firebaseAuth,
      firestore,
      cloudStorage,
      encryption,
      vertexAI,
    },
    aiStatus,
    coreReady,
    coreUnavailable,
  };
}

export async function livenessCheckHandler(_req: Request, res: Response): Promise<void> {
  const response: LivenessResponse = {
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0',
  };
  res.status(200).json(response);
}

export async function readinessCheckHandler(_req: Request, res: Response): Promise<void> {
  try {
    const runtimeEnv = process.env.NODE_ENV || 'development';
    const { services, aiStatus, coreReady } = await evaluateDependencies();

    const safeAiStatus: AIServiceStatus =
      runtimeEnv === 'production' ? { ...aiStatus, lastError: null } : aiStatus;

    const response: HealthCheckResponse = {
      status: coreReady ? (aiStatus.runtimeStatus === 'configured' ? 'ready' : 'degraded') : 'not_ready',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      environment: runtimeEnv,
      version: '1.0.0',
      services,
      ai: safeAiStatus,
    };

    res.status(coreReady ? 200 : 503).json(response);
  } catch (error: unknown) {
    logger.error('Readiness check failed', { error: formatSafeError(error) });
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      error: 'Readiness check failed',
    });
  }
}

export async function healthCheckHandler(_req: Request, res: Response): Promise<void> {
  try {
    const runtimeEnv = process.env.NODE_ENV || 'development';
    const { services, aiStatus, coreReady, coreUnavailable } = await evaluateDependencies();

    let status: HealthCheckResponse['status'];
    let httpStatus = 200;

    if (runtimeEnv === 'production') {
      if (!coreReady) {
        status = 'unhealthy';
        httpStatus = 503;
      } else if (aiStatus.runtimeStatus === 'configured') {
        status = 'healthy';
      } else {
        status = 'degraded';
      }
    } else if (coreUnavailable) {
      status = 'unhealthy';
      httpStatus = 503;
    } else if (coreReady && aiStatus.runtimeStatus === 'configured') {
      status = 'healthy';
    } else {
      status = 'degraded';
    }

    const safeAiStatus: AIServiceStatus =
      runtimeEnv === 'production' ? { ...aiStatus, lastError: null } : aiStatus;

    const response: HealthCheckResponse = {
      status,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      environment: runtimeEnv,
      version: '1.0.0',
      services,
      ai: safeAiStatus,
    };

    res.status(httpStatus).json(response);
  } catch (error: unknown) {
    logger.error('Health check failed', { error: formatSafeError(error) });

    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Health check failed',
    });
  }
}

function isMetricsAuthorized(req: Request): boolean {
  const runtimeEnv = process.env.NODE_ENV || env.NODE_ENV;
  if (runtimeEnv !== 'production') {
    return true;
  }

  const configuredToken = process.env.METRICS_TOKEN?.trim();
  if (!configuredToken) {
    return false;
  }

  const authHeader = req.headers?.authorization;
  const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(\S+)$/i) : null;
  if (!match) {
    return false;
  }

  const providedDigest = createHash('sha256').update(match[1]).digest();
  const expectedDigest = createHash('sha256').update(configuredToken).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export async function metricsHandler(req: Request, res: Response): Promise<void> {
  if (!isMetricsAuthorized(req)) {
    res.status(403).json({ error: 'Metrics endpoint is restricted in production' });
    return;
  }

  try {
    const memory = process.memoryUsage();
    const averageResponseTimeMs =
      totalRequestsProcessed > 0 ? Math.round(totalResponseTimeMs / totalRequestsProcessed) : 0;

    const response: MetricsResponse = {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      memoryUsageMB: Math.round(memory.heapUsed / (1024 * 1024)),
      system: {
        platform: process.platform,
        nodeVersion: process.version,
      },
      metrics: {
        totalRequestsProcessed,
        activeSessionsCount: inFlightRequests,
        averageResponseTimeMs,
        firestoreDailyUsage: documentService.getDailyFirestoreUsage(),
      },
    };

    res.status(200).json(response);
  } catch (error: unknown) {
    logger.error('Metrics handler failed', { error: formatSafeError(error) });

    res.status(500).json({ error: 'Failed to retrieve metrics' });
  }
}

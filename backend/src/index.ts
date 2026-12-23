import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { rateLimitMiddleware } from './middleware/rateLimit';
import healthRoutes from './routes/health';
import apiRoutes from './routes/api';
import { requestTelemetryMiddleware } from './handlers/observability';
import { logger } from './utils/logging';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : env.PORT;
const HOST = '0.0.0.0';
const REQUEST_TIMEOUT_MS = 55_000;

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        styleSrc: ["'self'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
      },
    },
  }),
);

function isAllowedLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

const allowedOrigins = (env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((u) => u.trim().replace(/\/+$/, ''))
  .filter((u) => u.length > 0 && u !== '*');

if ((env.FRONTEND_URL || '').split(',').some((u) => u.trim() === '*')) {
  logger.warn(
    'Wildcard "*" origin ignored in CORS configuration because credentials are enabled',
  );
}

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (such as mobile apps, curl, server-side fetch)
      if (!origin) return callback(null, true);

      const normalizedOrigin = origin.replace(/\/+$/, '');
      if (
        allowedOrigins.includes(normalizedOrigin) ||
        (env.NODE_ENV !== 'production' && isAllowedLocalOrigin(normalizedOrigin))
      ) {
        return callback(null, true);
      }

      logger.warn(`CORS request rejected for origin: ${origin}`);
      const corsError = new Error('Origin is not allowed by CORS policy') as Error & {
        status?: number;
      };
      corsError.status = 403;
      return callback(corsError);
    },
    credentials: true,
  }),
);

app.use(requestTelemetryMiddleware);
app.use((req, res, next) => {
  const timer = setTimeout(() => {
    if (!res.headersSent) {
      logger.warn('HTTP request timed out', { method: req.method, path: req.path });
      res.status(504).json({ success: false, error: 'Request timed out' });
    }
  }, REQUEST_TIMEOUT_MS);

  const cleanup = () => clearTimeout(timer);
  res.on('finish', cleanup);
  res.on('close', cleanup);
  next();
});
app.use(rateLimitMiddleware);
app.use((req, res, next) => {
  if (req.method === 'POST' && /^\/api\/documents\/[^/]+\/confirm$/.test(req.path)) {
    return express.json({ limit: '14mb' })(req, res, next);
  }
  return express.json({ limit: '1mb' })(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use('/api/health', healthRoutes);
app.use('/api', apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(PORT, HOST, () => {
  logger.info(`Server running on http://${HOST}:${PORT} in ${env.NODE_ENV} mode`);
});
server.requestTimeout = 60_000;
server.headersTimeout = 65_000;
server.keepAliveTimeout = 65_000;

process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
  });
});

export default app;

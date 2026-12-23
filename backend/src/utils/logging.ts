import winston from 'winston';

const SENSITIVE_KEY_PATTERN =
  /^(authorization|cookie|set-?cookie|x-?api-?key|metrics_?token|token|id_?token|jwt_?token|access_?token|refresh_?token|password|secret|private_?key|client_?secret|api_?key|encryption_?key|extracted_?text_?encryption_?key|extracted_?text_?encryption_?previous_?keys|ciphertext|auth_?tag|iv|credentials|service_?account|signed_?(?:upload_?|download_?)?url|file_?data|extracted_?text|document_?text|raw_?text|buffer)$/i;

const PRIVATE_KEY_BLOCK_REGEX =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const BEARER_REGEX = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const SIGNED_PARAM_REGEX =
  /([?&](?:X-Goog-Signature|X-Goog-Credential|Signature|token|access_token|key|apiKey)=)[^&\s"']+/gi;

export function redactSensitiveString(value: string): string {
  return value
    .replace(PRIVATE_KEY_BLOCK_REGEX, '[REDACTED_PRIVATE_KEY]')
    .replace(BEARER_REGEX, 'Bearer [REDACTED]')
    .replace(SIGNED_PARAM_REGEX, '$1[REDACTED]');
}

export interface SafeErrorSummary {
  name: string;
  message: string;
  code?: string | number;
  stack?: string;
}

export function formatSafeError(error: unknown): SafeErrorSummary {
  if (error instanceof Error) {
    const record = error as Error & { code?: unknown };
    const summary: SafeErrorSummary = {
      name: error.name || 'Error',
      message: redactSensitiveString(error.message || 'Unknown error').slice(0, 500),
    };
    if (typeof record.code === 'string' || typeof record.code === 'number') {
      summary.code = record.code;
    }
    if (process.env.NODE_ENV === 'development' && error.stack) {
      summary.stack = redactSensitiveString(error.stack).slice(0, 1500);
    }
    return summary;
  }

  return {
    name: 'Error',
    message: redactSensitiveString(String(error)).slice(0, 500),
  };
}

export function sanitizeLogMeta(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const redacted = redactSensitiveString(value);
    return redacted.length > 500 ? `${redacted.slice(0, 500)}...[truncated]` : redacted;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return '[REDACTED_BUFFER]';
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return formatSafeError(value);

  if (depth >= 5) return '[MaxDepth]';

  if (typeof value === 'object') {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);

    if (Array.isArray(value)) {
      return value.slice(0, 25).map((item) => sanitizeLogMeta(item, depth + 1, seen));
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizeLogMeta(val, depth + 1, seen);
      }
    }
    return sanitized;
  }

  return String(value);
}

const sanitizeFormat = winston.format((info) => {
  if (typeof info.message === 'string') {
    info.message = redactSensitiveString(info.message).slice(0, 1000);
  }
  for (const key of Object.keys(info)) {
    if (key === 'level' || key === 'message' || key === 'timestamp') continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      info[key] = '[REDACTED]';
    } else {
      info[key] = sanitizeLogMeta(info[key]);
    }
  }
  return info;
});

export function createLoggerForEnv(
  envName: string,
  options: { logToFile?: boolean } = {},
): winston.Logger {
  const isProd = envName === 'production';
  const useFile = !isProd && envName !== 'test' && Boolean(options.logToFile);

  const envTransports: winston.transport[] = [
    isProd
      ? new winston.transports.Console({
          format: winston.format.json(),
        })
      : new winston.transports.Console({
          format: winston.format.combine(winston.format.colorize(), winston.format.simple()),
        }),
  ];

  if (useFile) {
    envTransports.push(
      new winston.transports.File({ filename: 'error.log', level: 'error' }),
      new winston.transports.File({ filename: 'combined.log' }),
    );
  }

  return winston.createLogger({
    level: envName === 'development' ? 'debug' : 'info',
    format: winston.format.combine(
      winston.format.timestamp(),
      sanitizeFormat(),
      winston.format.errors({ stack: envName === 'development' }),
      winston.format.json(),
    ),
    transports: envTransports,
  });
}

const runtimeEnv = process.env.NODE_ENV || 'development';
const logger = createLoggerForEnv(runtimeEnv, {
  logToFile: process.env.LOG_TO_FILE === 'true',
});

export { logger };

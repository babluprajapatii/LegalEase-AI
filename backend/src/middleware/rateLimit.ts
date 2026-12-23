import rateLimit from 'express-rate-limit';

const rateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const aiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many AI analysis requests, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many document upload requests, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

export const rateLimitMiddleware = rateLimiter;
export const aiRateLimitMiddleware = aiRateLimiter;
export const uploadRateLimitMiddleware = uploadRateLimiter;

export default rateLimiter;

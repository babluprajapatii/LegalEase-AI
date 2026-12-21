import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { errorHandler, notFoundHandler, AppError } from '../../backend/src/middleware/errorHandler';
import { ZodError } from 'zod';

interface ErrorPayload {
  error?: string;
  stack?: string;
}

test('serverStartup - notFoundHandler returns 404 with route description', () => {
  let statusSet = 0;
  let responseData: ErrorPayload | null = null;

  const mockReq = { method: 'POST', path: '/api/nonexistent-route' } as unknown as Request;
  const mockRes = {
    status: (code: number) => {
      statusSet = code;
      return {
        json: (data: ErrorPayload) => {
          responseData = data;
        },
      };
    },
  } as unknown as Response;

  notFoundHandler(mockReq, mockRes);

  assert.equal(statusSet, 404);
  assert.equal(responseData?.error, 'Route POST /api/nonexistent-route not found');
});

test('serverStartup - errorHandler returns 500 without leaking internal messages or stack traces in production mode', () => {
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  let statusSet = 0;
  let responseData: ErrorPayload | null = null;

  const mockError: AppError = new Error('Database connection failed');
  const mockReq = {} as unknown as Request;
  const mockRes = {
    status: (code: number) => {
      statusSet = code;
      return {
        json: (data: ErrorPayload) => {
          responseData = data;
        },
      };
    },
  } as unknown as Response;

  errorHandler(mockError, mockReq, mockRes, () => undefined);

  assert.equal(statusSet, 500);
  assert.equal(responseData?.error, 'Internal Server Error');
  assert.equal(responseData?.stack, undefined);

  process.env.NODE_ENV = originalEnv;
});

test('serverStartup - errorHandler formats ZodError as HTTP 400 Validation Error', () => {
  let statusSet = 0;
  let responseData: ErrorPayload | null = null;

  const mockZodError = new ZodError([]);
  const mockReq = {} as unknown as Request;
  const mockRes = {
    status: (code: number) => {
      statusSet = code;
      return {
        json: (data: ErrorPayload) => {
          responseData = data;
        },
      };
    },
  } as unknown as Response;

  errorHandler(mockZodError, mockReq, mockRes, () => undefined);

  assert.equal(statusSet, 400);
  assert.equal(responseData?.error, 'Validation Error');
});

/**
 * ARIA — Error handler middleware for Hono
 *
 * Catches all errors, logs them, and returns a consistent JSON response.
 */

import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

export interface ErrorResponse {
  error: string;
  code: number;
  details?: string;
}

export const errorHandler = (err: Error, c: Context): Response => {
  const status = err instanceof HTTPException ? err.status : 500;
  const message = err.message || 'Internal server error';

  console.error(`[ARIA] Error ${status}: ${message}`);
  if (status === 500) {
    console.error(err.stack);
  }

  const body: ErrorResponse = {
    error: message,
    code: status,
  };

  if (process.env['NODE_ENV'] === 'development' && err.stack) {
    body.details = err.stack;
  }

  return c.json(body, { status });
};

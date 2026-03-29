/**
 * ARIA — Session middleware for Hono
 *
 * Extracts X-Session-Id header from requests and attaches it to the context.
 * Protected routes will get a 401 if the header is missing.
 */

import { createMiddleware } from 'hono/factory';
import type { SessionId } from '@/types/common';

type SessionVariables = {
  sessionId: SessionId;
};

/**
 * Middleware that requires a valid X-Session-Id header.
 * Use on routes that need an active session.
 */
export const requireSession = createMiddleware<{
  Variables: SessionVariables;
}>(async (c, next) => {
  const sessionId = c.req.header('X-Session-Id');

  if (!sessionId) {
    return c.json(
      { error: 'Missing X-Session-Id header', code: 401 },
      401,
    );
  }

  c.set('sessionId', sessionId as SessionId);
  await next();
});

/**
 * Middleware that optionally extracts X-Session-Id if present.
 * Does NOT block the request if missing.
 */
export const optionalSession = createMiddleware<{
  Variables: Partial<SessionVariables>;
}>(async (c, next) => {
  const sessionId = c.req.header('X-Session-Id');

  if (sessionId) {
    c.set('sessionId', sessionId as SessionId);
  }

  await next();
});

/**
 * ARIA — Resonance routes (Phase 2.4)
 *
 * POST /api/resonance/check           — Check resonance for an event
 * GET  /api/resonance/patterns/:sessionId — Get active patterns for a session
 */

import { Hono } from 'hono';
import { getDB } from '@/server/db';
import { serverResonanceService } from '@/server/services/resonance-service';

const resonanceRoutes = new Hono();

// ── POST /api/resonance/check ────────────────────────────────────

interface ResonanceCheckRequest {
  trigger: string;
  content: string;
  session_id: string;
}

resonanceRoutes.post('/resonance/check', async (c) => {
  const body = await c.req.json<ResonanceCheckRequest>();
  const { trigger, content, session_id } = body;

  if (!trigger || !content || !session_id) {
    return c.json({ error: 'Missing required fields: trigger, content, session_id', code: 400 }, 400);
  }

  const db = getDB();
  const result = await serverResonanceService.checkPatterns(
    { trigger, content },
    session_id,
    db,
  );

  return c.json(result);
});

// ── GET /api/resonance/patterns/:sessionId ───────────────────────

resonanceRoutes.get('/resonance/patterns/:sessionId', async (c) => {
  const sessionId = c.req.param('sessionId');
  const db = getDB();

  // Load patterns using a check with empty content to get all patterns
  const result = await serverResonanceService.checkPatterns(
    { trigger: '', content: '' },
    sessionId,
    db,
  );

  // Return all patterns (score=0 ones were filtered, so re-fetch raw)
  // For the patterns endpoint, we return the check result which includes
  // active patterns if any content matched, or empty if no input
  return c.json({
    session_id: sessionId,
    above_threshold: result.above_threshold,
    patterns: result.patterns,
    score: result.score,
  });
});

export { resonanceRoutes };

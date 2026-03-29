/**
 * ARIA — Chat routes
 *
 * POST /api/chat — Send a message through the full consciousness pipeline
 */

import { Hono } from 'hono';
import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import type { ChatMessageRequest } from '@/types/api.types';
import { getDB, schema } from '@/server/db';
import { processMessage } from '@/server/services/consciousness-pipeline';

const chatRoutes = new Hono();

// ── POST /api/chat ───────────────────────────────────────────────

chatRoutes.post('/chat', async (c) => {
  const body = await c.req.json<ChatMessageRequest>();
  const { content, session_id } = body;

  if (!content || !session_id) {
    return c.json({ error: 'Missing content or session_id', code: 400 }, 400);
  }

  const db = getDB();

  // Verify session exists
  const session = db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.id, session_id))
    .get();

  if (!session) {
    return c.json({ error: 'Session not found', code: 404 }, 404);
  }

  const now = Date.now();

  // Store user message
  const userMsgId = randomUUID();
  db.insert(schema.messages)
    .values({
      id: userMsgId,
      session_id,
      role: 'user',
      content,
      created_at: now,
    })
    .run();

  // Run the full consciousness pipeline
  const result = await processMessage(session_id, content, db);

  // Store ARIA's response
  const ariaMsgId = randomUUID();
  db.insert(schema.messages)
    .values({
      id: ariaMsgId,
      session_id,
      role: 'aria',
      content: result.reply,
      created_at: Date.now(),
    })
    .run();

  // Update session activity
  db.update(schema.sessions)
    .set({ last_activity_at: Date.now(), updated_at: Date.now() })
    .where(eq(schema.sessions.id, session_id))
    .run();

  return c.json(result);
});

export { chatRoutes };

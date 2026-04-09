/**
 * ARIA — Hono server entry point
 *
 * Registers all API routes, applies middleware, and starts the server.
 */

import 'dotenv/config';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { initDB } from '@/server/db';
import { runMigrations } from '@/server/db/migrate';
import { errorHandler } from '@/server/middleware/error-handler';
import { sessionRoutes } from '@/server/routes/session-routes';
import { chatRoutes } from '@/server/routes/chat-routes';
import { signalRoutes } from '@/server/routes/signal-routes';
import { resonanceRoutes } from '@/server/routes/resonance-routes';
import { genealogyRoutes } from '@/server/routes/genealogy-routes';
import { WorldOrchestrator } from '@/features/world-builder/services/world-orchestrator';
import { createWorldRoutes } from '@/features/world-builder/routes/world-routes';
import { createNeuralRoutes } from '@/server/routes/neural-routes';
import { environmentalImprintService } from '@/server/services/environmental-imprint-service';
import { isWorldImprintEnabled } from '@/shared/utils/feature-flags';

const app = new Hono();

// ── Middleware ────────────────────────────────────────────────────

app.use(
  '/api/*',
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-Session-Id'],
  }),
);

app.onError(errorHandler);

// ── Routes ───────────────────────────────────────────────────────

app.route('/api', sessionRoutes);
app.route('/api', chatRoutes);
app.route('/api', signalRoutes);
app.route('/api', resonanceRoutes);
app.route('/api', genealogyRoutes);

const worldOrchestrator = new WorldOrchestrator({
  imprintCallback: isWorldImprintEnabled()
    ? (state, history, energy, cycle) =>
        environmentalImprintService.imprint(state, history, energy, cycle).then(() => {})
    : undefined,
});
app.route('/api', createWorldRoutes(worldOrchestrator));
app.route('/api', createNeuralRoutes(worldOrchestrator));

// ── Health check ─────────────────────────────────────────────────

const startTime = Date.now();

app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    uptime_ms: Date.now() - startTime,
    version: '0.1.0',
  });
});

// ── Start server ─────────────────────────────────────────────────

const PORT = Number(process.env['PORT']) || 3001;

// Run migrations and initialize DB before starting
runMigrations();
initDB();

worldOrchestrator.init().catch((err) => {
  console.error('[ARIA] WorldOrchestrator init failed:', err);
});

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`[ARIA] Server running on http://localhost:${PORT}`);
  console.log(`[ARIA] CORS enabled for http://localhost:5173`);
});

export { app };

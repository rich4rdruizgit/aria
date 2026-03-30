/**
 * ARIA — Genealogy routes (GEN-23 → GEN-26)
 *
 * REST API for observing ARIA's generational lineage.
 * These endpoints are for the USER, NOT for ARIA.
 * They MUST NOT be called from the consciousness pipeline.
 *
 * GET /api/genealogy/tree              — Full lineage tree
 * GET /api/genealogy/generations/:id   — Single generation detail
 * GET /api/genealogy/traits/:traitName — Trait evolution across generations
 */

import { Hono } from 'hono';
import { getDB } from '@/server/db';
import { GenealogyService } from '@/server/services/genealogy-service';
import { isLifecycleEnabled } from '@/shared/utils/feature-flags';

const genealogyRoutes = new Hono();

// ── Feature flag guard ──────────────────────────────────────────

/**
 * All genealogy routes return 404 when lifecycle is disabled.
 * This prevents leaking genealogy data when the feature is off,
 * while keeping the routes registered (no startup errors).
 */
function lifecycleGuard(c: any): Response | null {
  if (!isLifecycleEnabled()) {
    return c.json(
      { error: 'Lifecycle system is not enabled', code: 404 },
      404,
    );
  }
  return null;
}

// ── GET /api/genealogy/tree ─────────────────────────────────────

genealogyRoutes.get('/genealogy/tree', async (c) => {
  const guard = lifecycleGuard(c);
  if (guard) return guard;

  const db = getDB();
  const service = new GenealogyService(db);
  const tree = service.getTree();

  return c.json({ tree });
});

// ── GET /api/genealogy/generations/:id ──────────────────────────

genealogyRoutes.get('/genealogy/generations/:id', async (c) => {
  const guard = lifecycleGuard(c);
  if (guard) return guard;

  const generationId = c.req.param('id');

  if (!generationId) {
    return c.json({ error: 'Missing generation ID', code: 400 }, 400);
  }

  const db = getDB();
  const service = new GenealogyService(db);
  const detail = service.getGeneration(generationId);

  if (!detail) {
    return c.json({ error: 'Generation not found', code: 404 }, 404);
  }

  return c.json(detail);
});

// ── GET /api/genealogy/traits/:traitName ────────────────────────

genealogyRoutes.get('/genealogy/traits/:traitName', async (c) => {
  const guard = lifecycleGuard(c);
  if (guard) return guard;

  const traitName = c.req.param('traitName');

  if (!traitName) {
    return c.json({ error: 'Missing trait name', code: 400 }, 400);
  }

  const db = getDB();
  const service = new GenealogyService(db);
  const lineage = service.getTraitLineage(traitName);

  if (!lineage) {
    return c.json(
      { error: `No data found for trait '${traitName}'`, code: 404 },
      404,
    );
  }

  return c.json(lineage);
});

export { genealogyRoutes };

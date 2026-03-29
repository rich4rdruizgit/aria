/**
 * ARIA — Drizzle Kit configuration
 *
 * Used for generating and running migrations via `npx drizzle-kit`.
 * Install drizzle-kit as devDependency: npm i -D drizzle-kit
 */

export default {
  schema: './src/server/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env['DATABASE_PATH'] ?? './aria.sqlite',
  },
};

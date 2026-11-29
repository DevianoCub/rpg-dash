import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { openStore } from '../db/store.ts';

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? '127.0.0.1';
const dbPath = process.env.RPG_DB ?? 'data/rpg.db';

const db = openStore(dbPath);
const app = createApp(db);

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log('');
  console.log(`  Life RPG hub  →  http://${hostname}:${info.port}`);
  console.log(`  database      →  ${dbPath}`);
  console.log('');
});

function shutdown(): void {
  server.close(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

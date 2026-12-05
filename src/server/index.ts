import { networkInterfaces } from 'node:os';
import { serve } from '@hono/node-server';
import { assertCanBind, isLoopbackHost, resolveAuthConfig } from './auth.ts';
import { createApp } from './app.ts';
import { openStore } from '../db/store.ts';

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? '127.0.0.1';
const dbPath = process.env.RPG_DB ?? 'data/rpg.db';
const auth = resolveAuthConfig();

try {
  assertCanBind(hostname, auth);
} catch (error) {
  console.error(`\n  ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

const db = openStore(dbPath);
const app = createApp(db);

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log('');
  console.log(`  Life RPG hub  →  http://${hostname}:${info.port}`);
  if (!isLoopbackHost(hostname)) {
    for (const url of reachableUrls(info.port)) console.log(`  LAN           →  ${url}`);
  }
  console.log(`  database      →  ${dbPath}`);
  console.log(`  auth          →  ${auth.password ? 'password required' : 'open (loopback only)'}`);
  if (!isLoopbackHost(hostname)) {
    console.log(`  firewall      →  allow tcp ${info.port} if another device cannot connect`);
  }
  console.log('');
});

function reachableUrls(actualPort: number): string[] {
  if (hostname !== '0.0.0.0' && hostname !== '::') return [`http://${hostname}:${actualPort}`];

  const urls = new Set<string>(['http://127.0.0.1:' + actualPort]);
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.add(`http://${entry.address}:${actualPort}`);
      }
    }
  }
  return [...urls];
}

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

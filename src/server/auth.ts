import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'rpg_session';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthConfig {
  /** When set, every API route (except health/auth) requires a session. */
  password?: string;
  secret: string;
  sessionTtlMs: number;
  cookieName: string;
}

export interface AuthOverrides {
  password?: string;
  secret?: string;
  sessionTtlMs?: number;
}

export function resolveAuthConfig(overrides: AuthOverrides = {}): AuthConfig {
  const password = (overrides.password ?? process.env.RPG_PASSWORD ?? '').trim();
  const explicitSecret = (overrides.secret ?? process.env.RPG_AUTH_SECRET ?? '').trim();
  return {
    ...(password ? { password } : {}),
    secret: explicitSecret || deriveSecret(password),
    sessionTtlMs: overrides.sessionTtlMs ?? DEFAULT_TTL_MS,
    cookieName: COOKIE_NAME,
  };
}

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  return host.startsWith('127.');
}

/**
 * A hub bound to the LAN must never be open by accident. If HOST is not
 * loopback, refuse to start unless a password was configured.
 */
export function assertCanBind(hostname: string, config: AuthConfig): void {
  if (isLoopbackHost(hostname) || config.password) return;
  throw new Error(
    `Refusing to bind ${hostname} without RPG_PASSWORD. ` +
      'Set RPG_PASSWORD=... (and optionally RPG_AUTH_SECRET=...) or run with HOST=127.0.0.1.',
  );
}

export function passwordMatches(input: string, config: AuthConfig): boolean {
  if (!config.password) return true;
  return safeEqual(sha256(input), sha256(config.password));
}

export function createSessionValue(config: AuthConfig): string {
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + config.sessionTtlMs }),
    'utf8',
  ).toString('base64url');
  return `${payload}.${sign(payload, config.secret)}`;
}

export function verifySessionValue(value: string | undefined, config: AuthConfig): boolean {
  if (!value) return false;
  const dot = value.indexOf('.');
  if (dot <= 0) return false;

  const payload = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  if (!safeEqual(signature, sign(payload, config.secret))) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

export interface SessionContext {
  req: { header(name: string): string | undefined };
}

export function hasValidSession(c: SessionContext, config: AuthConfig): boolean {
  if (!config.password) return true;
  return verifySessionValue(readCookie(c.req.header('cookie'), config.cookieName), config);
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function sessionCookie(config: AuthConfig, value: string): string {
  const maxAge = Math.floor(config.sessionTtlMs / 1000);
  return `${config.cookieName}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearSessionCookie(config: AuthConfig): string {
  return `${config.cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export interface LoginThrottle {
  allowed(key: string): boolean;
  fail(key: string): void;
  reset(key: string): void;
}

/** A tiny in-memory brake for password guessing on the LAN. */
export function createLoginThrottle(maxAttempts = 8, windowMs = 10 * 60 * 1000): LoginThrottle {
  const attempts = new Map<string, { count: number; resetAt: number }>();

  return {
    allowed(key) {
      const entry = attempts.get(key);
      if (!entry) return true;
      if (entry.resetAt <= Date.now()) {
        attempts.delete(key);
        return true;
      }
      return entry.count < maxAttempts;
    },
    fail(key) {
      const now = Date.now();
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= now) {
        attempts.set(key, { count: 1, resetAt: now + windowMs });
        return;
      }
      entry.count += 1;
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}

function deriveSecret(password: string): string {
  return createHash('sha256').update(`life-rpg-session:${password}`).digest('base64url');
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(left: string | Buffer, right: string | Buffer): boolean {
  const a = typeof left === 'string' ? Buffer.from(left) : left;
  const b = typeof right === 'string' ? Buffer.from(right) : right;
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

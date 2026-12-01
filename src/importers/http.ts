export type FetchLike = typeof fetch;

export async function fetchJson<T>(
  fetchImpl: FetchLike,
  url: string | URL,
  init?: RequestInit,
): Promise<T> {
  const response = await fetchImpl(url, init);
  const text = await response.text();
  if (!response.ok) {
    const detail = text.slice(0, 300);
    throw new Error(`HTTP ${response.status} for ${String(url)}${detail ? `: ${detail}` : ''}`);
  }
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Expected JSON from ${String(url)}`);
  }
}

/** Converts `2026-01-01T10:00:00Z` to a timestamp with an explicit offset. */
export function withOffset(value: string): string {
  return /Z$/.test(value) ? `${value.slice(0, -1)}+00:00` : value;
}

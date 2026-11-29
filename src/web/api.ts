import type { AppState, LogActivityInput } from '../shared/api.ts';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  const text = await response.text();
  const data = text ? (JSON.parse(text) as { error?: string }) : null;

  if (!response.ok) {
    throw new Error(data?.error ?? `Request failed (${response.status})`);
  }
  return data as T;
}

export interface StateResponse {
  state: AppState;
}

export const api = {
  state(day?: string): Promise<AppState> {
    return request<AppState>(`/api/state${day ? `?day=${encodeURIComponent(day)}` : ''}`);
  },
  logActivity(input: LogActivityInput): Promise<StateResponse> {
    return request<StateResponse>('/api/activities', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  deleteActivity(id: string): Promise<StateResponse> {
    return request<StateResponse>(`/api/activities/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  completeQuest(id: string, day: string): Promise<StateResponse> {
    return request<StateResponse>(`/api/quests/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      body: JSON.stringify({ day }),
    });
  },
  uncompleteQuest(id: string, day: string): Promise<StateResponse> {
    return request<StateResponse>(
      `/api/quests/${encodeURIComponent(id)}/complete?day=${encodeURIComponent(day)}`,
      { method: 'DELETE' },
    );
  },
  reroll(day: string): Promise<StateResponse> {
    return request<StateResponse>('/api/quests/reroll', {
      method: 'POST',
      body: JSON.stringify({ day }),
    });
  },
};

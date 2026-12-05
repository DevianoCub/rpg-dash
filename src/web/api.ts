import type {
  ApiTokenView,
  AppState,
  AuthStatusView,
  CreatedApiTokenView,
  ImportResultView,
  ImportSourceId,
  ImportSourceView,
  InboxEventView,
  InboxStatus,
  InsightsView,
  LogActivityInput,
  SeasonReview,
  TreeNodePatch,
  WeeklyReport,
} from '../shared/api.ts';
import type { EvidenceKind, NodeKind, NodeUnit, SkillNode, SkillTree } from '../core/types.ts';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface NewTreeInput {
  name: string;
  domainId: string;
  description?: string;
}

export interface TreeUpdateInput {
  name?: string;
  domainId?: string;
  description?: string;
}

export interface NewNodeInput {
  title: string;
  description?: string;
  tier?: number;
  kind?: NodeKind;
  unit?: NodeUnit;
  target?: number;
  xpReward?: number;
  evidence?: EvidenceKind;
  prereqNodeId?: string;
}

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
    throw new ApiError(data?.error ?? `Request failed (${response.status})`, response.status);
  }
  return data as T;
}

export interface StateResponse {
  state: AppState;
}

export interface ImportResponse extends StateResponse {
  updated: number;
  reset: number;
  skipped: number;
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
  editNode(treeId: string, nodeId: string, patch: TreeNodePatch): Promise<StateResponse> {
    return request<StateResponse>(
      `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },
  resetNode(treeId: string, nodeId: string): Promise<StateResponse & { removed: boolean }> {
    return request<StateResponse & { removed: boolean }>(
      `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}/override`,
      { method: 'DELETE' },
    );
  },
  createTree(input: NewTreeInput): Promise<StateResponse & { tree: SkillTree }> {
    return request<StateResponse & { tree: SkillTree }>('/api/trees', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateTree(treeId: string, input: TreeUpdateInput): Promise<StateResponse & { tree: SkillTree }> {
    return request<StateResponse & { tree: SkillTree }>(`/api/trees/${encodeURIComponent(treeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deleteTree(treeId: string): Promise<StateResponse & { removed: boolean }> {
    return request<StateResponse & { removed: boolean }>(`/api/trees/${encodeURIComponent(treeId)}`, {
      method: 'DELETE',
    });
  },
  createNode(treeId: string, input: NewNodeInput): Promise<StateResponse & { node: SkillNode }> {
    return request<StateResponse & { node: SkillNode }>(`/api/trees/${encodeURIComponent(treeId)}/nodes`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  deleteNode(treeId: string, nodeId: string): Promise<StateResponse & { removed: boolean }> {
    return request<StateResponse & { removed: boolean }>(
      `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}`,
      { method: 'DELETE' },
    );
  },
  importTree(treeId: string, payload: unknown): Promise<ImportResponse> {
    return request<ImportResponse>(`/api/trees/${encodeURIComponent(treeId)}/import`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  review(seasonId?: string): Promise<SeasonReview> {
    return request<SeasonReview>(`/api/review${seasonId ? `?season=${encodeURIComponent(seasonId)}` : ''}`);
  },
  weekly(day?: string): Promise<WeeklyReport> {
    return request<WeeklyReport>(`/api/weekly${day ? `?day=${encodeURIComponent(day)}` : ''}`);
  },
  insights(options: { days?: number; day?: string } = {}): Promise<InsightsView> {
    const params = new URLSearchParams();
    if (options.days !== undefined) params.set('days', String(options.days));
    if (options.day) params.set('day', options.day);
    const query = params.toString();
    return request<InsightsView>(`/api/insights${query ? `?${query}` : ''}`);
  },
  saveReviewNote(seasonId: string, note: string): Promise<{ saved: boolean; note: string }> {
    return request<{ saved: boolean; note: string }>('/api/review/note', {
      method: 'PUT',
      body: JSON.stringify({ seasonId, note }),
    });
  },
  authStatus(): Promise<AuthStatusView> {
    return request<AuthStatusView>('/api/auth/status');
  },
  login(password: string): Promise<{ ok: boolean; required?: boolean }> {
    return request<{ ok: boolean; required?: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  logout(): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  importSources(): Promise<{ sources: ImportSourceView[] }> {
    return request<{ sources: ImportSourceView[] }>('/api/import/sources');
  },
  runImport(
    source: ImportSourceId,
    options: { days?: number; fromDay?: string; toDay?: string; baseUrl?: string } = {},
  ): Promise<ImportResultView> {
    return request<ImportResultView>(`/api/import/${encodeURIComponent(source)}`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },
  inbox(status: InboxStatus | 'all' = 'pending'): Promise<{ events: InboxEventView[] }> {
    return request<{ events: InboxEventView[] }>(
      `/api/inbox?status=${encodeURIComponent(status)}`,
    );
  },
  resolveInbox(id: string, status: InboxStatus): Promise<{ updated: boolean; status: string }> {
    return request<{ updated: boolean; status: string }>(
      `/api/inbox/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify({ status }),
      },
    );
  },
  replayInbox(
    id: string,
  ): Promise<{ status: string; accepted: number; duplicates: number; inbox: number; eventId: string }> {
    return request<{ status: string; accepted: number; duplicates: number; inbox: number; eventId: string }>(
      `/api/inbox/${encodeURIComponent(id)}/replay`,
      { method: 'POST' },
    );
  },
  tokens(): Promise<{ tokens: ApiTokenView[] }> {
    return request<{ tokens: ApiTokenView[] }>('/api/tokens');
  },
  createToken(name: string): Promise<CreatedApiTokenView> {
    return request<CreatedApiTokenView>('/api/tokens', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },
  revokeToken(id: string): Promise<{ revoked: boolean }> {
    return request<{ revoked: boolean }>(`/api/tokens/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

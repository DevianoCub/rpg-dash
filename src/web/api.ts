import type { AppState, LogActivityInput, SeasonReview, TreeNodePatch } from '../shared/api.ts';
import type { EvidenceKind, NodeKind, NodeUnit, SkillNode, SkillTree } from '../core/types.ts';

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
    throw new Error(data?.error ?? `Request failed (${response.status})`);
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
  saveReviewNote(seasonId: string, note: string): Promise<{ saved: boolean; note: string }> {
    return request<{ saved: boolean; note: string }>('/api/review/note', {
      method: 'PUT',
      body: JSON.stringify({ seasonId, note }),
    });
  },
};

import type {
  AuthResponseDTO,
  CircuitDetailDTO,
  CircuitDocument,
  CircuitRevisionDTO,
  CircuitSummaryDTO,
  CustomICDefinition,
  EngineeringReport,
  PresetCircuitTemplate,
  TruthTableResult,
  UserDTO,
} from '@logicforge/shared-types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
const TOKEN_KEY = 'logicforge_jwt_token';
const LEGACY_TOKEN_KEY = 'logicforge_token';

export class ApiError extends Error {
  public readonly status?: number;
  public readonly isOfflineUnavailable: boolean;

  constructor(message: string, options?: { status?: number; isOfflineUnavailable?: boolean }) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.isOfflineUnavailable = Boolean(options?.isOfflineUnavailable);
  }
}

export function isOfflineApiError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.isOfflineUnavailable;
  }
  const msg = err instanceof Error ? err.message : '';
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('API unavailable')
  );
}

export function getStoredToken(): string | null {
  try {
    const primary = localStorage.getItem(TOKEN_KEY);
    if (primary) return primary;
    const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
    if (legacy) {
      localStorage.setItem(TOKEN_KEY, legacy);
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch (networkErr) {
    throw new ApiError(
      networkErr instanceof Error ? networkErr.message : 'Network request failed',
      { isOfflineUnavailable: true },
    );
  }

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? ((await res.json().catch(() => ({}))) as Record<string, unknown>) : {};
  if (!res.ok) {
    const errMsg = typeof payload.error === 'string' ? payload.error : `HTTP Error ${res.status}`;
    // Non-JSON responses (e.g. HTML 404/405 from static vite preview) indicate no live API server
    throw new ApiError(errMsg, {
      status: res.status,
      isOfflineUnavailable:
        !isJson && (res.status === 404 || res.status === 405 || res.status >= 502),
    });
  }
  if (!isJson && res.status !== 204) {
    throw new ApiError('API unavailable: non-JSON response', {
      status: res.status,
      isOfflineUnavailable: true,
    });
  }
  return payload as T;
}

export const api = {
  health: () => apiRequest<{ status: string; storageDriver: string; timestamp: string }>('/health'),

  register: (data: { email: string; username: string; fullName: string; password: string }) =>
    apiRequest<AuthResponseDTO>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: { email: string; password: string }) =>
    apiRequest<AuthResponseDTO>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  demoLogin: () =>
    apiRequest<AuthResponseDTO>('/auth/demo', {
      method: 'POST',
    }),

  logout: () => apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  me: () => apiRequest<{ user: UserDTO }>('/auth/me'),

  listPresets: () => apiRequest<{ presets: PresetCircuitTemplate[] }>('/circuits/presets'),

  listCircuits: (params?: { search?: string; category?: string; mine?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.search) query.set('search', params.search);
    if (params?.category) query.set('category', params.category);
    if (params?.mine) query.set('mine', 'true');
    const qs = query.toString();
    return apiRequest<{ circuits: CircuitSummaryDTO[] }>(`/circuits${qs ? `?${qs}` : ''}`);
  },

  getCircuit: (id: string) => apiRequest<{ circuit: CircuitDetailDTO }>(`/circuits/${id}`),

  createCircuit: (data: {
    title: string;
    description: string;
    category: string;
    isPublic: boolean;
    tags: string[];
    commitMessage?: string;
    schemaJson: CircuitDocument;
  }) =>
    apiRequest<{ circuit: CircuitDetailDTO }>('/circuits', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCircuit: (
    id: string,
    data: {
      title: string;
      description: string;
      category: string;
      isPublic: boolean;
      tags: string[];
      commitMessage?: string;
      schemaJson: CircuitDocument;
    },
  ) =>
    apiRequest<{ circuit: CircuitDetailDTO }>(`/circuits/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  forkCircuit: (id: string) =>
    apiRequest<{ circuit: CircuitDetailDTO }>(`/circuits/${id}/fork`, {
      method: 'POST',
    }),

  deleteCircuit: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/circuits/${id}`, {
      method: 'DELETE',
    }),

  listRevisions: (circuitId: string) =>
    apiRequest<{ revisions: CircuitRevisionDTO[] }>(`/circuits/${circuitId}/revisions`),

  restoreRevision: (circuitId: string, versionNumber: number) =>
    apiRequest<{ circuit: CircuitDetailDTO }>(
      `/circuits/${circuitId}/revisions/${versionNumber}/restore`,
      { method: 'POST' },
    ),

  getCircuitReport: (circuitId: string) =>
    apiRequest<{
      circuit: CircuitDetailDTO;
      report: EngineeringReport;
      runs: Array<{
        id: string;
        durationSimNs: number;
        processedEvents: number;
        criticalPathNs: number;
        status: string;
        createdAt: string;
      }>;
    }>(`/circuits/${circuitId}/report`),

  listCustomComponents: () =>
    apiRequest<{ customComponents: CustomICDefinition[] }>('/components/custom'),

  createCustomComponent: (data: Omit<CustomICDefinition, 'id'> & { isShared?: boolean }) =>
    apiRequest<{ customComponent: CustomICDefinition }>('/components/custom', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCustomComponent: (
    id: string,
    data: Partial<Omit<CustomICDefinition, 'id'>> & { isShared?: boolean },
  ) =>
    apiRequest<{ customComponent: CustomICDefinition }>(`/components/custom/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteCustomComponent: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/components/custom/${id}`, {
      method: 'DELETE',
    }),

  synthesizeTruthTable: (document: CircuitDocument, maxTruthTableInputs = 5) =>
    apiRequest<{ truthTable: TruthTableResult }>('/simulate/truth-table', {
      method: 'POST',
      body: JSON.stringify({ document, maxTruthTableInputs }),
    }),
};

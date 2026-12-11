import type {
  UserAccount,
  ProjectItem,
  PdfDocumentItem,
  EmployeeDailyStat,
  FormFieldConfig,
} from '../types/amory';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(
  /\/$/,
  ''
);
const SESSION_KEY = 'amory_access_token';
let accessToken = sessionStorage.getItem(SESSION_KEY);

function clearSession() {
  accessToken = null;
  sessionStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event('amory:unauthorized'));
}

async function errorMessage(res: Response, prefix = `Lỗi HTTP ${res.status}`) {
  try {
    const errBody = await res.json();
    if (typeof errBody?.detail === 'object' && errBody.detail?.message) {
      const list = Array.isArray(errBody.detail.errors)
        ? '\n- ' + errBody.detail.errors.join('\n- ')
        : '';
      return `${errBody.detail.message}${list}`;
    }
    if (errBody?.detail) return String(errBody.detail);
  } catch {
    // Keep the HTTP status when the server does not return JSON.
  }
  return prefix;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const message = await errorMessage(res);
    if (res.status === 401) clearSession();
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export interface BootstrapPayload {
  users: UserAccount[];
  projects: ProjectItem[];
  documents: PdfDocumentItem[];
  employeeStats: EmployeeDailyStat[];
}

export interface StructuredUploadPayload {
  mode: 'UPLOAD_FOND' | 'UPLOAD_BOX' | 'UPLOAD_EXISTING_FOND';
  projectId: string;
  fondId?: string;
  boxId?: string;
  caseFileId?: string;
  assignedUserId: string;
  items: { relativePath: string; file: File }[];
}

export interface StructuredUploadResponse {
  project: ProjectItem;
  documents: PdfDocumentItem[];
  summary: {
    fondsCreated: number;
    boxesCreated: number;
    casesCreated: number;
    filesUploaded: number;
    totalPages: number;
  };
}

export const api = {
  hasSession: () => Boolean(accessToken),
  logout: clearSession,

  getBootstrap: () => request<BootstrapPayload>('/api/bootstrap'),
  getCurrentUser: () => request<UserAccount>('/api/auth/me'),

  login: async (username: string, password: string) => {
    const result = await request<{ access_token: string; user: UserAccount }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }
    );
    accessToken = result.access_token;
    sessionStorage.setItem(SESSION_KEY, accessToken);
    return result;
  },

  createUser: (payload: {
    employeeCode: string;
    username: string;
    password: string;
    fullName: string;
    role: string;
    assignedProjectId: string;
    teamName: string;
    dailyPageTarget: number;
  }) =>
    request<UserAccount>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: string,
    patch: {
      role?: string;
      assignedProjectId?: string;
      teamName?: string;
      dailyPageTarget?: number;
      status?: string;
    }
  ) =>
    request<UserAccount>(`/api/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  resetUserPassword: (userId: string, password: string) =>
    request<{ ok: boolean }>(`/api/users/${userId}/password`, {
      method: 'PUT',
      body: JSON.stringify({ password }),
    }),

  deleteUser: (userId: string) =>
    request<{ ok: boolean }>(`/api/users/${userId}`, {
      method: 'DELETE',
    }),

  createProject: (payload: {
    projectCode: string;
    projectName: string;
    projectManager: string;
    clientUnit: string;
    targetPages: number;
    startDate: string;
    endDate: string;
    status: string;
  }) =>
    request<ProjectItem>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProject: (projectId: string, patch: Partial<ProjectItem>) =>
    request<ProjectItem>(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  updateProjectDailyProgress: (
    projectId: string,
    payload: { date: string; pagesDone: number }
  ) =>
    request<ProjectItem>(`/api/projects/${projectId}/daily-progress`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}`, {
      method: 'DELETE',
    }),

  saveProjectFormFields: (projectId: string, fields: FormFieldConfig[]) =>
    request<FormFieldConfig[]>(`/api/projects/${projectId}/form-fields`, {
      method: 'PUT',
      body: JSON.stringify(fields),
    }),

  addFond: (
    projectId: string,
    payload: { fondCode: string; fondName: string; targetPages: number }
  ) =>
    request<ProjectItem>(`/api/projects/${projectId}/fonds`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addBox: (fondId: string, payload: { boxCode: string; boxName: string }) =>
    request<ProjectItem>(`/api/fonds/${fondId}/boxes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addCaseFile: (
    boxId: string,
    payload: { caseCode: string; caseTitle: string; totalPages: number }
  ) =>
    request<ProjectItem>(`/api/boxes/${boxId}/case-files`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCasePages: (caseId: string, totalPages: number) =>
    request<ProjectItem>(`/api/case-files/${caseId}/pages`, {
      method: 'PATCH',
      body: JSON.stringify({ totalPages }),
    }),

  uploadStructuredFolder: async (
    params: StructuredUploadPayload
  ): Promise<StructuredUploadResponse> => {
    const formData = new FormData();
    formData.append('mode', params.mode);
    formData.append('projectId', params.projectId);
    formData.append('fondId', params.fondId || '');
    formData.append('boxId', params.boxId || '');
    formData.append('caseFileId', params.caseFileId || '');
    formData.append('assignedUserId', params.assignedUserId);

    params.items.forEach(({ relativePath, file }) => {
      formData.append('relativePaths', relativePath);
      formData.append('files', file);
    });

    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

    const res = await fetch(`${API_BASE}/api/documents/upload-structured`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const message = await errorMessage(res, 'Upload thư mục PDF thất bại');
      if (res.status === 401) clearSession();
      throw new Error(message);
    }
    return res.json();
  },

  uploadDocuments: async (
    projectId: string,
    fondId: string,
    boxId: string,
    caseFileId: string,
    assignedUserId: string,
    files: File[]
  ): Promise<PdfDocumentItem[]> => {
    const formData = new FormData();
    formData.append('projectId', projectId);
    formData.append('fondId', fondId);
    formData.append('boxId', boxId);
    formData.append('caseFileId', caseFileId);
    formData.append('assignedUserId', assignedUserId);
    files.forEach((file) => formData.append('files', file));

    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const res = await fetch(`${API_BASE}/api/documents/upload`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const message = await errorMessage(res, 'Upload PDF thất bại');
      if (res.status === 401) clearSession();
      throw new Error(message);
    }
    return res.json();
  },

  getDocumentFile: async (docId: string): Promise<Blob> => {
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const res = await fetch(`${API_BASE}/api/documents/${docId}/file`, { headers });
    if (!res.ok) {
      const message = await errorMessage(res);
      if (res.status === 401) clearSession();
      throw new Error(message);
    }
    return res.blob();
  },

  saveDocumentEntry: (
    docId: string,
    payload: {
      formValues: Record<string, string>;
      startedAt: string;
      completedAt: string;
      durationSeconds: number;
      status?: string;
    }
  ) =>
    request<PdfDocumentItem>(`/api/documents/${docId}/entry`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewDocument: (docId: string, decision: 'APPROVE' | 'RETURN', reviewNote?: string) =>
    request<PdfDocumentItem>(`/api/documents/${docId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, reviewNote }),
    }),

  reportDocumentError: (
    docId: string,
    errorNote: string | null,
    reportedBy?: string
  ) =>
    request<PdfDocumentItem>(`/api/documents/${docId}/error-note`, {
      method: 'PATCH',
      body: JSON.stringify({ errorNote, reportedBy }),
    }),
};
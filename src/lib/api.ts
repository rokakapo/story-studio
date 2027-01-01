import type { MergeConflict } from './merge';
import { AuthSession, FilmProject } from '../types';

function cleanBase(workerUrl: string): string {
  return workerUrl.trim().replace(/\/+$/, '');
}

let refreshHandler: ((baseUrl: string) => Promise<string | null>) | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

export function configureAuthRefresh(handler: ((baseUrl: string) => Promise<string | null>) | null) {
  refreshHandler = handler;
}

async function tryRefreshToken(baseUrl: string): Promise<string | null> {
  if (!refreshHandler) return null;
  if (!inFlightRefresh) {
    inFlightRefresh = refreshHandler(baseUrl).finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

export async function refreshCloudSession(
  baseUrl: string,
  refreshToken: string
): Promise<{ accessToken: string; user: AuthSession['user'] }> {
  const res = await fetch(`${cleanBase(baseUrl)}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    accessToken?: string;
    user?: AuthSession['user'];
    error?: string;
  };
  if (!res.ok || !data.accessToken || !data.user) {
    throw new Error(data.error || 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً');
  }
  return { accessToken: data.accessToken, user: data.user };
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: RequestInit = {},
  token?: string,
  isRetry = false
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${cleanBase(baseUrl)}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && token && !isRetry && !path.startsWith('/api/auth/')) {
    const newToken = await tryRefreshToken(baseUrl);
    if (newToken) {
      return request<T>(baseUrl, path, options, newToken, true);
    }
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `خطأ من الخادم (${res.status})`);
  }
  return data;
}

export async function loginCloud(
  baseUrl: string,
  email: string,
  password: string
): Promise<AuthSession> {
  return request<AuthSession>(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, deviceLabel: 'Story Studio Desktop' }),
  });
}

export async function registerCloud(
  baseUrl: string,
  name: string,
  email: string,
  password: string
): Promise<AuthSession> {
  return request<AuthSession>(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password, deviceLabel: 'Story Studio Desktop' }),
  });
}

export async function logoutCloud(baseUrl: string, refreshToken: string): Promise<void> {
  await request(baseUrl, '/api/auth/logout', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  }).catch(() => undefined);
}

export async function fetchCloudProjects(
  baseUrl: string,
  token: string
): Promise<FilmProject[]> {
  const res = await request<{
    projects: Array<{
      id: string;
      title: string;
      subtitle: string;
      version: number;
      archived: boolean;
      updatedAt: string;
      myRole: string;
      data: FilmProject;
    }>;
  }>(baseUrl, '/api/projects', {}, token);

  return (res.projects ?? []).map((item) => ({
    ...item.data,
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    archived: item.archived,
    updatedAt: item.updatedAt,
    myRole: item.myRole,
  }));
}

export async function syncProjectToCloud(
  baseUrl: string,
  token: string,
  project: FilmProject,
  base?: FilmProject
): Promise<{
  ok: boolean;
  version: number;
  updatedAt: string;
  data: FilmProject;
  conflicts: MergeConflict[];
  rejected?: string[];
}> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(project.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        id: project.id,
        title: project.title,
        subtitle: project.subtitle,
        archived: project.archived,
        data: project,
        base,
      }),
    },
    token
  );
}

export interface ActivityEntry {
  entryId: string;
  action: string;
  at: string;
  userId: string;
  userName: string;
  name?: string;
  fields?: string[];
  source?: string;
}

export async function fetchProjectActivity(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<ActivityEntry[]> {
  const res = await request<{ activity: ActivityEntry[] }>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/activity`,
    {},
    token
  );
  return res.activity ?? [];
}

export interface CloudMemberRow {
  id: string;
  name: string;
  email: string;
  role: string;
  added_at: string;
}

export async function listCloudMembers(
  baseUrl: string,
  token: string,
  projectId: string
): Promise<{ members: CloudMemberRow[]; myRole: string }> {
  return request(baseUrl, `/api/projects/${encodeURIComponent(projectId)}/members`, {}, token);
}

export async function assignCloudMemberRole(
  baseUrl: string,
  token: string,
  projectId: string,
  email: string,
  role: string
): Promise<{ ok: boolean; member: CloudMemberRow }> {
  return request(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/members`,
    {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    },
    token
  );
}

export interface InvitationCreateResult {
  ok: boolean;
  id: string;
  token: string;
  inviteUrl: string;
  name: string;
  email: string;
  role: string;
  expiresAt: string;
}

export async function createProjectInvitation(
  baseUrl: string,
  token: string,
  projectId: string,
  payload: { name: string; email: string; role: string }
): Promise<InvitationCreateResult> {
  return request<InvitationCreateResult>(
    baseUrl,
    `/api/projects/${encodeURIComponent(projectId)}/invitations`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export interface InvitationPreview {
  name: string;
  email: string;
  role: string;
  projectTitle: string;
  expiresAt: string;
}

export async function previewInvitation(
  baseUrl: string,
  inviteToken: string
): Promise<InvitationPreview> {
  const res = await request<{ invitation: InvitationPreview }>(
    baseUrl,
    `/api/auth/invite/${encodeURIComponent(inviteToken)}`
  );
  return res.invitation;
}

export async function acceptInvitation(
  baseUrl: string,
  payload: { token: string; name: string; password: string }
): Promise<AuthSession & { projectId: string }> {
  return request<AuthSession & { projectId: string }>(
    baseUrl,
    '/api/auth/accept-invite',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, deviceLabel: 'Story Studio Web' }),
    }
  );
}

export async function uploadProjectAsset(
  baseUrl: string,
  token: string,
  projectId: string,
  file: File,
  meta: { category: string; sceneId?: string },
  isRetry = false
): Promise<{ ok: boolean; id: string; r2Key: string; filename: string; sizeBytes: number }> {
  const form = new FormData();
  form.append('file', file);
  form.append('category', meta.category);
  if (meta.sceneId) form.append('sceneId', meta.sceneId);

  const res = await fetch(`${cleanBase(baseUrl)}/api/assets/${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });
  if (res.status === 401 && !isRetry) {
    const newToken = await tryRefreshToken(baseUrl);
    if (newToken) {
      return uploadProjectAsset(baseUrl, newToken, projectId, file, meta, true);
    }
  }
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    id?: string;
    r2Key?: string;
    filename?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error || `فشل رفع الملف (${res.status})`);
  }
  return {
    ok: true,
    id: data.id,
    r2Key: data.r2Key ?? '',
    filename: data.filename ?? file.name,
    sizeBytes: data.sizeBytes ?? file.size,
  };
}

export async function fetchProjectAssetBlob(
  baseUrl: string,
  token: string,
  projectId: string,
  assetId: string,
  isRetry = false
): Promise<Blob> {
  const res = await fetch(
    `${cleanBase(baseUrl)}/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (res.status === 401 && !isRetry) {
    const newToken = await tryRefreshToken(baseUrl);
    if (newToken) {
      return fetchProjectAssetBlob(baseUrl, newToken, projectId, assetId, true);
    }
  }
  if (!res.ok) {
    throw new Error(`تعذر تحميل الملف (${res.status})`);
  }
  return res.blob();
}

export async function deleteProjectAsset(
  baseUrl: string,
  token: string,
  projectId: string,
  assetId: string,
  isRetry = false
): Promise<void> {
  const res = await fetch(
    `${cleanBase(baseUrl)}/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  ).catch(() => null);
  if (res && res.status === 401 && !isRetry) {
    const newToken = await tryRefreshToken(baseUrl);
    if (newToken) {
      await deleteProjectAsset(baseUrl, newToken, projectId, assetId, true);
    }
  }
}

/**
 * Opens a realtime WebSocket connection to the project's Cloudflare Durable Object room.
 * Whenever Desktop or Web updates the project, all other connected devices receive
 * the event immediately and pull the latest snapshot from D1.
 */
export function connectProjectRealtime(
  baseUrl: string,
  token: string,
  projectId: string,
  onUpdate: (event: { type: string; projectId: string; version?: number; by?: string }) => void
): () => void {
  const wsBase = cleanBase(baseUrl).replace(/^http/i, 'ws');
  const url = `${wsBase}/api/projects/${encodeURIComponent(projectId)}/ws?token=${encodeURIComponent(token)}`;
  let closed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    try {
      socket = new WebSocket(url);
      socket.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as {
            type: string;
            projectId: string;
            version?: number;
            by?: string;
          };
          if (parsed?.type === 'project.updated') {
            onUpdate(parsed);
          }
        } catch {
          // Ignore non-JSON frames
        }
      };
      socket.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    } catch {
      if (!closed) {
        reconnectTimer = window.setTimeout(connect, 5000);
      }
    }
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  };
}

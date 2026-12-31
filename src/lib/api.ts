import { AuthSession, FilmProject } from '../types';

function cleanBase(workerUrl: string): string {
  return workerUrl.trim().replace(/\/+$/, '');
}

async function request<T>(
  baseUrl: string,
  path: string,
  options: RequestInit = {},
  token?: string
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
  project: FilmProject
): Promise<{ ok: boolean; version: number; updatedAt: string }> {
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
      }),
    },
    token
  );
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
  meta: { category: string; sceneId?: string }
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
  assetId: string
): Promise<Blob> {
  const res = await fetch(
    `${cleanBase(baseUrl)}/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new Error(`تعذر تحميل الملف (${res.status})`);
  }
  return res.blob();
}

export async function deleteProjectAsset(
  baseUrl: string,
  token: string,
  projectId: string,
  assetId: string
): Promise<void> {
  await fetch(
    `${cleanBase(baseUrl)}/api/assets/${encodeURIComponent(projectId)}/${encodeURIComponent(assetId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  ).catch(() => undefined);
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

import type { BoardDocument } from '../types/board';
import { getCurrentFirebaseIdToken, logout as firebaseLogout } from './googleAuth';

export interface VpsUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarId: string;
  role: 'teacher' | 'student';
  firebaseUid?: string | null;
  authProvider?: 'firebase' | 'vps';
  createdAt: string;
  updatedAt: string;
}

export interface VpsBoardSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface VpsBoardDetail extends VpsBoardSummary {
  ownerId: string;
  documentJson: string;
}

// Held strictly in JS memory (never localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;
let activeAuthKind: 'vps' | 'firebase' | null = null;

export function getVpsApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_VPS_API_URL ?? '').trim().replace(/\/+$/, '');
  return configured;
}

export function getVpsSocketUrl(): string {
  const socketUrl = (import.meta.env.VITE_VPS_SOCKET_URL ?? '').trim().replace(/\/+$/, '');
  if (socketUrl) return socketUrl;
  const apiUrl = getVpsApiBaseUrl();
  if (apiUrl) return apiUrl;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function setVpsSessionToken(token: string | null, kind: 'vps' | 'firebase' = 'vps'): void {
  inMemoryBearerToken = token;
  activeAuthKind = token ? kind : null;
}

export function getVpsSessionToken(): string | null {
  return inMemoryBearerToken;
}

async function resolveActiveBearerToken(): Promise<string | null> {
  if (activeAuthKind === 'firebase') {
    const freshToken = await getCurrentFirebaseIdToken();
    if (freshToken) {
      inMemoryBearerToken = freshToken;
      return freshToken;
    }
  }
  return inMemoryBearerToken;
}

async function vpsFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = getVpsApiBaseUrl();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization')) {
    const token = await resolveActiveBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`${base}${path}`, {
    ...init,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Lỗi máy chủ VPS (${res.status}).`;
    throw new Error(errMsg);
  }
  return payload as T;
}

/**
 * Exchanges a verified Firebase Auth ID Token with the VPS backend to sync/create
 * the user's record inside the VPS SQLite database (`users` + `saved_boards`).
 */
export async function vpsSyncFirebaseSession(
  idToken: string,
  avatarId?: string
): Promise<VpsUser> {
  inMemoryBearerToken = idToken;
  activeAuthKind = 'firebase';
  const data = await vpsFetch<{ user: VpsUser }>('/api/auth/firebase', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ avatarId }),
  });
  return data.user;
}

export async function vpsRegister(input: {
  username: string;
  email: string;
  password: string;
  displayName?: string;
  avatarId?: string;
}): Promise<{ user: VpsUser; token: string }> {
  const data = await vpsFetch<{ user: VpsUser; token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  inMemoryBearerToken = data.token;
  activeAuthKind = 'vps';
  return data;
}

export async function vpsLogin(input: {
  identifier: string;
  password: string;
}): Promise<{ user: VpsUser; token: string }> {
  const data = await vpsFetch<{ user: VpsUser; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  inMemoryBearerToken = data.token;
  activeAuthKind = 'vps';
  return data;
}

export async function vpsLogout(): Promise<void> {
  const kind = activeAuthKind;
  try {
    if (kind === 'vps' && inMemoryBearerToken) {
      await vpsFetch('/api/auth/logout', { method: 'POST' });
    }
    if (kind === 'firebase') {
      await firebaseLogout();
    }
  } finally {
    inMemoryBearerToken = null;
    activeAuthKind = null;
  }
}

export async function vpsUpdateProfile(patch: {
  displayName?: string;
  avatarId?: string;
}): Promise<VpsUser> {
  const data = await vpsFetch<{ user: VpsUser }>('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  return data.user;
}

export async function vpsListBoards(): Promise<VpsBoardSummary[]> {
  const data = await vpsFetch<{ boards: VpsBoardSummary[] }>('/api/boards');
  return data.boards;
}

export async function vpsSaveBoard(input: {
  id?: string;
  roomId: string;
  title: string;
  document: BoardDocument;
}): Promise<VpsBoardSummary> {
  const data = await vpsFetch<{ board: VpsBoardSummary }>('/api/boards', {
    method: 'POST',
    body: JSON.stringify({
      id: input.id,
      roomId: input.roomId,
      title: input.title,
      documentJson: JSON.stringify(input.document),
    }),
  });
  return data.board;
}

export async function vpsGetBoard(boardId: string): Promise<VpsBoardDetail> {
  const data = await vpsFetch<{ board: VpsBoardDetail }>(`/api/boards/${encodeURIComponent(boardId)}`);
  return data.board;
}

export async function vpsDeleteBoard(boardId: string): Promise<void> {
  await vpsFetch(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'DELETE',
  });
}

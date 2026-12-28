import type { BoardDocument } from '../types/board';
import { getCurrentFirebaseIdToken, logout as firebaseLogout } from './googleAuth';
import { getSupabaseClient, isSupabaseConfigured, SUPABASE_PROJECT_URL } from './supabaseClient';

export interface VpsUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarId: string;
  role: 'teacher' | 'student';
  firebaseUid?: string | null;
  authProvider?: 'firebase' | 'vps' | 'supabase';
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
let activeAuthKind: 'vps' | 'firebase' | 'supabase' | null = null;

export function getVpsApiBaseUrl(): string {
  if (isSupabaseConfigured()) {
    return `Supabase Cloud (${SUPABASE_PROJECT_URL.replace(/^https?:\/\//, '')})`;
  }
  const configured = (import.meta.env.VITE_VPS_API_URL ?? '').trim().replace(/\/+$/, '');
  return configured;
}

export function getVpsSocketUrl(): string {
  const socketUrl = (import.meta.env.VITE_VPS_SOCKET_URL ?? '').trim().replace(/\/+$/, '');
  if (socketUrl) return socketUrl;
  const configured = (import.meta.env.VITE_VPS_API_URL ?? '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function setVpsSessionToken(token: string | null, kind: 'vps' | 'firebase' | 'supabase' = 'supabase'): void {
  inMemoryBearerToken = token;
  activeAuthKind = token ? kind : null;
}

export function getVpsSessionToken(): string | null {
  return inMemoryBearerToken;
}

interface ProfileRow {
  id: string;
  username: string;
  email: string;
  display_name: string;
  avatar_id: string;
  role: 'teacher' | 'student';
  created_at: string;
  updated_at: string;
}

function mapProfileRowToUser(row: ProfileRow): VpsUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    avatarId: row.avatar_id || 'nian',
    role: row.role === 'teacher' ? 'teacher' : 'student',
    authProvider: 'supabase',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fallbackUsernameFromEmail(email: string, id: string): string {
  const prefix = email
    .split('@')[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 18);
  return prefix && prefix.length >= 3 ? prefix : `ancav_${id.slice(0, 6)}`;
}

async function ensureSupabaseProfile(
  authUser: { id: string; email?: string | null; user_metadata?: Record<string, unknown> },
  override?: { username?: string; displayName?: string; avatarId?: string }
): Promise<VpsUser> {
  const supabase = getSupabaseClient();
  const { data: existing, error: selectErr } = await supabase
    .from('profiles')
    .select('id, username, email, display_name, avatar_id, role, created_at, updated_at')
    .eq('id', authUser.id)
    .maybeSingle<ProfileRow>();

  if (selectErr) {
    throw new Error(`Không thể tải hồ sơ từ Supabase: ${selectErr.message}`);
  }

  if (existing) {
    return mapProfileRowToUser(existing);
  }

  const email = (authUser.email ?? '').trim() || `${authUser.id.slice(0, 8)}@ancav.local`;
  const metaUsername =
    typeof authUser.user_metadata?.username === 'string' ? authUser.user_metadata.username : '';
  const metaDisplay =
    typeof authUser.user_metadata?.display_name === 'string' ? authUser.user_metadata.display_name : '';
  const metaAvatar =
    typeof authUser.user_metadata?.avatar_id === 'string' ? authUser.user_metadata.avatar_id : '';

  const baseUsername = (override?.username || metaUsername || fallbackUsernameFromEmail(email, authUser.id))
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 24);
  const displayName = (override?.displayName || metaDisplay || baseUsername || 'ANCAV Member').trim();
  const avatarId = (override?.avatarId || metaAvatar || 'nian').trim();

  const { data: inserted, error: insertErr } = await supabase
    .from('profiles')
    .upsert(
      {
        id: authUser.id,
        username: baseUsername || `ancav_${authUser.id.slice(0, 6)}`,
        email,
        display_name: displayName,
        avatar_id: avatarId,
        role: 'student',
      },
      { onConflict: 'id' }
    )
    .select('id, username, email, display_name, avatar_id, role, created_at, updated_at')
    .single<ProfileRow>();

  if (insertErr) {
    // Handle rare duplicate username collision by suffixing 4 chars of user id
    if (insertErr.code === '23505') {
      const uniqueName = `${(baseUsername || 'ancav').slice(0, 18)}_${authUser.id.slice(0, 4)}`;
      const retry = await supabase
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            username: uniqueName,
            email,
            display_name: displayName,
            avatar_id: avatarId,
            role: 'student',
          },
          { onConflict: 'id' }
        )
        .select('id, username, email, display_name, avatar_id, role, created_at, updated_at')
        .single<ProfileRow>();
      if (retry.error) {
        throw new Error(`Không thể tạo hồ sơ Supabase: ${retry.error.message}`);
      }
      return mapProfileRowToUser(retry.data);
    }
    throw new Error(`Không thể tạo hồ sơ Supabase: ${insertErr.message}`);
  }

  return mapProfileRowToUser(inserted);
}

/**
 * Restores an existing Supabase session on page reload if the user is signed in.
 */
export async function restoreSupabaseSession(): Promise<VpsUser | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) return null;

  inMemoryBearerToken = data.session.access_token;
  activeAuthKind = 'supabase';
  return ensureSupabaseProfile(data.session.user);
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
  const configured = (import.meta.env.VITE_VPS_API_URL ?? '').trim().replace(/\/+$/, '');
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

  const res = await fetch(`${configured}${path}`, {
    ...init,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Lỗi máy chủ (${res.status}).`;
    throw new Error(errMsg);
  }
  return payload as T;
}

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

function getAppRedirectUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return `${window.location.origin}${window.location.pathname}`;
}

export async function vpsSignInWithOAuth(provider: 'google' | 'discord' | 'github'): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình Supabase để đăng nhập mạng xã hội.');
  }
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: getAppRedirectUrl(),
    },
  });
  if (error) {
    throw new Error(error.message || `Không thể đăng nhập bằng ${provider}.`);
  }
}

export async function vpsResetPassword(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Vui lòng nhập đúng địa chỉ Email để đặt lại mật khẩu.');
  }
  if (!isSupabaseConfigured()) {
    throw new Error('Tính năng đặt lại mật khẩu yêu cầu kết nối Supabase.');
  }
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: getAppRedirectUrl(),
  });
  if (error) {
    throw new Error(error.message || 'Không thể gửi email đặt lại mật khẩu.');
  }
}

export async function vpsRegister(input: {
  username: string;
  email: string;
  password: string;
  displayName?: string;
  avatarId?: string;
}): Promise<{ user: VpsUser; token: string }> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanUsername = input.username.trim().toLowerCase();
    const displayName = (input.displayName || cleanUsername || 'ANCAV Member').trim();
    const avatarId = (input.avatarId || 'nian').trim();

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: input.password,
      options: {
        emailRedirectTo: getAppRedirectUrl(),
        data: {
          username: cleanUsername,
          display_name: displayName,
          avatar_id: avatarId,
        },
      },
    });

    if (error) {
      throw new Error(error.message || 'Đăng ký tài khoản Supabase thất bại.');
    }

    if (!data.user) {
      throw new Error('Không nhận được thông tin tài khoản từ Supabase.');
    }

    if (!data.session) {
      throw new Error(
        'Đăng ký thành công! Vui lòng mở hộp thư email để xác nhận tài khoản rồi đăng nhập lại.'
      );
    }

    inMemoryBearerToken = data.session.access_token;
    activeAuthKind = 'supabase';
    const user = await ensureSupabaseProfile(data.user, {
      username: cleanUsername,
      displayName,
      avatarId,
    });
    return { user, token: data.session.access_token };
  }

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
  if (isSupabaseConfigured()) {
    const cleanId = input.identifier.trim().toLowerCase();
    const supabase = getSupabaseClient();

    // Support username login via server-side Edge Function (never leaks email to client)
    if (!cleanId.includes('@')) {
      const { data: fnData, error: fnError } = await supabase.functions.invoke<{
        access_token?: string;
        refresh_token?: string;
        error?: string;
      }>('ancav-login', {
        body: { identifier: cleanId, password: input.password },
      });

      if (fnError || !fnData?.access_token || !fnData?.refresh_token) {
        throw new Error(fnData?.error || 'Tên đăng nhập hoặc mật khẩu không đúng.');
      }

      const { data: sessionRes, error: setErr } = await supabase.auth.setSession({
        access_token: fnData.access_token,
        refresh_token: fnData.refresh_token,
      });

      if (setErr || !sessionRes.session || !sessionRes.user) {
        throw new Error(setErr?.message || 'Không thể khởi tạo phiên đăng nhập Supabase.');
      }

      inMemoryBearerToken = sessionRes.session.access_token;
      activeAuthKind = 'supabase';
      const user = await ensureSupabaseProfile(sessionRes.user);
      return { user, token: sessionRes.session.access_token };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanId,
      password: input.password,
    });

    if (error) {
      throw new Error(error.message || 'Email hoặc mật khẩu không đúng.');
    }
    if (!data.session || !data.user) {
      throw new Error('Không thể khởi tạo phiên đăng nhập Supabase.');
    }

    inMemoryBearerToken = data.session.access_token;
    activeAuthKind = 'supabase';
    const user = await ensureSupabaseProfile(data.user);
    return { user, token: data.session.access_token };
  }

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
    if (isSupabaseConfigured() && kind === 'supabase') {
      await getSupabaseClient().auth.signOut();
    } else if (kind === 'vps' && inMemoryBearerToken) {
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
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) {
      throw new Error('Bạn cần đăng nhập để đồng bộ hồ sơ.');
    }
    const updatePayload: Record<string, string> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
      updatePayload.display_name = patch.displayName.trim();
    }
    if (typeof patch.avatarId === 'string' && patch.avatarId.trim()) {
      updatePayload.avatar_id = patch.avatarId.trim();
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId)
      .select('id, username, email, display_name, avatar_id, role, created_at, updated_at')
      .single<ProfileRow>();

    if (error) {
      throw new Error(`Cập nhật hồ sơ Supabase thất bại: ${error.message}`);
    }
    return mapProfileRowToUser(data);
  }

  const data = await vpsFetch<{ user: VpsUser }>('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  return data.user;
}

export async function vpsListBoards(): Promise<VpsBoardSummary[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('saved_boards')
      .select('id, room_id, title, updated_at')
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      throw new Error(`Không thể tải danh sách bảng từ Supabase: ${error.message}`);
    }

    return (data ?? []).map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      title: String(row.title),
      updatedAt: String(row.updated_at),
    }));
  }

  const data = await vpsFetch<{ boards: VpsBoardSummary[] }>('/api/boards');
  return data.boards;
}

export async function vpsSaveBoard(input: {
  id?: string;
  roomId: string;
  title: string;
  document: BoardDocument;
}): Promise<VpsBoardSummary> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const ownerId = sessionData.session?.user?.id;
    if (!ownerId) {
      throw new Error('Bạn cần đăng nhập để lưu bảng lên Supabase.');
    }

    const nowIso = new Date().toISOString();
    if (input.id && /^\d+$/.test(input.id)) {
      const { data, error } = await supabase
        .from('saved_boards')
        .update({
          room_id: input.roomId,
          title: input.title,
          document_json: input.document,
          updated_at: nowIso,
        })
        .eq('id', Number(input.id))
        .eq('owner_id', ownerId)
        .select('id, room_id, title, updated_at')
        .single();

      if (error) {
        throw new Error(`Cập nhật bảng trên Supabase thất bại: ${error.message}`);
      }
      return {
        id: String(data.id),
        roomId: String(data.room_id),
        title: String(data.title),
        updatedAt: String(data.updated_at),
      };
    }

    const { data, error } = await supabase
      .from('saved_boards')
      .insert({
        owner_id: ownerId,
        room_id: input.roomId,
        title: input.title,
        document_json: input.document,
        updated_at: nowIso,
      })
      .select('id, room_id, title, updated_at')
      .single();

    if (error) {
      throw new Error(`Lưu bảng lên Supabase thất bại: ${error.message}`);
    }

    return {
      id: String(data.id),
      roomId: String(data.room_id),
      title: String(data.title),
      updatedAt: String(data.updated_at),
    };
  }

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
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('saved_boards')
      .select('id, owner_id, room_id, title, document_json, updated_at')
      .eq('id', Number(boardId))
      .single();

    if (error) {
      throw new Error(`Không thể tải bảng từ Supabase: ${error.message}`);
    }

    return {
      id: String(data.id),
      ownerId: String(data.owner_id),
      roomId: String(data.room_id),
      title: String(data.title),
      documentJson:
        typeof data.document_json === 'string'
          ? data.document_json
          : JSON.stringify(data.document_json),
      updatedAt: String(data.updated_at),
    };
  }

  const data = await vpsFetch<{ board: VpsBoardDetail }>(`/api/boards/${encodeURIComponent(boardId)}`);
  return data.board;
}

export async function vpsDeleteBoard(boardId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('saved_boards')
      .delete()
      .eq('id', Number(boardId));

    if (error) {
      throw new Error(`Xóa bảng khỏi Supabase thất bại: ${error.message}`);
    }
    return;
  }

  await vpsFetch(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'DELETE',
  });
}

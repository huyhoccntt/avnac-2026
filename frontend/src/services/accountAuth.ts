import type { BoardDocument, NotriStyleConfig, PresenceStatus } from '../types/board';
import type { NotriOrder, NotriOrderStatus, NotriPlan } from '../types/notriPayment';
import { getCurrentFirebaseIdToken, logout as firebaseLogout } from './googleAuth';
import { isSupabaseConfigured } from './supabaseClient';
import {
  restoreSupabaseSession,
  vpsDeleteBoard,
  vpsGetBoard,
  vpsListBoards,
  vpsLogin,
  vpsLogout,
  vpsRegister,
  vpsSaveBoard,
  vpsUpdateProfile,
  type VpsUser,
} from './vpsAuth';

function mapVpsUserToAccountUser(u: VpsUser): AccountUser {
  return {
    id: u.id,
    isAdmin: false,
    isNotri: false,
    isNotriPro: false,
    username: u.username,
    email: u.email,
    displayName: u.displayName,
    avatarId: u.avatarId || 'nian',
    role: u.role,
    firebaseUid: u.firebaseUid ?? null,
    authProvider: 'local',
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function useSupabaseBackend(): boolean {
  return !getApiBaseUrl() && isSupabaseConfigured();
}


export interface AccountUser {
  id: string;
  isAdmin: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriExpiresAt?: string | null;
  username: string;
  email: string;
  displayName: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  birthday?: string | null;
  bioStatus?: string | null;
  presenceStatus?: PresenceStatus;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
  notriStyle?: NotriStyleConfig | null;
  xp?: number;
  easterEggIds?: string[];
  role: 'teacher' | 'student';
  firebaseUid?: string | null;
  authProvider?: 'firebase' | 'local';
  hasLocalPassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedLoginProfile {
  identifier: string;
  username: string;
  displayName: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  rememberToken: string;
  savedAt: number;
}

export type FriendRelation = 'none' | 'outgoing' | 'incoming' | 'friends' | 'self';
export interface SocialProfile {
  decorationId?: 'lunar' | 'rose' | null;
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  birthday?: string | null;
  bioStatus?: string | null;
  presenceStatus?: PresenceStatus;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
  notriStyle?: NotriStyleConfig | null;
  xp?: number;
  easterEggIds?: string[];
  createdAt?: string;
  isNotri: boolean;
  isNotriPro: boolean;
  isAdmin: boolean;
  relation: FriendRelation;
}

export async function accountGetSocialProfile(id: string): Promise<SocialProfile> {
  return (await apiFetch<{ profile: SocialProfile }>(`/api/profiles/${encodeURIComponent(id)}`)).profile;
}
export async function accountListFriends(): Promise<SocialProfile[]> {
  return (await apiFetch<{ friends: SocialProfile[] }>('/api/friends')).friends;
}
export async function accountSetDecoration(decorationId: 'lunar' | 'rose' | null): Promise<void> {
  await apiFetch('/api/profile-decoration', { method: 'PUT', body: JSON.stringify({ decorationId }) });
}
export async function accountChangeFriend(id: string, action: 'request' | 'accept' | 'remove'): Promise<FriendRelation> {
  return (await apiFetch<{ relation: FriendRelation }>(`/api/friends/${encodeURIComponent(id)}`, {
    method: 'POST', body: JSON.stringify({ action })
  })).relation;
}

export interface AccountBoardSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface AccountBoardDetail extends AccountBoardSummary {
  ownerId: string;
  documentJson: string;
}

export interface SavedPrivateRoomSummary {
  id: string;
  roomId: string;
  title: string;
  updatedAt: string;
}

export interface SavedPrivateRoomDetail extends SavedPrivateRoomSummary {
  userId: string;
  payloadJson: string;
}

export type SavePrivateRoomResult =
  | {
      ok: true;
      room: SavedPrivateRoomSummary;
      replacedIds: string[];
      quota: number;
    }
  | {
      ok: false;
      quotaReached: true;
      quota: number;
      existingRooms: SavedPrivateRoomSummary[];
      error: string;
    };

const SESSION_TOKEN_STORAGE_KEY = 'anva_account_session_v1';
const SAVED_LOGIN_STORAGE_KEY = 'anva_saved_login_v1';
const REMEMBER_PREF_STORAGE_KEY = 'anva_remember_login_pref_v1';
const MANUAL_SIGNOUT_SESSION_KEY = 'anva_manual_signout_v1';

function readStoredSessionToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const sessionRaw = window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    if (sessionRaw && sessionRaw.trim().length > 0) return sessionRaw.trim();
    const localRaw = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    return localRaw && localRaw.trim().length > 0 ? localRaw.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredSessionToken(token: string | null, persistent = false): void {
  try {
    if (typeof window === 'undefined') return;
    if (token && token.trim().length > 0) {
      const clean = token.trim();
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
      if (persistent) {
        window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      }
      window.sessionStorage.removeItem(MANUAL_SIGNOUT_SESSION_KEY);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getRememberLoginPreference(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const raw = window.localStorage.getItem(REMEMBER_PREF_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function setRememberLoginPreference(remember: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(REMEMBER_PREF_STORAGE_KEY, remember ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getSavedLoginProfile(): SavedLoginProfile | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SAVED_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLoginProfile>;
    if (
      !parsed ||
      typeof parsed.username !== 'string' ||
      typeof parsed.rememberToken !== 'string' ||
      !parsed.rememberToken.trim()
    ) {
      return null;
    }
    return {
      identifier:
        typeof parsed.identifier === 'string' && parsed.identifier.trim()
          ? parsed.identifier.trim()
          : parsed.username,
      username: parsed.username,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : parsed.username,
      avatarId: typeof parsed.avatarId === 'string' ? parsed.avatarId : 'nian',
      customAvatarUrl: typeof parsed.customAvatarUrl === 'string' ? parsed.customAvatarUrl : null,
      rememberToken: parsed.rememberToken.trim(),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeSavedLoginProfile(profile: SavedLoginProfile | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (profile) {
      window.localStorage.setItem(SAVED_LOGIN_STORAGE_KEY, JSON.stringify(profile));
    } else {
      window.localStorage.removeItem(SAVED_LOGIN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function isManualSignOutActive(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(MANUAL_SIGNOUT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

let inMemoryBearerToken: string | null = readStoredSessionToken();
let activeAuthKind: 'local' | 'firebase' | null = inMemoryBearerToken ? 'local' : null;

export function getApiBaseUrl(): string {
  const configured = (
    import.meta.env.VITE_API_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  return configured;
}

export function getSocketUrl(): string {
  const socketUrl = (
    import.meta.env.VITE_SOCKET_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (socketUrl) return socketUrl;
  const apiUrl = getApiBaseUrl();
  if (apiUrl) return apiUrl;
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function setAccountSessionToken(token: string | null, kind: 'local' | 'firebase' = 'local'): void {
  inMemoryBearerToken = token;
  activeAuthKind = token ? kind : null;
  if (kind === 'local') {
    writeStoredSessionToken(token);
  } else if (!token) {
    writeStoredSessionToken(null);
  }
}

export function getAccountSessionToken(): string | null {
  return inMemoryBearerToken;
}

export async function accountGetCurrentUser(): Promise<AccountUser | null> {
  const token = await resolveActiveBearerToken();
  if (token) {
  if (useSupabaseBackend()) {
    try {
      const restored = await restoreSupabaseSession();
      return restored ? mapVpsUserToAccountUser(restored) : null;
    } catch {
      return null;
    }
  }
    try {
      const data = await apiFetch<{ user: AccountUser }>('/api/auth/me');
      if (data.user) return data.user;
    } catch {
      if (activeAuthKind === 'local') {
        inMemoryBearerToken = null;
        activeAuthKind = null;
        writeStoredSessionToken(null);
      }
    }
  }

  // If session expired / tab reopened and user had checked "Lưu thông tin đăng nhập" (and didn't manually sign out),
  // seamlessly exchange the revocable remember token for a fresh session!
  if (!isManualSignOutActive()) {
    const saved = getSavedLoginProfile();
    if (saved?.rememberToken) {
      try {
        const res = await accountQuickLogin();
        return res.user;
      } catch {
        // Remember token expired or revoked -> clear stale saved token cleanly
        writeSavedLoginProfile(null);
      }
    }
  }
  return null;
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

export function createNotriOrder(signal: AbortSignal, plan: NotriPlan = 'notri') {
  return apiFetch<NotriOrder>('/api/notri/orders', { method: 'POST', body: JSON.stringify({ plan }), signal });
}

export function redeemNotriCoupon(code: string) {
  return apiFetch<{ tier: NotriPlan; durationDays?: number; validUntil: string }>('/api/notri/coupons/redeem', {
    method: 'POST', body: JSON.stringify({ code }),
  });
}

export interface NotriAdminOverview {
  gmail?: {
    configured: boolean;
    connected: boolean;
    email: string | null;
    lastCheckedAt: number | null;
    pollIntervalSeconds: number;
    autoApprove: boolean;
    lastPollSummary?: string | null;
    state: 'needs-server-config' | 'disconnected' | 'needs-payment-config' | 'idle' | 'ok' | 'reauth' | 'error';
  };
  gmailReceipts?: Array<{
    messageId: string; transactionId: string; sender: string; subject: string;
    receivedAt: number; bookedAt: number; amount: number; description: string;
    orderCode: string; authPass: boolean; username: string; displayName: string;
    tier: 'notri' | 'notri_pro'; expectedAmount: number; expiresAt: number; validUntil: number | null;
  }>;
  coupons: Array<{ code: string; tier: NotriPlan; durationDays: number; active: boolean; createdAt: string; redemptionCount: number; maxRedemptions: number }>;
  members: Array<{ id: string; username: string; displayName: string; tier: 'notri' | 'notri_pro'; expiresAt: string }>;
}

export function getNotriAdminOverview() {
  return apiFetch<NotriAdminOverview>('/api/admin/notri');
}
export function getNotriGmailOAuthUrl() {
  return apiFetch<{ url: string }>('/api/admin/notri/gmail/connect');
}
export function disconnectNotriGmail() {
  return apiFetch<{ ok: true }>('/api/admin/notri/gmail/disconnect', { method: 'POST', body: '{}' });
}
export function pollNotriGmailNow() {
  return apiFetch<{
    ok: true;
    scanned: number;
    throttled: boolean;
    gmail: NonNullable<NotriAdminOverview['gmail']>;
    gmailReceipts: NonNullable<NotriAdminOverview['gmailReceipts']>;
  }>('/api/admin/notri/gmail/poll', { method: 'POST', body: '{}' });
}
export function reviewNotriGmailReceipt(messageId: string, approve: boolean) {
  return apiFetch<{ outcome: string }>(`/api/admin/notri/gmail/receipts/${encodeURIComponent(messageId)}/review`, {
    method: 'POST', body: JSON.stringify({ approve }),
  });
}
export function createNotriAdminCoupon(code: string, maxRedemptions = 10, tier: NotriPlan = 'notri_pro', durationDays?: number) {
  return apiFetch<{ ok: true }>('/api/admin/notri/coupons', {
    method: 'POST',
    body: JSON.stringify({ code, maxRedemptions, tier, durationDays }),
  });
}
export function setNotriAdminCouponActive(code: string, active: boolean) {
  return apiFetch<{ ok: true }>(`/api/admin/notri/coupons/${encodeURIComponent(code)}`, { method: 'PATCH', body: JSON.stringify({ active }) });
}
export function setNotriAdminCouponMax(code: string, maxRedemptions: number) {
  return apiFetch<{ ok: true }>(`/api/admin/notri/coupons/${encodeURIComponent(code)}`, { method: 'PATCH', body: JSON.stringify({ maxRedemptions }) });
}
export function revokeNotriMembership(id: string) {
  return apiFetch<{ ok: true }>(`/api/admin/notri/members/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getNotriOrder(code: string, signal: AbortSignal, forceCheck = false) {
  const qs = forceCheck ? '?check=1' : '';
  return apiFetch<NotriOrderStatus>(`/api/notri/orders/${encodeURIComponent(code)}${qs}`, { signal });
}

export interface EasterAdminCodeRow {
  code: string;
  eggId: string;
  xpReward: number;
  maxRedemptions: number;
  redemptionCount: number;
  active: boolean;
  expiresAt: string | null;
  note: string | null;
  createdAt: string;
  recentRedeemers: Array<{ username: string; displayName: string; redeemedAt: string }>;
}

export interface EasterAdminOverview {
  codes: EasterAdminCodeRow[];
  unlockCounts: Record<string, number>;
}

export function getEasterAdminOverview() {
  return apiFetch<EasterAdminOverview>('/api/admin/easter-eggs');
}

export function createEasterAdminCode(input: {
  code?: string;
  eggId: string;
  xpReward: number;
  maxRedemptions: number;
  note?: string;
}) {
  return apiFetch<{ ok: true; code: string }>('/api/admin/easter-eggs/codes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function setEasterAdminCodeActive(code: string, active: boolean) {
  return apiFetch<{ ok: true }>(`/api/admin/easter-eggs/codes/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export function setEasterAdminCodeMax(code: string, maxRedemptions: number) {
  return apiFetch<{ ok: true }>(`/api/admin/easter-eggs/codes/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify({ maxRedemptions }),
  });
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = getApiBaseUrl();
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
        : 'Không thể kết nối máy chủ.';
    throw new Error(errMsg);
  }
  return payload as T;
}

export async function accountSyncFirebaseSession(
  idToken: string,
  avatarId?: string
): Promise<AccountUser> {
  inMemoryBearerToken = idToken;
  activeAuthKind = 'firebase';
  const data = await apiFetch<{ user: AccountUser }>('/api/auth/firebase', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ avatarId }),
  });
  return data.user;
}

export async function accountRegister(input: {
  username: string;
  email: string;
  password: string;
  confirmPassword?: string;
  displayName?: string;
  avatarId?: string;
  rememberMe?: boolean;
}): Promise<{ user: AccountUser; token: string; rememberToken?: string }> {
  if (useSupabaseBackend()) {
    const res = await vpsRegister(input);
    const persistent = Boolean(input.rememberMe);
    setRememberLoginPreference(persistent);
    inMemoryBearerToken = res.token;
    activeAuthKind = 'local';
    writeStoredSessionToken(res.token, persistent);
    return { user: mapVpsUserToAccountUser(res.user), token: res.token };
  }
  const data = await apiFetch<{ user: AccountUser; token: string; rememberToken?: string }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  const persistent = Boolean(input.rememberMe);
  setRememberLoginPreference(persistent);
  inMemoryBearerToken = data.token;
  activeAuthKind = 'local';
  writeStoredSessionToken(data.token, persistent);
  if (persistent && data.rememberToken) {
    writeSavedLoginProfile({
      identifier: data.user.username,
      username: data.user.username,
      displayName: data.user.displayName,
      avatarId: data.user.avatarId,
      customAvatarUrl: data.user.customAvatarUrl ?? null,
      rememberToken: data.rememberToken,
      savedAt: Date.now(),
    });
  } else if (!persistent) {
    writeSavedLoginProfile(null);
  }
  return data;
}

export async function accountLogin(input: {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}): Promise<{ user: AccountUser; token: string; rememberToken?: string }> {
  if (useSupabaseBackend()) {
    const res = await vpsLogin(input);
    const persistent = Boolean(input.rememberMe);
    setRememberLoginPreference(persistent);
    inMemoryBearerToken = res.token;
    activeAuthKind = 'local';
    writeStoredSessionToken(res.token, persistent);
    return { user: mapVpsUserToAccountUser(res.user), token: res.token };
  }
  const data = await apiFetch<{ user: AccountUser; token: string; rememberToken?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  const persistent = Boolean(input.rememberMe);
  setRememberLoginPreference(persistent);
  inMemoryBearerToken = data.token;
  activeAuthKind = 'local';
  writeStoredSessionToken(data.token, persistent);
  if (persistent && data.rememberToken) {
    writeSavedLoginProfile({
      identifier: input.identifier.trim() || data.user.username,
      username: data.user.username,
      displayName: data.user.displayName,
      avatarId: data.user.avatarId,
      customAvatarUrl: data.user.customAvatarUrl ?? null,
      rememberToken: data.rememberToken,
      savedAt: Date.now(),
    });
  } else if (!persistent) {
    writeSavedLoginProfile(null);
  }
  return data;
}

export async function accountQuickLogin(): Promise<{ user: AccountUser; token: string }> {
  const saved = getSavedLoginProfile();
  if (!saved?.rememberToken) {
    throw new Error('Chưa có thông tin đăng nhập được lưu trên thiết bị này.');
  }
  const data = await apiFetch<{ user: AccountUser; token: string; rememberToken: string }>(
    '/api/auth/quick-login',
    {
      method: 'POST',
      body: JSON.stringify({ rememberToken: saved.rememberToken }),
    }
  );
  inMemoryBearerToken = data.token;
  activeAuthKind = 'local';
  writeStoredSessionToken(data.token, true);
  writeSavedLoginProfile({
    identifier: saved.identifier || data.user.username,
    username: data.user.username,
    displayName: data.user.displayName,
    avatarId: data.user.avatarId,
    customAvatarUrl: data.user.customAvatarUrl ?? null,
    rememberToken: data.rememberToken,
    savedAt: Date.now(),
  });
  return { user: data.user, token: data.token };
}

export async function accountForgetSavedLogin(): Promise<void> {
  const saved = getSavedLoginProfile();
  writeSavedLoginProfile(null);
  if (saved?.rememberToken) {
    try {
      await apiFetch('/api/auth/remember-forget', {
        method: 'POST',
        body: JSON.stringify({ rememberToken: saved.rememberToken }),
      });
    } catch {
      // ignore network failure on cleanup
    }
  }
}

export async function accountChangePassword(input: {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: true; user: AccountUser }> {
  const saved = getSavedLoginProfile();
  const data = await apiFetch<{ ok: true; user: AccountUser; rememberToken?: string }>(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        keepRememberMe: Boolean(saved),
      }),
    }
  );
  if (saved && data.rememberToken) {
    writeSavedLoginProfile({
      ...saved,
      username: data.user.username,
      displayName: data.user.displayName,
      avatarId: data.user.avatarId,
      customAvatarUrl: data.user.customAvatarUrl ?? null,
      rememberToken: data.rememberToken,
      savedAt: Date.now(),
    });
  }
  return { ok: true, user: data.user };
}

export async function accountForgotPassword(
  email: string
): Promise<{ ok: true; message: string; expiresMinutes: number }> {
  return apiFetch<{ ok: true; message: string; expiresMinutes: number }>(
    '/api/auth/forgot-password',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    }
  );
}

export async function accountResetPassword(input: {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: true; message: string }> {
  const data = await apiFetch<{ ok: true; message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  // Old saved remember token was revoked server-side on reset
  writeSavedLoginProfile(null);
  return data;
}

export async function accountLogout(): Promise<void> {
  if (useSupabaseBackend()) {
    try {
      await vpsLogout();
    } finally {
      inMemoryBearerToken = null;
      activeAuthKind = null;
      writeStoredSessionToken(null);
    }
    return;
  }
  const kind = activeAuthKind;
  try {
    if (kind === 'local' && inMemoryBearerToken) {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
    if (kind === 'firebase') {
      await firebaseLogout();
    }
  } finally {
    inMemoryBearerToken = null;
    activeAuthKind = null;
    writeStoredSessionToken(null);
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(MANUAL_SIGNOUT_SESSION_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
  }
}

export async function accountUpdateProfile(patch: {
  displayName?: string;
  avatarId?: string;
  customAvatarUrl?: string | null;
  birthday?: string | null;
  bioStatus?: string | null;
  presenceStatus?: PresenceStatus;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
  notriStyle?: Partial<NotriStyleConfig>;
}): Promise<AccountUser> {
  if (useSupabaseBackend()) {
    const updated = await vpsUpdateProfile({
      displayName: patch.displayName,
      avatarId: patch.avatarId,
    });
    return mapVpsUserToAccountUser(updated);
  }
  const data = await apiFetch<{ user: AccountUser }>('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  return data.user;
}

export async function accountListBoards(): Promise<AccountBoardSummary[]> {
  if (useSupabaseBackend()) {
    return vpsListBoards();
  }
  const data = await apiFetch<{ boards: AccountBoardSummary[] }>('/api/boards');
  return data.boards;
}

export async function accountSaveBoard(input: {
  id?: string;
  roomId: string;
  title: string;
  document: BoardDocument;
}): Promise<AccountBoardSummary> {
  if (useSupabaseBackend()) {
    return vpsSaveBoard(input);
  }
  const data = await apiFetch<{ board: AccountBoardSummary }>('/api/boards', {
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

export async function accountGetBoard(boardId: string): Promise<AccountBoardDetail> {
  if (useSupabaseBackend()) {
    return vpsGetBoard(boardId);
  }
  const data = await apiFetch<{ board: AccountBoardDetail }>(`/api/boards/${encodeURIComponent(boardId)}`);
  return data.board;
}

export async function accountDeleteBoard(boardId: string): Promise<void> {
  if (useSupabaseBackend()) {
    return vpsDeleteBoard(boardId);
  }
  await apiFetch(`/api/boards/${encodeURIComponent(boardId)}`, {
    method: 'DELETE',
  });
}

export async function accountListSavedPrivateRooms(): Promise<{
  quota: number;
  rooms: SavedPrivateRoomSummary[];
}> {
  return apiFetch<{ quota: number; rooms: SavedPrivateRoomSummary[] }>('/api/private-rooms');
}

export async function accountSavePrivateRoom(input: {
  roomId: string;
  title: string;
  document: BoardDocument;
  replaceExisting?: boolean;
}): Promise<SavePrivateRoomResult> {
  const base = getApiBaseUrl();
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const token = await resolveActiveBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${base}/api/private-rooms/save`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      roomId: input.roomId,
      title: input.title,
      payloadJson: JSON.stringify(input.document),
      replaceExisting: Boolean(input.replaceExisting),
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (res.status === 409 && payload?.code === 'PRIVATE_ROOM_QUOTA_REACHED') {
    return {
      ok: false,
      quotaReached: true,
      quota: Number(payload.quota) || 1,
      existingRooms: Array.isArray(payload.existingRooms) ? payload.existingRooms : [],
      error:
        typeof payload.error === 'string' && payload.error
          ? payload.error
          : 'Tài khoản đã đạt giới hạn lưu phòng riêng.',
    };
  }

  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : 'Không thể lưu phòng riêng tư.';
    throw new Error(errMsg);
  }

  return {
    ok: true,
    room: payload.room as SavedPrivateRoomSummary,
    replacedIds: Array.isArray(payload.replacedIds) ? payload.replacedIds : [],
    quota: Number(payload.quota) || 1,
  };
}

export async function accountGetSavedPrivateRoom(savedId: string): Promise<SavedPrivateRoomDetail> {
  const data = await apiFetch<{ room: SavedPrivateRoomDetail }>(
    `/api/private-rooms/${encodeURIComponent(savedId)}`
  );
  return data.room;
}

export async function accountDeleteSavedPrivateRoom(savedId: string): Promise<void> {
  await apiFetch(`/api/private-rooms/${encodeURIComponent(savedId)}`, {
    method: 'DELETE',
  });
}

export interface PrivateRoomCaptchaTile {
  id: string;
  imageDataUri: string;
}

export interface PrivateRoomCaptchaChallenge {
  challengeId: string;
  targetCategory: string;
  promptVi: string;
  promptEn: string;
  sampleImageDataUri: string;
  tiles: PrivateRoomCaptchaTile[];
  expiresInSec: number;
}

export async function accountRequestPrivateRoomCaptcha(): Promise<PrivateRoomCaptchaChallenge> {
  const data = await apiFetch<{ challenge: PrivateRoomCaptchaChallenge }>(
    '/api/captcha/private-room/challenge',
    { method: 'POST', body: JSON.stringify({}) }
  );
  return data.challenge;
}

export async function accountVerifyPrivateRoomCaptcha(
  challengeId: string,
  selectedTileIds: string[]
): Promise<
  | { ok: true; captchaToken: string; expiresInSec: number }
  | { ok: false; error: string; nextChallenge?: PrivateRoomCaptchaChallenge }
> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/captcha/private-room/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challengeId, selectedTileIds }),
  });
  const payload = await res.json().catch(() => ({}));
  if (res.ok && payload?.ok === true && typeof payload.captchaToken === 'string') {
    return {
      ok: true,
      captchaToken: payload.captchaToken,
      expiresInSec: Number(payload.expiresInSec) || 180,
    };
  }
  return {
    ok: false,
    error:
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : 'Xác minh chưa chính xác. Vui lòng thử lại.',
    nextChallenge: payload?.nextChallenge,
  };
}

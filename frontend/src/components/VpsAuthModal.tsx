import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  FolderOpen,
  HardDrive,
  LogOut,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { BoardDocument } from '../types/board';
import { useLanguage } from '../i18n/LanguageContext';
import { parseBoardDocument } from '../utils/boardSerializer';
import { firebaseGoogleSignIn, isGoogleAuthConfigured } from '../services/googleAuth';
import {
  getVpsApiBaseUrl,
  vpsDeleteBoard,
  vpsGetBoard,
  vpsListBoards,
  vpsLogin,
  vpsRegister,
  vpsResetPassword,
  vpsSaveBoard,
  vpsSignInWithOAuth,
  vpsSyncFirebaseSession,
  type VpsBoardSummary,
  type VpsUser,
} from '../services/vpsAuth';

interface VpsAuthModalProps {
  open: boolean;
  vpsUser: VpsUser | null;
  roomId: string;
  lessonTitle: string;
  currentAvatarId: string;
  currentDisplayName: string;
  buildCurrentDocument: () => BoardDocument;
  onAuthSuccess: (user: VpsUser) => void;
  onSignOut: () => void;
  onLoadDocument: (doc: BoardDocument) => void;
  onOpenLocalDriveDrawer: () => void;
  onClose: () => void;
}

export const VpsAuthModal: React.FC<VpsAuthModalProps> = ({
  open,
  vpsUser,
  roomId,
  lessonTitle,
  currentAvatarId,
  currentDisplayName,
  buildCurrentDocument,
  onAuthSuccess,
  onSignOut,
  onLoadDocument,
  onOpenLocalDriveDrawer,
  onClose,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [boards, setBoards] = useState<VpsBoardSummary[]>([]);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [busyBoardId, setBusyBoardId] = useState<string | null>(null);

  const fetchBoards = useCallback(async () => {
    if (!vpsUser) return;
    setLoadingBoards(true);
    setErrorMsg(null);
    try {
      const list = await vpsListBoards();
      setBoards(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải danh sách bảng từ Supabase.');
    } finally {
      setLoadingBoards(false);
    }
  }, [vpsUser]);

  useEffect(() => {
    if (open && vpsUser) {
      fetchBoards();
    }
  }, [open, vpsUser, fetchBoards]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const configuredEndpoint = getVpsApiBaseUrl() || 'Supabase Cloud';

  const firebaseEnabled = isGoogleAuthConfigured();

  const handleSupabaseOAuth = async (provider: 'google' | 'discord') => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      await vpsSignInWithOAuth(provider);
      setStatusMsg(`Đang chuyển hướng đăng nhập ${provider === 'google' ? 'Google' : 'Discord'}...`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Đăng nhập ${provider} chưa được bật trên Supabase Dashboard.`
      );
      setSubmitting(false);
    }
  };

  const handleFirebaseGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const { idToken } = await firebaseGoogleSignIn();
      const syncedUser = await vpsSyncFirebaseSession(idToken, currentAvatarId);
      onAuthSuccess(syncedUser);
      setStatusMsg(`Xin chào ${syncedUser.displayName}! Đã xác thực Google và đồng bộ Database.`);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (rawMsg.includes('popup-closed-by-user')) {
        setErrorMsg('Bạn đã đóng cửa sổ đăng nhập Google.');
      } else {
        setErrorMsg(rawMsg || 'Không thể đăng nhập bằng Google.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await vpsResetPassword(email || identifier);
        setStatusMsg('Đã gửi liên kết đặt lại mật khẩu vào Email của bạn. Vui lòng kiểm tra hộp thư!');
        setMode('login');
      } else if (mode === 'login') {
        const res = await vpsLogin({ identifier, password });
        setPassword('');
        onAuthSuccess(res.user);
        setStatusMsg(`Xin chào ${res.user.displayName}! Đã đồng bộ hồ sơ từ Supabase.`);
      } else {
        const res = await vpsRegister({
          username,
          email,
          password,
          displayName: currentDisplayName || username,
          avatarId: currentAvatarId,
        });
        setPassword('');
        onAuthSuccess(res.user);
        setStatusMsg(`Đã tạo tài khoản @${res.user.username} trên Supabase thành công.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xác thực với Supabase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCurrentBoard = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const doc = buildCurrentDocument();
      const saved = await vpsSaveBoard({
        roomId,
        title: lessonTitle,
        document: doc,
      });
      setBoards((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
      setStatusMsg(`Đã lưu bảng "${saved.title}" lên Supabase PostgreSQL.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lưu bảng lên Supabase thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenBoard = async (boardId: string) => {
    setBusyBoardId(boardId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const detail = await vpsGetBoard(boardId);
      const parsed = parseBoardDocument(JSON.parse(detail.documentJson));
      onLoadDocument(parsed);
      setStatusMsg(`Đã mở lại bài giảng "${detail.title}" từ Supabase.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải bài giảng từ Supabase.');
    } finally {
      setBusyBoardId(null);
    }
  };

  const handleDeleteBoard = async (boardId: string) => {
    setBusyBoardId(boardId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await vpsDeleteBoard(boardId);
      setBoards((prev) => prev.filter((b) => b.id !== boardId));
      setStatusMsg('Đã xóa bài giảng khỏi Supabase PostgreSQL.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Xóa bài giảng thất bại.');
    } finally {
      setBusyBoardId(null);
    }
  };

  return (
    <div
      data-testid="vps-auth-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vps-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px] animate-backdrop-fade"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[88vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl animate-modal-pop-in">
        <div className="h-1.5 w-full bg-[#111827] flex">
          <div className="w-24 bg-[#10B981]" />
          <div className="w-12 bg-[#2563EB]" />
          <div className="w-6 bg-[#FACC15]" />
        </div>

        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold tracking-[0.18em] text-[#059669] uppercase">
              <Database className="h-3 w-3" />
              <span>ANCAV // SUPABASE CLOUD DB</span>
            </span>
            <h2 id="vps-auth-title" className="mt-1 font-display text-lg font-bold text-[#111827]">
              {vpsUser
                ? t(`Xin chào, ${vpsUser.displayName}`, `Welcome, ${vpsUser.displayName}`)
                : t('Tài khoản Supabase · ANCAV World', 'Supabase Account · ANCAV World')}
            </h2>
            <p className="mt-0.5 font-mono-tech text-[10px] text-slate-400 truncate max-w-[280px]">
              {configuredEndpoint}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tài khoản"
            className="p-1.5 text-slate-400 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div
              role="alert"
              data-testid="vps-auth-error"
              className="mb-4 p-3 bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              role="status"
              data-testid="vps-auth-status"
              className="mb-4 p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900"
            >
              {statusMsg}
            </div>
          )}

          {!vpsUser ? (
            <>
              {/* 1-Click Social Login via Supabase OAuth (Google & Discord) */}
              <div className="mb-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    data-testid="supabase-google-login-btn"
                    onClick={() =>
                      firebaseEnabled ? handleFirebaseGoogleSignIn() : handleSupabaseOAuth('google')
                    }
                    className="h-10 px-3 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-[#111827] text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-2xs"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.76H1.39v3.09A12 12 0 0 0 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.39 14.33a7.2 7.2 0 0 1 0-4.66V6.58H1.39a12 12 0 0 0 0 10.84l4-3.09Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.39 6.58l4 3.09A7.16 7.16 0 0 1 12 4.75Z"
                      />
                    </svg>
                    <span>Google</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    data-testid="supabase-discord-login-btn"
                    onClick={() => handleSupabaseOAuth('discord')}
                    className="h-10 px-3 bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-2xs"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028Z" />
                    </svg>
                    <span>Discord</span>
                  </button>
                </div>

                <div className="relative my-4 flex items-center justify-center">
                  <div className="w-full border-t border-slate-200" />
                  <span className="bg-white px-2.5 text-[10px] font-mono-tech uppercase tracking-wider text-slate-400 whitespace-nowrap">
                    {t('hoặc tài khoản Supabase', 'or Supabase account')}
                  </span>
                  <div className="w-full border-t border-slate-200" />
                </div>
              </div>

              {/* Login / Register Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 mb-5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login' || mode === 'reset'}
                  data-testid="vps-tab-login"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold transition-colors ${
                    mode === 'login' || mode === 'reset'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-slate-500 hover:text-[#111827]'
                  }`}
                >
                  {t('Đăng nhập', 'Sign In')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  data-testid="vps-tab-register"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-slate-500 hover:text-[#111827]'
                  }`}
                >
                  {t('Tạo tài khoản', 'Create Account')}
                </button>
              </div>

              <form onSubmit={handleSubmitAuth} className="space-y-3.5">
                {mode === 'reset' ? (
                  <div>
                    <label
                      htmlFor="vps-reset-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Email nhận liên kết đặt lại mật khẩu
                    </label>
                    <input
                      id="vps-reset-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ban@example.com"
                      className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : mode === 'login' ? (
                  <div>
                    <label
                      htmlFor="vps-login-identifier"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Tên đăng nhập hoặc Email
                    </label>
                    <input
                      id="vps-login-identifier"
                      data-testid="vps-login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="vd: nian_dev hoặc email@domain.com"
                      className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="vps-reg-username"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Tên đăng nhập
                      </label>
                      <input
                        id="vps-reg-username"
                        data-testid="vps-reg-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="chữ thường, số, _, ., -"
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="vps-reg-email"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Email
                      </label>
                      <input
                        id="vps-reg-email"
                        data-testid="vps-reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="ban@example.com"
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="vps-auth-password"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Mật khẩu
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setErrorMsg(null);
                            setStatusMsg(null);
                          }}
                          className="text-[11px] font-medium text-[#2563EB] hover:underline"
                        >
                          {t('Quên mật khẩu?', 'Forgot password?')}
                        </button>
                      )}
                    </div>
                    <input
                      id="vps-auth-password"
                      data-testid="vps-auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="vps-auth-submit"
                  className="w-full h-10 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold tracking-wide transition-colors"
                >
                  {submitting
                    ? t('Đang kết nối Supabase...', 'Connecting to Supabase...')
                    : mode === 'reset'
                    ? t('Gửi email đặt lại mật khẩu', 'Send Reset Link')
                    : mode === 'login'
                    ? t('Đăng nhập', 'Sign In')
                    : t('Đăng ký tài khoản', 'Create Account')}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="w-full text-center text-xs text-slate-500 hover:text-slate-900"
                  >
                    ← {t('Quay lại đăng nhập', 'Back to sign in')}
                  </button>
                )}
              </form>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">{t('Xuất tệp cục bộ / Drive?', 'Local files / Drive?')}</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocalDriveDrawer();
                  }}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#111827] hover:text-[#2563EB]"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>{t('Mở kho tệp', 'Open Files')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Signed-In Account Card */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#111827]">
                    <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="truncate">@{vpsUser.username}</span>
                    <span className="px-1.5 py-0.5 text-[9px] font-mono-tech uppercase bg-emerald-100 text-emerald-800 shrink-0">
                      {vpsUser.authProvider === 'firebase' ? 'Google · Cloud' : 'Supabase DB'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{vpsUser.email}</p>
                </div>
                <button
                  type="button"
                  data-testid="vps-logout-btn"
                  onClick={onSignOut}
                  className="px-3 py-1.5 text-xs font-semibold text-red-600 border border-red-200 bg-white hover:bg-red-50 inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Đăng xuất</span>
                </button>
              </div>

              {/* Save Current Board to VPS DB */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="vps-save-board-btn"
                  disabled={submitting}
                  onClick={handleSaveCurrentBoard}
                  className="flex-1 h-9 px-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{submitting ? 'Đang lưu...' : 'Lưu bảng hiện tại lên VPS'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocalDriveDrawer();
                  }}
                  className="h-9 px-3 bg-slate-100 hover:bg-slate-200 text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5"
                  title="Xuất tệp cục bộ hoặc Google Drive"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>Tệp</span>
                </button>
              </div>

              {/* Saved Boards List */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Bảng đã lưu trên VPS ({boards.length})
                  </span>
                  <button
                    type="button"
                    onClick={fetchBoards}
                    disabled={loadingBoards}
                    className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingBoards ? 'animate-spin' : ''}`} />
                    <span>Làm mới</span>
                  </button>
                </div>

                {loadingBoards ? (
                  <div className="h-16 bg-slate-100 animate-pulse border border-slate-200" />
                ) : boards.length === 0 ? (
                  <div className="border border-dashed border-slate-300 p-5 text-center">
                    <FolderOpen className="h-6 w-6 text-slate-400 mx-auto" />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Chưa có bảng nào được lưu trong Database VPS.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2 max-h-56 overflow-y-auto">
                    {boards.map((b) => {
                      const busy = busyBoardId === b.id;
                      return (
                        <li
                          key={b.id}
                          data-testid={`vps-board-item-${b.id}`}
                          className="p-2.5 border border-slate-200 bg-white flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#111827] truncate">
                              {b.title}
                            </p>
                            <p className="text-[10px] text-slate-500 font-mono-tech mt-0.5">
                              {b.roomId} · {new Date(b.updatedAt).toLocaleString('vi-VN')}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleOpenBoard(b.id)}
                              className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#111827]"
                            >
                              {busy ? '...' : 'Mở'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Xóa bảng ${b.title}`}
                              onClick={() => handleDeleteBoard(b.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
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
  accountDeleteBoard,
  accountDeleteSavedPrivateRoom,
  accountGetBoard,
  accountGetSavedPrivateRoom,
  accountListBoards,
  accountListSavedPrivateRooms,
  accountLogin,
  accountRegister,
  accountSaveBoard,
  accountSyncFirebaseSession,
  type SavedPrivateRoomSummary,
  type AccountBoardSummary,
  type AccountUser,
} from '../services/accountAuth';

interface AccountAuthModalProps {
  open: boolean;
  accountUser: AccountUser | null;
  roomId: string;
  lessonTitle: string;
  currentAvatarId: string;
  currentDisplayName: string;
  buildCurrentDocument: () => BoardDocument;
  onAuthSuccess: (user: AccountUser) => void;
  onSignOut: () => void;
  onLoadDocument: (doc: BoardDocument) => void;
  onOpenSavedPrivateRoom?: (roomId: string, doc: BoardDocument) => void;
  onOpenLocalDriveDrawer: () => void;
  onClose: () => void;
}

export const AccountAuthModal: React.FC<AccountAuthModalProps> = ({
  open,
  accountUser,
  roomId,
  lessonTitle,
  currentAvatarId,
  currentDisplayName,
  buildCurrentDocument,
  onAuthSuccess,
  onSignOut,
  onLoadDocument,
  onOpenSavedPrivateRoom,
  onOpenLocalDriveDrawer,
  onClose,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [boards, setBoards] = useState<AccountBoardSummary[]>([]);
  const [savedPrivateRooms, setSavedPrivateRooms] = useState<SavedPrivateRoomSummary[]>([]);
  const [privateRoomQuota, setPrivateRoomQuota] = useState(1);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [busyBoardId, setBusyBoardId] = useState<string | null>(null);

  const fetchBoards = useCallback(async () => {
    if (!accountUser) return;
    setLoadingBoards(true);
    setErrorMsg(null);
    try {
      const [boardList, privRes] = await Promise.all([
        accountListBoards(),
        accountListSavedPrivateRooms().catch(() => ({ quota: 1, rooms: [] as SavedPrivateRoomSummary[] })),
      ]);
      setBoards(boardList);
      setSavedPrivateRooms(privRes.rooms);
      setPrivateRoomQuota(privRes.quota);
    } catch {
      setErrorMsg(t('Không thể tải danh sách bảng.', 'Could not load saved boards.'));
    } finally {
      setLoadingBoards(false);
    }
  }, [t, accountUser]);

  useEffect(() => {
    if (open && accountUser) {
      fetchBoards();
    }
  }, [open, accountUser, fetchBoards]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const googleEnabled = isGoogleAuthConfigured();

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const { idToken } = await firebaseGoogleSignIn();
      const syncedUser = await accountSyncFirebaseSession(idToken, currentAvatarId);
      onAuthSuccess(syncedUser);
      setStatusMsg(t('Đăng nhập thành công.', 'Signed in.'));
    } catch {
      setErrorMsg(t('Đăng nhập thất bại.', 'Sign in failed.'));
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
      if (mode === 'login') {
        const res = await accountLogin({ identifier, password });
        setPassword('');
        onAuthSuccess(res.user);
        setStatusMsg(t('Đăng nhập thành công.', 'Signed in.'));
      } else {
        const res = await accountRegister({
          username,
          email,
          password,
          displayName: currentDisplayName || username,
          avatarId: currentAvatarId,
        });
        setPassword('');
        onAuthSuccess(res.user);
        setStatusMsg(t('Tạo tài khoản thành công.', 'Account created.'));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : mode === 'login'
          ? t('Thông tin đăng nhập không chính xác.', 'Invalid credentials.')
          : t('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.', 'Could not create account.')
      );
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
      const saved = await accountSaveBoard({
        roomId,
        title: lessonTitle,
        document: doc,
      });
      setBoards((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
      setStatusMsg(t('Đã lưu bảng.', 'Board saved.'));
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Không thể lưu bảng.', 'Could not save board.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenBoard = async (boardId: string) => {
    setBusyBoardId(boardId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const detail = await accountGetBoard(boardId);
      const parsed = parseBoardDocument(JSON.parse(detail.documentJson));
      onLoadDocument(parsed);
      setStatusMsg(t('Đã mở bảng.', 'Board loaded.'));
    } catch {
      setErrorMsg(t('Không thể mở bảng.', 'Could not load board.'));
    } finally {
      setBusyBoardId(null);
    }
  };

  const handleDeleteBoard = async (boardId: string) => {
    setBusyBoardId(boardId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await accountDeleteBoard(boardId);
      setBoards((prev) => prev.filter((b) => b.id !== boardId));
      setStatusMsg(t('Đã xóa bảng.', 'Board deleted.'));
    } catch {
      setErrorMsg(t('Không thể xóa bảng.', 'Could not delete board.'));
    } finally {
      setBusyBoardId(null);
    }
  };

  const handleOpenSavedPrivateRoom = async (savedId: string) => {
    setBusyBoardId(savedId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const detail = await accountGetSavedPrivateRoom(savedId);
      const parsed = parseBoardDocument(JSON.parse(detail.payloadJson));
      if (onOpenSavedPrivateRoom) {
        onOpenSavedPrivateRoom(detail.roomId, parsed);
        onClose();
      } else {
        onLoadDocument(parsed);
        setStatusMsg(t('Đã mở phòng riêng.', 'Private room loaded.'));
      }
    } catch {
      setErrorMsg(t('Không thể mở phòng riêng đã lưu.', 'Could not open saved private room.'));
    } finally {
      setBusyBoardId(null);
    }
  };

  const handleDeleteSavedPrivateRoom = async (savedId: string) => {
    setBusyBoardId(savedId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await accountDeleteSavedPrivateRoom(savedId);
      setSavedPrivateRooms((prev) => prev.filter((r) => r.id !== savedId));
      setStatusMsg(t('Đã xóa phòng riêng đã lưu.', 'Saved private room deleted.'));
    } catch {
      setErrorMsg(t('Không thể xóa phòng riêng.', 'Could not delete saved private room.'));
    } finally {
      setBusyBoardId(null);
    }
  };

  return (
    <div
      data-testid="account-auth-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm max-h-[88vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl">
        <div className="h-1 w-full bg-[#2563EB]" />

        <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <h2 id="account-modal-title" className="font-display text-lg font-bold text-[#111827]">
            {accountUser
              ? accountUser.displayName
              : mode === 'login'
              ? t('Đăng nhập', 'Sign In')
              : t('Đăng ký', 'Sign Up')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Đóng', 'Close')}
            className="p-1.5 text-slate-400 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 pb-6">
          {errorMsg && (
            <div
              role="alert"
              data-testid="account-auth-error"
              className="mb-4 p-3 bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              role="status"
              data-testid="account-auth-status"
              className="mb-4 p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900"
            >
              {statusMsg}
            </div>
          )}

          {!accountUser ? (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 mb-5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  data-testid="account-tab-login"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold transition-colors ${
                    mode === 'login'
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
                  data-testid="account-tab-register"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-slate-500 hover:text-[#111827]'
                  }`}
                >
                  {t('Đăng ký', 'Sign Up')}
                </button>
              </div>

              <form onSubmit={handleSubmitAuth} className="space-y-3.5">
                {mode === 'login' ? (
                  <div>
                    <label
                      htmlFor="account-login-identifier"
                      className="block text-xs font-medium text-slate-700"
                    >
                      {t('Tài khoản', 'Account')}
                    </label>
                    <input
                      id="account-login-identifier"
                      data-testid="account-login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="account-reg-username"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Tên đăng nhập', 'Username')}
                      </label>
                      <input
                        id="account-reg-username"
                        data-testid="account-reg-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="account-reg-email"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Email
                      </label>
                      <input
                        id="account-reg-email"
                        data-testid="account-reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="account-auth-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    {t('Mật khẩu', 'Password')}
                  </label>
                  <input
                    id="account-auth-password"
                    data-testid="account-auth-password"
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                  {mode === 'register' && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {t('Tối thiểu 8 ký tự.', 'At least 8 characters.')}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="account-auth-submit"
                  className="w-full h-10 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold tracking-wide transition-colors"
                >
                  {submitting
                    ? t('Đang xử lý...', 'Processing...')
                    : mode === 'login'
                    ? t('Đăng nhập', 'Sign In')
                    : t('Đăng ký', 'Sign Up')}
                </button>
              </form>

              {googleEnabled && (
                <>
                  <div className="relative my-4 flex items-center justify-center">
                    <div className="w-full border-t border-slate-200" />
                    <span className="bg-white px-2.5 text-[11px] text-slate-400">
                      {t('hoặc', 'or')}
                    </span>
                    <div className="w-full border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    data-testid="account-google-login-btn"
                    onClick={handleGoogleSignIn}
                    className="w-full h-10 px-3 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-[#111827] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors"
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
                    <span>{t('Tiếp tục với Google', 'Continue with Google')}</span>
                  </button>
                </>
              )}

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocalDriveDrawer();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB]"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>{t('Kho tệp', 'Files')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#111827]">
                    <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="truncate">@{accountUser.username}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{accountUser.email}</p>
                </div>
                <button
                  type="button"
                  data-testid="account-logout-btn"
                  onClick={onSignOut}
                  className="px-3 py-1.5 text-xs font-semibold text-red-600 border border-red-200 bg-white hover:bg-red-50 inline-flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('Đăng xuất', 'Sign Out')}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="account-save-board-btn"
                  disabled={submitting}
                  onClick={handleSaveCurrentBoard}
                  className="flex-1 h-9 px-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{submitting ? t('Đang lưu...', 'Saving...') : t('Lưu bảng', 'Save Board')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocalDriveDrawer();
                  }}
                  className="h-9 px-3 bg-slate-100 hover:bg-slate-200 text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>{t('Tệp', 'Files')}</span>
                </button>
              </div>

              <div data-testid="saved-private-rooms-section" className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    {t('Phòng riêng đã lưu', 'Saved Private Room')} · {savedPrivateRooms.length}/{privateRoomQuota}
                  </span>
                </div>
                {savedPrivateRooms.length === 0 ? (
                  <div className="p-3 bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                    {t('Chưa có phòng riêng nào được lưu.', 'No saved private room yet.')}
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {savedPrivateRooms.map((r) => {
                      const busy = busyBoardId === r.id;
                      return (
                        <li
                          key={r.id}
                          data-testid={`saved-private-room-item-${r.roomId}`}
                          className="p-2.5 border border-blue-200 bg-blue-50/40 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#111827] truncate">{r.title}</p>
                            <p className="text-[10px] text-slate-500 font-mono-tech mt-0.5">
                              {r.roomId} · {new Date(r.updatedAt).toLocaleString('vi-VN')}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`open-saved-private-room-${r.roomId}`}
                              onClick={() => handleOpenSavedPrivateRoom(r.id)}
                              className="px-2.5 py-1 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 text-white"
                            >
                              {busy ? '...' : t('Mở', 'Open')}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Xóa phòng riêng ${r.roomId}`}
                              onClick={() => handleDeleteSavedPrivateRoom(r.id)}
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

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    {t('Bảng đã lưu', 'Saved Boards')} · {boards.length}
                  </span>
                  <button
                    type="button"
                    onClick={fetchBoards}
                    disabled={loadingBoards}
                    className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingBoards ? 'animate-spin' : ''}`} />
                    <span>{t('Làm mới', 'Refresh')}</span>
                  </button>
                </div>

                {loadingBoards ? (
                  <div className="h-16 bg-slate-100 animate-pulse border border-slate-200" />
                ) : boards.length === 0 ? (
                  <div className="border border-dashed border-slate-300 p-5 text-center">
                    <FolderOpen className="h-6 w-6 text-slate-400 mx-auto" />
                    <p className="mt-1.5 text-xs text-slate-500">
                      {t('Chưa có bảng đã lưu.', 'No saved boards yet.')}
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2 max-h-56 overflow-y-auto">
                    {boards.map((b) => {
                      const busy = busyBoardId === b.id;
                      return (
                        <li
                          key={b.id}
                          data-testid={`account-board-item-${b.id}`}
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
                              {busy ? '...' : t('Mở', 'Open')}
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

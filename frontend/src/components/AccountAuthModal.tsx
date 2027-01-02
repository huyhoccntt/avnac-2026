import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { BoardDocument } from '../types/board';
import { getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { parseBoardDocument } from '../utils/boardSerializer';
import { firebaseGoogleSignIn, isGoogleAuthConfigured } from '../services/googleAuth';
import {
  accountChangePassword,
  accountDeleteBoard,
  accountDeleteSavedPrivateRoom,
  accountForgetSavedLogin,
  accountForgotPassword,
  accountGetBoard,
  accountGetSavedPrivateRoom,
  accountListBoards,
  accountListSavedPrivateRooms,
  accountLogin,
  accountQuickLogin,
  accountRegister,
  accountResetPassword,
  accountSaveBoard,
  accountSyncFirebaseSession,
  getRememberLoginPreference,
  getSavedLoginProfile,
  setRememberLoginPreference,
  type AccountBoardSummary,
  type AccountUser,
  type SavedLoginProfile,
  type SavedPrivateRoomSummary,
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
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState<boolean>(() => getRememberLoginPreference());
  const [savedLogin, setSavedLogin] = useState<SavedLoginProfile | null>(() => getSavedLoginProfile());

  // Forgot-password 2-step state
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');

  // Signed-in change-password panel state
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmNextPw, setConfirmNextPw] = useState('');
  const [changingPw, setChangingPw] = useState(false);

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
    if (!open) return;
    const saved = getSavedLoginProfile();
    setSavedLogin(saved);
    setRememberMe(getRememberLoginPreference());
    setErrorMsg(null);
    setStatusMsg(null);
    setShowChangePassword(false);
    setCurrentPw('');
    setNextPw('');
    setConfirmNextPw('');
    if (!accountUser && saved && !identifier) {
      setIdentifier(saved.identifier);
    }
    if (accountUser) {
      void fetchBoards();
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
  const registerPasswordMismatch =
    mode === 'register' && confirmPassword.length > 0 && confirmPassword !== password;
  const resetPasswordMismatch =
    mode === 'forgot' &&
    forgotStep === 'verify' &&
    resetConfirmPassword.length > 0 &&
    resetConfirmPassword !== resetNewPassword;
  const changePasswordMismatch =
    confirmNextPw.length > 0 && confirmNextPw !== nextPw;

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

  const handleQuickLogin = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await accountQuickLogin();
      setSavedLogin(getSavedLoginProfile());
      onAuthSuccess(res.user);
      setStatusMsg(t('Đăng nhập nhanh thành công.', 'Quick sign-in succeeded.'));
    } catch (err) {
      setSavedLogin(getSavedLoginProfile());
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Phiên lưu đăng nhập đã hết hạn. Vui lòng nhập mật khẩu.', 'Saved login expired. Please sign in with password.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgetSaved = async () => {
    await accountForgetSavedLogin();
    setSavedLogin(null);
    setStatusMsg(t('Đã xóa thông tin đăng nhập đã lưu trên thiết bị này.', 'Cleared saved login on this device.'));
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (mode === 'register') {
      if (password.length < 8) {
        setErrorMsg(t('Mật khẩu cần tối thiểu 8 ký tự.', 'Password must be at least 8 characters.'));
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.'));
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await accountLogin({ identifier, password, rememberMe });
        setPassword('');
        setSavedLogin(getSavedLoginProfile());
        onAuthSuccess(res.user);
        setStatusMsg(t('Đăng nhập thành công.', 'Signed in.'));
      } else {
        const res = await accountRegister({
          username,
          email,
          password,
          confirmPassword,
          displayName: currentDisplayName || username,
          avatarId: currentAvatarId,
          rememberMe,
        });
        setPassword('');
        setConfirmPassword('');
        setSavedLogin(getSavedLoginProfile());
        onAuthSuccess(res.user);
        setStatusMsg(t('Tạo tài khoản thành công.', 'Account created.'));
      }
    } catch (err) {
      const serverMsg = err instanceof Error && err.message ? err.message : null;
      setErrorMsg(
        serverMsg ||
          (mode === 'login'
            ? t('Thông tin đăng nhập không chính xác.', 'Invalid credentials.')
            : t('Không thể tạo tài khoản. Vui lòng kiểm tra lại thông tin.', 'Could not create account.'))
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const trimmed = forgotEmail.trim();
    if (!trimmed) {
      setErrorMsg(t('Vui lòng nhập email đã đăng ký.', 'Please enter your registered email.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await accountForgotPassword(trimmed);
      setForgotStep('verify');
      setStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Không thể gửi email khôi phục lúc này.', 'Could not send reset email right now.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (resetNewPassword.length < 8) {
      setErrorMsg(t('Mật khẩu mới cần tối thiểu 8 ký tự.', 'New password must be at least 8 characters.'));
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setErrorMsg(t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await accountResetPassword({
        email: forgotEmail.trim(),
        code: resetCode.trim(),
        newPassword: resetNewPassword,
        confirmPassword: resetConfirmPassword,
      });
      setSavedLogin(null);
      setIdentifier(forgotEmail.trim());
      setPassword('');
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setForgotStep('request');
      setMode('login');
      setStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Không thể đặt lại mật khẩu. Vui lòng kiểm tra mã xác nhận.', 'Could not reset password.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (nextPw.length < 8) {
      setErrorMsg(t('Mật khẩu mới cần tối thiểu 8 ký tự.', 'New password must be at least 8 characters.'));
      return;
    }
    if (nextPw !== confirmNextPw) {
      setErrorMsg(t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.'));
      return;
    }
    setChangingPw(true);
    try {
      const res = await accountChangePassword({
        currentPassword: accountUser?.hasLocalPassword === false ? undefined : currentPw,
        newPassword: nextPw,
        confirmPassword: confirmNextPw,
      });
      setCurrentPw('');
      setNextPw('');
      setConfirmNextPw('');
      setShowChangePassword(false);
      onAuthSuccess(res.user);
      setStatusMsg(
        t(
          'Đổi mật khẩu thành công. Các phiên đăng nhập cũ trên thiết bị khác đã được đăng xuất.',
          'Password updated. Other active sessions were signed out.'
        )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : t('Không thể đổi mật khẩu. Vui lòng thử lại.', 'Could not change password.')
      );
    } finally {
      setChangingPw(false);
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

  const savedChibi = savedLogin ? getChibiById(savedLogin.avatarId) : null;

  return (
    <div
      data-testid="account-auth-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl">
        <div className="h-1 w-full bg-[#2563EB]" />

        <div className="px-6 pt-5 pb-3 flex items-center justify-between gap-3">
          <h2 id="account-modal-title" className="font-display text-lg font-bold text-[#111827]">
            {accountUser
              ? accountUser.displayName
              : mode === 'login'
              ? t('Đăng nhập', 'Sign In')
              : mode === 'register'
              ? t('Đăng ký', 'Sign Up')
              : t('Quên mật khẩu', 'Reset Password')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Đóng', 'Close')}
            className="p-1.5 text-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 pb-6">
          {errorMsg && (
            <div
              role="alert"
              data-testid="account-auth-error"
              className="mb-4 p-3 bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              role="status"
              data-testid="account-auth-status"
              className="mb-4 p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed"
            >
              {statusMsg}
            </div>
          )}

          {!accountUser ? (
            mode === 'forgot' ? (
              <div data-testid="account-forgot-panel" className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setForgotStep('request');
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#2563EB] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t('Quay lại đăng nhập', 'Back to Sign In')}</span>
                </button>

                {forgotStep === 'request' ? (
                  <form onSubmit={handleRequestResetCode} className="space-y-3.5">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {t(
                        'Nhập địa chỉ email đã đăng ký tài khoản Anva World. Hệ thống sẽ gửi mã xác nhận 6 chữ số tới hộp thư của bạn.',
                        'Enter your registered email address. We will send a 6-digit verification code to your inbox.'
                      )}
                    </p>
                    <div>
                      <label
                        htmlFor="account-forgot-email"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Email
                      </label>
                      <input
                        id="account-forgot-email"
                        data-testid="account-forgot-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="account-forgot-submit"
                      className="w-full h-10 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>
                        {submitting
                          ? t('Đang gửi mã...', 'Sending code...')
                          : t('Gửi mã xác nhận qua email', 'Send Reset Code to Email')}
                      </span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSubmitPasswordReset} className="space-y-3.5">
                    <div className="p-2.5 bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-slate-600">{forgotEmail}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotStep('request');
                          setErrorMsg(null);
                        }}
                        className="text-[#2563EB] font-semibold hover:underline shrink-0 cursor-pointer"
                      >
                        {t('Đổi email / Gửi lại', 'Change / Resend')}
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="account-reset-code"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Mã xác nhận 6 chữ số trong email', '6-Digit Email Code')}
                      </label>
                      <input
                        id="account-reset-code"
                        data-testid="account-reset-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="mt-1 w-full h-10 px-3 text-center font-mono-tech text-base font-bold tracking-[0.3em] bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="account-reset-new-password"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Mật khẩu mới', 'New Password')}
                      </label>
                      <input
                        id="account-reset-new-password"
                        data-testid="account-reset-new-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        className="mt-1 w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="account-reset-confirm-password"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Xác nhận mật khẩu mới', 'Confirm New Password')}
                      </label>
                      <input
                        id="account-reset-confirm-password"
                        data-testid="account-reset-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        className={`mt-1 w-full h-10 px-3 text-sm bg-slate-50 border focus:bg-white focus:outline-none ${
                          resetPasswordMismatch
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {resetPasswordMismatch && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.')}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || resetPasswordMismatch}
                      data-testid="account-reset-submit"
                      className="w-full h-10 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {submitting
                        ? t('Đang cập nhật...', 'Updating...')
                        : t('Đặt lại mật khẩu', 'Reset Password')}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 mb-4" role="tablist">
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
                    className={`py-2 text-xs font-semibold transition-colors cursor-pointer ${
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
                    className={`py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      mode === 'register'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-slate-500 hover:text-[#111827]'
                    }`}
                  >
                    {t('Đăng ký', 'Sign Up')}
                  </button>
                </div>

                {/* 1-Click Quick Re-Login Card when user previously saved credentials */}
                {mode === 'login' && savedLogin && (
                  <div
                    data-testid="account-quick-login-card"
                    className="mb-4 p-3 border border-[#93C5FD] bg-[#EFF6FF]/75 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                        <img
                          src={savedLogin.customAvatarUrl || savedChibi?.image || ''}
                          alt={savedLogin.displayName}
                          className={
                            savedLogin.customAvatarUrl
                              ? 'h-full w-full object-cover'
                              : 'h-full w-full object-contain'
                          }
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111827] truncate">
                          {savedLogin.displayName}
                        </p>
                        <p className="text-[10.5px] font-mono-tech text-slate-500 truncate">
                          @{savedLogin.username} · {t('Đã lưu đăng nhập', 'Saved')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={submitting}
                        data-testid="account-quick-login-btn"
                        onClick={() => void handleQuickLogin()}
                        className="h-8 px-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <LogIn className="h-3 w-3" />
                        <span>{t('Vào nhanh', 'Quick Login')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        data-testid="account-forget-saved-btn"
                        onClick={() => void handleForgetSaved()}
                        title={t('Xóa tài khoản đã lưu', 'Forget saved login')}
                        aria-label={t('Xóa tài khoản đã lưu', 'Forget saved login')}
                        className="h-8 w-7 border border-slate-300 bg-white hover:border-red-300 hover:text-red-600 text-slate-400 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmitAuth} autoComplete="on" className="space-y-3.5">
                  {mode === 'login' ? (
                    <div>
                      <label
                        htmlFor="account-login-identifier"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Tên đăng nhập hoặc Email', 'Username or Email')}
                      </label>
                      <input
                        id="account-login-identifier"
                        name="username"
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
                          name="username"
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
                          name="email"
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
                    <div className="relative mt-1">
                      <input
                        id="account-auth-password"
                        name="password"
                        data-testid="account-auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'register' ? 8 : 1}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full h-10 pl-3 pr-9 text-sm bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? t('Ẩn mật khẩu', 'Hide password') : t('Hiện mật khẩu', 'Show password')}
                        className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {mode === 'register' && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {t('Tối thiểu 8 ký tự.', 'At least 8 characters.')}
                      </p>
                    )}
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="account-reg-confirm-password"
                        className="block text-xs font-medium text-slate-700"
                      >
                        {t('Xác nhận mật khẩu', 'Confirm Password')}
                      </label>
                      <input
                        id="account-reg-confirm-password"
                        name="confirmPassword"
                        data-testid="account-reg-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={`mt-1 w-full h-10 px-3 text-sm bg-slate-50 border focus:bg-white focus:outline-none ${
                          registerPasswordMismatch
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {registerPasswordMismatch && (
                        <p
                          data-testid="account-reg-mismatch-hint"
                          className="mt-1 text-[11px] font-medium text-red-600"
                        >
                          {t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.')}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Remember Login Checkbox + Forgot Password Link */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="account-remember-checkbox"
                        checked={rememberMe}
                        onChange={(e) => {
                          setRememberMe(e.target.checked);
                          setRememberLoginPreference(e.target.checked);
                        }}
                        className="h-3.5 w-3.5 accent-[#2563EB] cursor-pointer"
                      />
                      <span>{t('Lưu thông tin đăng nhập', 'Remember login')}</span>
                    </label>

                    {mode === 'login' && (
                      <button
                        type="button"
                        data-testid="account-forgot-password-link"
                        onClick={() => {
                          setMode('forgot');
                          setForgotStep('request');
                          setForgotEmail(identifier.includes('@') ? identifier : '');
                          setErrorMsg(null);
                          setStatusMsg(null);
                        }}
                        className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer shrink-0"
                      >
                        {t('Quên mật khẩu?', 'Forgot password?')}
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || registerPasswordMismatch}
                    data-testid="account-auth-submit"
                    className="w-full h-10 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer"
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
                      className="w-full h-10 px-3 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-[#111827] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB] cursor-pointer"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>{t('Kho tệp', 'Files')}</span>
                  </button>
                </div>
              </>
            )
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
                  className="px-3 py-1.5 text-xs font-semibold text-red-600 border border-red-200 bg-white hover:bg-red-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('Đăng xuất', 'Sign Out')}</span>
                </button>
              </div>

              {/* Change Password Collapsible Panel */}
              <div className="border border-slate-200 bg-white">
                <button
                  type="button"
                  data-testid="account-toggle-change-password"
                  onClick={() => {
                    setShowChangePassword((v) => !v);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>
                      {accountUser.hasLocalPassword === false
                        ? t('Đặt mật khẩu đăng nhập', 'Set Account Password')
                        : t('Đổi mật khẩu', 'Change Password')}
                    </span>
                  </span>
                  <span className="text-[11px] text-[#2563EB]">
                    {showChangePassword ? t('Thu gọn', 'Hide') : t('Mở', 'Open')}
                  </span>
                </button>

                {showChangePassword && (
                  <form
                    onSubmit={handleChangePassword}
                    data-testid="account-change-password-form"
                    className="px-3.5 pb-3.5 pt-2 border-t border-slate-200 space-y-2.5 bg-slate-50/60"
                  >
                    {accountUser.hasLocalPassword === false ? (
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {t(
                          'Tài khoản Google này chưa có mật khẩu riêng. Bạn có thể đặt mật khẩu để đăng nhập nhanh bằng tên tài khoản hoặc email.',
                          'This Google account has no local password yet. Set one to also sign in with username/email.'
                        )}
                      </p>
                    ) : (
                      <div>
                        <label
                          htmlFor="account-current-pw"
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          {t('Mật khẩu hiện tại', 'Current Password')}
                        </label>
                        <input
                          id="account-current-pw"
                          data-testid="account-current-pw"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={currentPw}
                          onChange={(e) => setCurrentPw(e.target.value)}
                          className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>
                    )}
                    <div>
                      <label
                        htmlFor="account-new-pw"
                        className="block text-[11px] font-medium text-slate-700"
                      >
                        {t('Mật khẩu mới (tối thiểu 8 ký tự)', 'New Password (min 8 chars)')}
                      </label>
                      <input
                        id="account-new-pw"
                        data-testid="account-new-pw"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={nextPw}
                        onChange={(e) => setNextPw(e.target.value)}
                        className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="account-confirm-new-pw"
                        className="block text-[11px] font-medium text-slate-700"
                      >
                        {t('Xác nhận mật khẩu mới', 'Confirm New Password')}
                      </label>
                      <input
                        id="account-confirm-new-pw"
                        data-testid="account-confirm-new-pw"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmNextPw}
                        onChange={(e) => setConfirmNextPw(e.target.value)}
                        className={`mt-1 w-full h-9 px-2.5 text-xs bg-white border focus:outline-none ${
                          changePasswordMismatch
                            ? 'border-red-400 focus:border-red-500'
                            : 'border-slate-200 focus:border-[#2563EB]'
                        }`}
                      />
                      {changePasswordMismatch && (
                        <p className="mt-1 text-[10.5px] font-medium text-red-600">
                          {t('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.')}
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={changingPw || changePasswordMismatch}
                      data-testid="account-change-pw-submit"
                      className="w-full h-8 bg-[#111827] hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5 text-[#FACC15]" />
                      <span>
                        {changingPw
                          ? t('Đang cập nhật...', 'Updating...')
                          : t('Cập nhật mật khẩu', 'Update Password')}
                      </span>
                    </button>
                  </form>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="account-save-board-btn"
                  disabled={submitting}
                  onClick={handleSaveCurrentBoard}
                  className="flex-1 h-9 px-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                  className="h-9 px-3 bg-slate-100 hover:bg-slate-200 text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                              className="px-2.5 py-1 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 text-white cursor-pointer"
                            >
                              {busy ? '...' : t('Mở', 'Open')}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Xóa phòng riêng ${r.roomId}`}
                              onClick={() => handleDeleteSavedPrivateRoom(r.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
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
                    className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline cursor-pointer"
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
                              className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#111827] cursor-pointer"
                            >
                              {busy ? '...' : t('Mở', 'Open')}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Xóa bảng ${b.title}`}
                              onClick={() => handleDeleteBoard(b.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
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

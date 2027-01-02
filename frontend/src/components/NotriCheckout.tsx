import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Clock3, Copy, LogIn, QrCode, RefreshCw, X, Zap } from 'lucide-react';
import { AnvaLogo } from './AnvaLogo';
import { useLanguage } from '../i18n/LanguageContext';
import { createNotriOrder, getNotriOrder } from '../services/accountAuth';
import { NOTRI_DAYS, NOTRI_PRO_DAYS, type NotriOrder, type NotriPlan } from '../types/notriPayment';

const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-none border px-4 text-xs font-bold tracking-wide transition-colors cursor-pointer';
const secondary = action + ' border-slate-300 bg-white text-[#111827] hover:border-[#111827] hover:bg-slate-50';
const primary = action + ' border-[#1D4ED8] bg-[#2563EB] text-white hover:bg-[#1D4ED8]';

export function NotriPanel({ title, subtitle, onClose, children, wide, titleId = 'notri-upgrade-title' }: React.PropsWithChildren<{
  title: string; subtitle?: string; onClose: () => void; wide?: boolean; titleId?: string;
}>) {
  const { t } = useLanguage();
  return <div className={'relative flex max-h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-none border border-[#111827] bg-white text-[#111827] shadow-2xl ' + (wide ? 'max-w-[760px]' : 'max-w-[600px]')}>
    {/* Signature Anva World × Endfield Top Accent Rail */}
    <div aria-hidden="true" className="flex h-1.5 w-full shrink-0 bg-[#111827]">
      <span className="w-28 bg-[#2563EB]" />
      <span className="w-12 bg-slate-500" />
      <span className="w-6 bg-[#FACC15]" />
    </div>
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 sm:px-6 sm:py-4">
      <div className="flex items-center gap-3 min-w-0">
        <AnvaLogo imgClassName="h-7 sm:h-8 shrink-0" />
        <span className="h-5 w-px bg-slate-200 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <span className="block font-mono-tech text-[9.5px] font-bold uppercase tracking-[0.2em] text-[#2563EB]">
            ANVA WORLD // MEMBERSHIP
          </span>
          <h2 id={titleId} className="font-display text-sm sm:text-base font-extrabold tracking-tight text-[#111827] truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
          )}
        </div>
      </div>
      <button type="button" data-testid="notri-upgrade-close-btn" onClick={onClose}
        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-none border border-slate-200 text-slate-500 hover:border-[#111827] hover:text-[#111827] transition-colors"
        aria-label={t('Đóng bảng NOTRI', 'Close NOTRI dialog')}><X size={17} /></button>
    </div>
    <div key={title} className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
  </div>;
}

export function NotriOrderView({ order, remaining, offline, checking, checkMessage, onCheckNow, onBack, onClose, onRetry }: {
  order: NotriOrder; remaining: number; offline: boolean;
  checking?: boolean; checkMessage?: string; onCheckNow?: () => void;
  onBack: () => void; onClose: () => void; onRetry: () => void;
}) {
  const { isEn, t } = useLanguage();
  const [copiedField, setCopiedField] = useState<'account' | 'amount' | 'code' | null>(null);
  const { transfer } = order;
  const paid = order.status === 'paid';
  const review = order.status === 'review';
  const time = [Math.floor(remaining / 60), remaining % 60].map(v => String(v).padStart(2, '0')).join(':');

  const copyText = (field: 'account' | 'amount' | 'code', value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(curr => curr === field ? null : curr), 1800);
  };

  if (order.status !== 'pending' || !transfer || remaining <= 0) {
    return <div className="flex flex-col items-center gap-3 text-center p-6" role="status" data-testid="notri-result">
      {paid ? <CheckCircle2 className="text-emerald-600" size={42} /> : <Clock3 className="text-amber-600" size={38} />}
      <h3 className="font-display text-xl font-bold">{paid ? t('NOTRI đã kích hoạt', 'NOTRI is active')
        : review ? t('Cần đối chiếu giao dịch', 'Transfer needs review') : t('Mã QR đã hết hạn', 'QR code expired')}</h3>
      <p className="text-sm text-slate-600 max-w-md">
        {order.status === 'paid' ? t('Có hiệu lực đến ', 'Valid until ') + new Date(order.validUntil).toLocaleString(isEn ? 'en-GB' : 'vi-VN')
          : t('Nếu đã chuyển tiền, đừng chuyển lại. Hãy giữ mã đơn để đối chiếu với quản trị viên.', 'If you have paid, do not send money again. Keep this reference for support.')}
      </p>
      <code className="select-all text-sm font-mono-tech">{order.code}</code>
      <div className="flex flex-wrap gap-2 justify-center mt-2">
        {!paid && !review && <button type="button" className={secondary} onClick={onRetry}>{t('Tạo mã mới', 'New QR code')}</button>}
        <button type="button" className={primary} onClick={onClose}>{t('Đóng', 'Close')}</button>
      </div>
    </div>;
  }

  const copyBtn = (field: 'account' | 'amount' | 'code', value: string, label: string) => (
    <button
      type="button"
      onClick={() => copyText(field, value)}
      aria-label={label}
      className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 border border-slate-300 bg-white px-2 text-[10px] font-bold text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
    >
      {copiedField === field
        ? <><Check size={11} className="text-emerald-600" />{t('Đã chép', 'Copied')}</>
        : <><Copy size={11} />{t('Chép', 'Copy')}</>}
    </button>
  );

  return <div data-testid="notri-checkout">
    <div className="mx-4 mt-4 flex items-center gap-3 border border-[#93C5FD] bg-[#EFF6FF] px-4 py-3 sm:mx-6">
      <span className="grid h-9 w-9 place-items-center border border-[#1D4ED8] bg-[#2563EB] text-white">
        <Zap size={20} fill="currentColor" />
      </span>
      <div className="flex-1">
        <h3 className="text-sm font-extrabold">{order.tier === 'notri_pro' ? 'NOTRI PRO' : 'NOTRI'}</h3>
        <p className="text-xs text-slate-600">{order.durationDays || (order.tier === 'notri_pro' ? NOTRI_PRO_DAYS : NOTRI_DAYS)} {t('ngày', 'days')}</p>
      </div>
      <strong className="font-mono-tech tabular-nums text-[22px] font-extrabold tracking-tight sm:text-2xl">{order.amount.toLocaleString('vi-VN')}đ</strong>
    </div>
    <div className="flex flex-col items-center gap-3 px-4 pt-4 text-center sm:px-6">
      <img className="aspect-square w-[clamp(190px,30dvh,250px)] max-w-full border-2 border-[#111827] bg-white p-1"
        src={transfer.qrImage} alt={t('Mã QR thanh toán NOTRI', 'NOTRI payment QR code')} />
      <div className="w-full max-w-md border border-slate-200 bg-slate-50 p-3 text-left text-xs">
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
            <span className="text-slate-500">{t('Ngân hàng', 'Bank')}</span>
            <strong className="font-semibold text-[#111827]">{transfer.bankName}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
            <span className="text-slate-500">{t('Chủ tài khoản', 'Account name')}</span>
            <strong className="font-semibold text-[#111827] text-right">{transfer.accountName}</strong>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
            <span className="text-slate-500">{t('Số tài khoản', 'Account number')}</span>
            <div className="flex items-center gap-2">
              <code className="font-mono-tech tabular-nums font-bold text-[#111827] select-all">{transfer.accountNumber}</code>
              {copyBtn('account', transfer.accountNumber, t('Sao chép số tài khoản', 'Copy account number'))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
            <span className="text-slate-500">{t('Số tiền', 'Amount')}</span>
            <div className="flex items-center gap-2">
              <strong className="font-mono-tech tabular-nums font-bold text-[#2563EB]">{order.amount.toLocaleString('vi-VN')}đ</strong>
              {copyBtn('amount', String(order.amount), t('Sao chép số tiền', 'Copy amount'))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{t('Nội dung CK', 'Transfer memo')}</span>
            <div className="flex items-center gap-2">
              <code className="font-mono-tech font-bold text-[#111827] select-all">{order.code}</code>
              {copyBtn('code', order.code, t('Sao chép mã đơn', 'Copy order code'))}
            </div>
          </div>
        </div>
      </div>
      {onCheckNow && (
        <button
          type="button"
          disabled={checking}
          onClick={onCheckNow}
          className={primary + ' w-full max-w-md disabled:opacity-60'}
        >
          <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
          {checking
            ? t('Đang xác nhận…', 'Confirming…')
            : t('Tôi đã chuyển khoản · Kiểm tra ngay', 'I have transferred · Check now')}
        </button>
      )}
      {checkMessage && (
        <p role="status" className="text-[11px] font-medium text-slate-600">{checkMessage}</p>
      )}
    </div>
    <p className="px-4 pb-3 pt-2 text-center text-xs leading-5 text-slate-500 sm:px-6 sm:pt-3">
      {t('Quét mã QR hoặc chuyển khoản đúng số tiền & nội dung. Hệ thống sẽ duyệt sau ít phút.', 'Scan the QR code or transfer the exact amount & memo. Your order will be approved within a few minutes.')}
    </p>
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span role="status" className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
          {offline ? t('Đang kết nối lại. Đừng thanh toán lần nữa.', 'Reconnecting. Do not pay twice.') : t('Đang xác nhận thanh toán', 'Confirming payment')}
        </span>
        <span className="inline-flex items-center gap-1 font-mono-tech text-xs font-semibold tabular-nums text-slate-600" role="timer">
          <Clock3 size={14} />{time}
        </span>
      </div>
      <button type="button" className={action + ' shrink-0 border border-slate-300 bg-white hover:border-[#111827] hover:bg-slate-100'} onClick={onBack}>{t('Quay lại', 'Back')}</button>
    </div>
  </div>;
}

export function NotriCheckout({ signedIn, plan, onLogin, onBack, onClose, onPaid }: {
  signedIn: boolean; plan: NotriPlan; onLogin: () => void; onBack: () => void; onClose: () => void;
  onPaid: (until: string, tier: NotriPlan) => void;
}) {
  const { t } = useLanguage();
  const [order, setOrder] = useState<NotriOrder | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const orderRef = useRef<NotriOrder | null>(null);
  orderRef.current = order;

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    let tick: number;
    let deadline: number;
    const countdown = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (!left) window.clearInterval(tick);
    };
    const load = async (current?: NotriOrder) => {
      try {
        const timeout = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
        const data = current ? await getNotriOrder(current.code, timeout) : await createNotriOrder(timeout, plan);
        if (signal.aborted) return;
        if (!data?.code || (current && data.code !== current.code)) throw new Error();
        const next: NotriOrder = { ...current, ...data };
        setOffline(false);
        setOrder(next);
        window.clearInterval(tick);
        if (next.status === 'paid') onPaid(next.validUntil, next.tier);
        if (next.status !== 'pending') return;
        deadline = Date.now() + (next.expiresAt - next.serverTime);
        countdown();
        tick = window.setInterval(countdown, 1000);
        timer = window.setTimeout(() => load(next), 4500);
      } catch (err) {
        if (signal.aborted) return;
        if (!current) {
          setError(err instanceof Error && err.message ? err.message : 'Không thể tạo đơn.');
        } else {
          setOffline(true);
          if (Date.now() < deadline) timer = window.setTimeout(() => load(current), 7000);
        }
      }
    };
    void load();
    return () => { controller.abort(); window.clearTimeout(timer); window.clearInterval(tick); };
  }, [signedIn, attempt, onPaid, plan]);

  const handleCheckNow = useCallback(async () => {
    const current = orderRef.current;
    if (!current || current.status !== 'pending' || checking) return;
    setChecking(true);
    setCheckMessage('');
    try {
      const data = await getNotriOrder(current.code, AbortSignal.timeout(15000), true);
      if (data?.code === current.code) {
        const next: NotriOrder = { ...current, ...data };
        setOffline(false);
        setOrder(next);
        if (next.status === 'paid') {
          onPaid(next.validUntil, next.tier);
        } else if (next.status === 'pending') {
          setCheckMessage(t('Đang xác nhận giao dịch, vui lòng chờ giây lát…', 'Confirming transaction, please wait a moment…'));
        }
      }
    } catch {
      setOffline(true);
      setCheckMessage(t('Không kết nối được máy chủ. Vui lòng chờ giây lát.', 'Could not reach server. Please wait a moment.'));
    } finally {
      setChecking(false);
    }
  }, [checking, onPaid, t]);

  const retry = () => { setOrder(null); setOffline(false); setChecking(false); setCheckMessage(''); setError(''); setAttempt(n => n + 1); };
  if (order) return <NotriOrderView {...{ order, remaining, offline, checking, checkMessage, onBack, onClose }} onCheckNow={handleCheckNow} onRetry={retry} />;
  return <div className="flex flex-col items-center text-center gap-4 p-6" role="status">
    {signedIn ? <QrCode size={32} className="text-blue-600" /> : <LogIn size={32} className="text-blue-600" />}
    <p className="font-semibold">{!signedIn ? t('Đăng nhập để nhận NOTRI đúng tài khoản.', 'Sign in to activate NOTRI on your account.')
      : error ? t(error, 'Bank transfer unavailable. Please try again later.') : t('Đang chuẩn bị mã thanh toán…', 'Preparing payment QR…')}</p>
    <div className="flex gap-3">
      <button type="button" className={secondary} onClick={onBack}><ArrowLeft size={15} />{t('Quay lại', 'Back')}</button>
      {!signedIn && <button type="button" className={primary} onClick={onLogin}>{t('Đăng nhập', 'Sign in')}</button>}
      {error && <button type="button" className={primary} onClick={retry}>{t('Thử lại', 'Try again')}</button>}
    </div>
  </div>;
}

import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, LogIn, QrCode, X, Zap } from 'lucide-react';
import { AnvaLogo } from './AnvaLogo';
import { useLanguage } from '../i18n/LanguageContext';
import { createNotriOrder, getNotriOrder } from '../services/accountAuth';
import { NOTRI_DAYS, NOTRI_PRO_DAYS, type NotriOrder, type NotriPlan } from '../types/notriPayment';

const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[2px] border px-4 text-sm font-semibold transition-colors cursor-pointer';
const secondary = action + ' bg-slate-100 text-slate-700 hover:bg-slate-200';
const primary = action + ' bg-[#2563EB] text-white hover:bg-blue-700';

export function NotriPanel({ title, onClose, children, wide, titleId = 'notri-upgrade-title' }: React.PropsWithChildren<{
  title: string; onClose: () => void; wide?: boolean; titleId?: string;
}>) {
  const { t } = useLanguage();
  return <div className={'relative flex max-h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-[3px] border border-[#111827]/20 bg-white text-[#111827] shadow-[0_18px_70px_-15px_rgba(15,30,60,0.28)] ring-1 ring-slate-900/5 ' + (wide ? 'max-w-[720px]' : 'max-w-[620px]')}>
    <div aria-hidden="true" className="flex h-[3px] shrink-0">
      <span className="w-28 bg-[#2563EB]" /><span className="w-9 bg-[#FACC15]" /><span className="w-12 bg-[#111827]" />
    </div>
    <div className="flex shrink-0 items-center gap-3 px-4 py-3 sm:px-6 sm:py-4">
      <AnvaLogo imgClassName="h-7 sm:h-8" />
      <span className="text-slate-300 font-bold text-sm" aria-hidden="true">//</span>
      <h2 id={titleId} className="flex-1 text-base font-bold tracking-tight sm:text-lg">{title}</h2>
      <button type="button" data-testid="notri-upgrade-close-btn" onClick={onClose}
        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[2px] border border-transparent text-slate-500 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
        aria-label={t('Đóng bảng NÔTRI', 'Close NÔTRI dialog')}><X size={19} /></button>
    </div>
    <div key={title} className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
  </div>;
}

export function NotriOrderView({ order, remaining, offline, onBack, onClose, onRetry }: {
  order: NotriOrder; remaining: number; offline: boolean;
  onBack: () => void; onClose: () => void; onRetry: () => void;
}) {
  const { isEn, t } = useLanguage();
  const { transfer } = order;
  const paid = order.status === 'paid';
  const review = order.status === 'review';
  const time = [Math.floor(remaining / 60), remaining % 60].map(v => String(v).padStart(2, '0')).join(':');

  if (order.status !== 'pending' || !transfer || remaining <= 0) {
    return <div className="flex flex-col items-center gap-3 text-center p-6" role="status" data-testid="notri-result">
      {paid ? <CheckCircle2 className="text-emerald-600" size={42} /> : <Clock3 className="text-amber-600" size={38} />}
      <h3 className="font-display text-xl font-bold">{paid ? t('NÔTRI đã kích hoạt', 'NÔTRI is active')
        : review ? t('Cần đối chiếu giao dịch', 'Transfer needs review') : t('Mã QR đã hết hạn', 'QR code expired')}</h3>
      <p className="text-sm text-slate-600 max-w-md">
        {order.status === 'paid' ? t('Có hiệu lực đến ', 'Valid until ') + new Date(order.validUntil).toLocaleString(isEn ? 'en-GB' : 'vi-VN')
          : t('Nếu đã chuyển tiền, đừng chuyển lại. Hãy giữ mã đơn để đối chiếu với quản trị viên.', 'If you have paid, do not send money again. Keep this reference for support.')}
      </p>
      <code className="select-all text-sm">{order.code}</code>
      <div className="flex flex-wrap gap-2 justify-center mt-2">
        {!paid && !review && <button type="button" className={secondary} onClick={onRetry}>{t('Tạo mã mới', 'New QR code')}</button>}
        <button type="button" className={primary} onClick={onClose}>{t('Đóng', 'Close')}</button>
      </div>
    </div>;
  }

  return <div data-testid="notri-checkout">
    <div className="mx-4 flex items-center gap-3 border border-[#2563EB]/35 bg-[#eff5ff] px-4 py-3 sm:mx-6">
      <span className="grid h-9 w-9 place-items-center border border-[#1D4ED8] bg-[#2563EB] text-white">
        <Zap size={20} fill="currentColor" />
      </span>
      <div className="flex-1">
        <h3 className="text-sm font-extrabold">{order.tier === 'notri_pro' ? 'NÔTRI PRO' : 'NÔTRI'}</h3>
        <p className="text-xs text-slate-600">{order.durationDays || (order.tier === 'notri_pro' ? NOTRI_PRO_DAYS : NOTRI_DAYS)} {t('ngày', 'days')}</p>
      </div>
      <strong className="text-[22px] font-extrabold tracking-tight sm:text-2xl">{order.amount.toLocaleString('vi-VN')}đ</strong>
    </div>
    <div className="flex flex-col items-center gap-2 px-4 pt-5 text-center sm:px-6">
      <img className="aspect-square w-[clamp(210px,34dvh,280px)] max-w-full border-2 border-[#111827] bg-white p-1"
        src={transfer.qrImage} alt={t('Mã QR thanh toán NÔTRI', 'NÔTRI payment QR code')} />
      <p className="pt-1 text-sm font-bold tabular-nums">{order.amount.toLocaleString('vi-VN')}đ</p>
      <p className="text-xs text-slate-500">{t('Mã đơn', 'Order')} <code className="font-mono-tech font-semibold text-slate-700">{order.code}</code></p>
    </div>
    <p className="px-4 pb-3 pt-2 text-center text-xs leading-5 text-slate-500 sm:px-6 sm:pt-3">
      {t('Quét mã để thanh toán. Sau đó vui lòng chờ kết quả và đừng chuyển khoản lần nữa.', 'Scan to pay, then wait for the result. Please do not send a second transfer.')}
    </p>
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 sm:px-6 sm:py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span role="status" className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
          {offline ? t('Đang kết nối lại. Đừng thanh toán lần nữa.', 'Reconnecting. Do not pay twice.') : t('Đang chờ xác nhận thanh toán', 'Waiting for payment confirmation')}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-slate-600" role="timer">
          <Clock3 size={14} />{time}
        </span>
      </div>
      <button type="button" className={action + ' shrink-0 border border-slate-200 bg-white hover:bg-slate-100'} onClick={onBack}>{t('Quay lại', 'Back')}</button>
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
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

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
        const timeout = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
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

  const retry = () => { setOrder(null); setOffline(false); setError(''); setAttempt(n => n + 1); };
  if (order) return <NotriOrderView {...{ order, remaining, offline, onBack, onClose }} onRetry={retry} />;
  return <div className="flex flex-col items-center text-center gap-4 p-6" role="status">
    {signedIn ? <QrCode size={32} className="text-blue-600" /> : <LogIn size={32} className="text-blue-600" />}
    <p className="font-semibold">{!signedIn ? t('Đăng nhập để nhận NÔTRI đúng tài khoản.', 'Sign in to activate NÔTRI on your account.')
      : error ? t(error, 'Bank transfer unavailable. Please try again later.') : t('Đang chuẩn bị mã thanh toán…', 'Preparing payment QR…')}</p>
    <div className="flex gap-3">
      <button type="button" className={secondary} onClick={onBack}><ArrowLeft size={15} />{t('Quay lại', 'Back')}</button>
      {!signedIn && <button type="button" className={primary} onClick={onLogin}>{t('Đăng nhập', 'Sign in')}</button>}
      {error && <button type="button" className={primary} onClick={retry}>{t('Thử lại', 'Try again')}</button>}
    </div>
  </div>;
}

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, Mail, Plus, RefreshCw, ShieldCheck, Sparkles, Ticket, UserMinus, Users, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { EASTER_EGGS, getEasterEgg } from '../data/easterEggs';
import {
  createEasterAdminCode, createNotriAdminCoupon, disconnectNotriGmail, getEasterAdminOverview,
  getNotriAdminOverview, getNotriGmailOAuthUrl, pollNotriGmailNow, revokeNotriMembership, reviewNotriGmailReceipt,
  setEasterAdminCodeActive, setEasterAdminCodeMax, setNotriAdminCouponActive, setNotriAdminCouponMax,
  type EasterAdminOverview, type NotriAdminOverview,
} from '../services/accountAuth';
import { NotriPanel } from './NotriCheckout';

export function NotriAdminModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isEn, t } = useLanguage();
  const [data, setData] = useState<NotriAdminOverview | null>(null);
  const [easterData, setEasterData] = useState<EasterAdminOverview | null>(null);
  const [code, setCode] = useState('');
  const [newTier, setNewTier] = useState<'notri' | 'notri_pro'>('notri_pro');
  const [newDays, setNewDays] = useState(365);
  const [newLimit, setNewLimit] = useState(10);
  const [couponLimits, setCouponLimits] = useState<Record<string, number>>({});
  const [eggCodeInput, setEggCodeInput] = useState('');
  const [eggIdInput, setEggIdInput] = useState(EASTER_EGGS[0].id);
  const [eggXpInput, setEggXpInput] = useState(EASTER_EGGS[0].defaultXp);
  const [eggMaxInput, setEggMaxInput] = useState(10);
  const [eggNoteInput, setEggNoteInput] = useState('');
  const [eggLimits, setEggLimits] = useState<Record<string, number>>({});
  const [copiedEggCode, setCopiedEggCode] = useState<string | null>(null);
  const [pollFeedback, setPollFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const reload = useCallback(async () => {
    try {
      setError('');
      const [notriRes, easterRes] = await Promise.all([
        getNotriAdminOverview(),
        getEasterAdminOverview().catch(() => null),
      ]);
      setData(notriRes);
      if (easterRes) setEasterData(easterRes);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Không tải được dữ liệu quản trị.', 'Could not load admin data.'));
    }
  }, [t]);
  useEffect(() => { if (open) void reload(); }, [open, reload, refreshKey]);
  if (!open) return null;

  const createCoupon = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try { await createNotriAdminCoupon(code, newLimit, newTier, newDays); setCode(''); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không tạo được mã.', 'Could not create code.')); }
    finally { setBusy(false); }
  };
  const toggleCoupon = async (couponCode: string, active: boolean) => {
    setBusy(true); setError('');
    try { await setNotriAdminCouponActive(couponCode, active); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không đổi được trạng thái mã.', 'Could not update code.')); }
    finally { setBusy(false); }
  };
  const saveCouponLimit = async (couponCode: string, value: number) => {
    setBusy(true); setError('');
    try { await setNotriAdminCouponMax(couponCode, value); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không lưu được giới hạn lượt.', 'Could not save redemption limit.')); }
    finally { setBusy(false); }
  };
  const connectGmail = async () => {
    setBusy(true); setError('');
    try {
      const { url } = await getNotriGmailOAuthUrl();
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Không mở được Google OAuth.', 'Could not open Google OAuth.'));
      setBusy(false);
    }
  };
  const disconnectGmail = async () => {
    if (!window.confirm(t('Ngắt kết nối Gmail? Anva sẽ ngừng quét biên lai.', 'Disconnect Gmail? Anva will stop polling receipts.'))) return;
    setBusy(true); setError(''); setPollFeedback('');
    try { await disconnectNotriGmail(); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không ngắt được Gmail.', 'Could not disconnect Gmail.')); }
    finally { setBusy(false); }
  };
  const pollGmailNow = async () => {
    setBusy(true); setError(''); setPollFeedback('');
    try {
      const result = await pollNotriGmailNow();
      setData(prev => prev ? { ...prev, gmail: result.gmail, gmailReceipts: result.gmailReceipts } : prev);
      if (result.throttled) {
        setPollFeedback(t('Vừa mới quét Gmail xong, vui lòng đợi vài giây rồi thử lại.', 'Gmail was just scanned. Please wait a few seconds before trying again.'));
      } else {
        setPollFeedback(t(`Đã quét xong Gmail · ${result.scanned} biên lai mới.`, `Gmail scan complete · ${result.scanned} new receipt(s).`));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Không quét được Gmail.', 'Could not scan Gmail.'));
    } finally {
      setBusy(false);
    }
  };
  const reviewGmailReceipt = async (row: NonNullable<NotriAdminOverview['gmailReceipts']>[number], approve: boolean) => {
    if (approve && !window.confirm(t(
      `Bạn đã xác nhận tiền vào ứng dụng ngân hàng cho @${row.username}, số tiền ${row.amount.toLocaleString('vi-VN')} ₫, đơn ${row.orderCode}?`,
      `Have you verified this deposit in your banking app for @${row.username}, ${row.amount.toLocaleString('en-US')} VND, order ${row.orderCode}?`,
    ))) return;
    setBusy(true); setError('');
    try { await reviewNotriGmailReceipt(row.messageId, approve); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không xử lý được biên lai.', 'Could not process receipt.')); }
    finally { setBusy(false); }
  };
  const revoke = async (member: NotriAdminOverview['members'][number]) => {
    const yes = window.confirm(t(`Gỡ quyền NOTRI của ${member.displayName} (@${member.username})?`, `Remove NOTRI from ${member.displayName} (@${member.username})?`));
    if (!yes) return;
    setBusy(true); setError('');
    try { await revokeNotriMembership(member.id); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không gỡ được quyền hội viên.', 'Could not revoke membership.')); }
    finally { setBusy(false); }
  };
  const createEasterCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await createEasterAdminCode({
        code: eggCodeInput.trim() || undefined,
        eggId: eggIdInput,
        xpReward: eggXpInput,
        maxRedemptions: eggMaxInput,
        note: eggNoteInput.trim() || undefined,
      });
      setEggCodeInput('');
      setEggNoteInput('');
      setRefreshKey(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Không tạo được mã bí mật.', 'Could not create secret code.'));
    } finally { setBusy(false); }
  };
  const toggleEasterCode = async (eggCode: string, active: boolean) => {
    setBusy(true); setError('');
    try { await setEasterAdminCodeActive(eggCode, active); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không cập nhật được mã bí mật.', 'Could not update secret code.')); }
    finally { setBusy(false); }
  };
  const saveEasterCodeLimit = async (eggCode: string, value: number) => {
    setBusy(true); setError('');
    try { await setEasterAdminCodeMax(eggCode, value); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không lưu được giới hạn lượt.', 'Could not save redemption limit.')); }
    finally { setBusy(false); }
  };
  const copyEasterCommand = (eggCode: string) => {
    void navigator.clipboard?.writeText(`/code ${eggCode}`);
    setCopiedEggCode(eggCode);
    window.setTimeout(() => setCopiedEggCode(curr => curr === eggCode ? null : curr), 1800);
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="notri-admin-title" className="fixed inset-0 z-[9800] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm">
    <NotriPanel title={t('Quản lý NOTRI', 'NOTRI management')} titleId="notri-admin-title" wide onClose={onClose}>
      <div className="space-y-5 px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="flex flex-wrap items-center gap-3 border border-blue-200 border-l-4 border-l-[#2563EB] bg-gradient-to-r from-blue-50 via-white to-amber-50 p-3">
          <span className="grid h-10 w-10 place-items-center border border-[#111827] bg-[#111827] text-[#FACC15]"><ShieldCheck size={20} /></span>
          <div className="min-w-0 flex-1"><h3 className="text-sm font-extrabold">{t('Hội viên và mã ưu đãi', 'Members and coupons')}</h3>
            <p className="text-xs text-slate-600">{t('Chỉ tài khoản quản trị mới được xem hoặc thay đổi dữ liệu này.', 'Only admins can view or change this information.')}</p></div>
          <button type="button" onClick={() => setRefreshKey(v => v + 1)} className="inline-flex h-9 items-center gap-1.5 border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:border-blue-500" aria-label={t('Làm mới dữ liệu', 'Refresh data')}><RefreshCw size={14} />{t('Làm mới', 'Refresh')}</button>
          <button type="button" onClick={onClose} aria-label={t('Đóng', 'Close')} className="grid h-9 w-9 place-items-center border border-transparent text-slate-500 hover:border-slate-300 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {error && <p role="alert" className="border border-rose-300 border-l-4 border-l-rose-600 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {!data ? <p role="status" className="py-10 text-center text-sm text-slate-500">{t('Đang tải…', 'Loading…')}</p> : <>
          <section className="space-y-3 border border-slate-300 border-t-2 border-t-[#2563EB] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2"><Mail className="shrink-0 text-[#2563EB]" size={17} /><div><h3 className="text-sm font-extrabold">{t('Biên lai ngân hàng qua Gmail (Cake / VCB)', 'Bank receipts through Gmail (Cake / VCB)')}</h3>
                <p className="text-[11px] text-slate-500">{t('Chỉ quét khi có đơn đang chờ · chỉ đọc · tự duyệt khi mọi thông tin khớp', 'Scans only while orders are pending · read-only · auto-approves on exact match')}</p></div></div>
              <div className="flex flex-wrap items-center gap-1.5">
                {data.gmail?.connected ? <span className="border border-emerald-600 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">{t('Đã kết nối', 'Connected')}</span>
                  : <span className="border border-amber-500 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900">{t('Chưa kết nối', 'Not connected')}</span>}
                <span className={'border px-2 py-1 text-[10px] font-bold ' + (data.gmail?.autoApprove ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-slate-100 text-slate-700')}>
                  {data.gmail?.autoApprove ? t('Tự duyệt: BẬT', 'Auto-approve: ON') : t('Duyệt thủ công', 'Manual review')}
                </span>
              </div>
            </div>
            {pollFeedback && <p role="status" className="border border-[#93C5FD] bg-[#EFF6FF] px-3 py-2 text-xs font-medium text-[#111827]">{pollFeedback}</p>}
            {!data.gmail?.configured ? <p className="border border-amber-300 border-l-2 border-l-amber-500 bg-amber-50 p-3 text-xs text-amber-900">{t(
              'Cần cấu hình Gmail OAuth Client ID, Client Secret, Redirect URI và khóa mã hóa token trên máy chủ trước khi kết nối.',
              'Configure Gmail OAuth Client ID, Client Secret, Redirect URI, and the token encryption key on the server before connecting.',
            )}</p> : data.gmail.connected ? <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0"><strong className="break-all">{data.gmail.email}</strong><p className="text-slate-500">{data.gmail.lastCheckedAt ? t('Kiểm tra gần nhất ', 'Last checked ') + new Date(data.gmail.lastCheckedAt).toLocaleString(isEn ? 'en-GB' : 'vi-VN') : t('Đang chờ lần quét đầu tiên.', 'Waiting for the first poll.')}
                {data.gmail.state === 'reauth' && <span className="ml-1 font-bold text-amber-700">· {t('Cần kết nối lại', 'Reconnect required')}</span>}
                {data.gmail.state === 'needs-payment-config' && <span className="ml-1 font-bold text-amber-700">· {t('Thanh toán NOTRI chưa bật hoặc thiếu cấu hình ngân hàng', 'NOTRI payments are disabled or bank config is incomplete')}</span>}
                {data.gmail.state === 'error' && <span className="ml-1 font-bold text-rose-700">· {t('Lỗi khi quét thư', 'Mailbox poll error')}</span>}</p>
                {data.gmail.lastPollSummary && <p className="mt-0.5 font-mono-tech text-[11px] text-slate-600">{data.gmail.lastPollSummary}</p>}</div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={busy} onClick={() => void pollGmailNow()} className="inline-flex items-center gap-1.5 border border-[#1D4ED8] bg-[#2563EB] px-3 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"><RefreshCw size={13} className={busy ? 'animate-spin' : ''} />{t('Quét Gmail ngay', 'Scan Gmail now')}</button>
                <button type="button" disabled={busy} onClick={() => void disconnectGmail()} className="border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{t('Ngắt kết nối', 'Disconnect')}</button>
              </div>
            </div> : <button type="button" disabled={busy} onClick={() => void connectGmail()} className="min-h-9 border border-[#1D4ED8] bg-[#2563EB] px-3 text-xs font-bold text-white disabled:opacity-50">{t('Kết nối Google chỉ đọc', 'Connect Google read-only')}</button>}
            {!!data.gmailReceipts?.length && <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-extrabold">{t('Biên lai chờ kiểm tra', 'Receipts pending review')}</h4><span className="border border-blue-300 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800">{data.gmailReceipts.length}</span></div>
              {data.gmailReceipts.map(row => {
                const amountMatches = row.amount === row.expectedAmount;
                return <article key={row.messageId} className="space-y-3 border border-slate-200 border-l-2 border-l-[#FACC15] bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong>{row.subject || t('Biên lai ngân hàng', 'Bank receipt')}</strong><p className="break-all text-slate-500">{row.sender} · {new Date(row.bookedAt).toLocaleString(isEn ? 'en-GB' : 'vi-VN')}</p></div>
                    <span className={'border px-2 py-1 text-[10px] font-bold ' + (amountMatches ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-rose-500 bg-rose-50 text-rose-800')}>{amountMatches ? t('Số tiền khớp', 'Amount matches') : t('Sai số tiền', 'Amount mismatch')}</span></div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><p><span className="block text-slate-500">{t('Số tiền biên lai', 'Receipt amount')}</span><strong>{row.amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} ₫</strong></p>
                    <p><span className="block text-slate-500">{t('Mã giao dịch', 'Transaction reference')}</span><strong className="break-all">{row.transactionId}</strong></p>
                    <p><span className="block text-slate-500">{t('Đơn / tài khoản', 'Order / account')}</span><strong>{row.orderCode} · @{row.username}</strong></p>
                    <p><span className="block text-slate-500">{t('Tài khoản nhận', 'Receiving account')}</span><strong className="text-emerald-700">{t('Đã khớp tài khoản Anva', 'Matches Anva account')}</strong></p>
                    <p><span className="block text-slate-500">{t('Gói', 'Plan')}</span><strong>{row.tier === 'notri_pro' ? 'NOTRI PRO · 1 năm' : 'NOTRI · 30 ngày'}</strong></p>
                    <p><span className="block text-slate-500">{t('Xác thực thư', 'Mail authentication')}</span><strong>{row.authPass ? t('DKIM và SPF đạt', 'DKIM and SPF pass') : t('Chưa xác thực đủ', 'Not fully authenticated')}</strong></p>
                  </div>
                  <p className="break-all border border-slate-200 bg-white px-2 py-1.5"><span className="font-semibold text-slate-500">{t('Nội dung chuyển khoản ', 'Transfer description ')}</span>{row.description}</p>
                  <p className="flex gap-2 border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950"><AlertTriangle className="shrink-0" size={14} />{t('Email là tín hiệu đối chiếu. Hãy kiểm tra tiền đã vào ứng dụng ngân hàng trước khi duyệt.', 'Treat email as a lead. Verify the deposit in your banking app before approval.')}</p>
                  <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !amountMatches} onClick={() => void reviewGmailReceipt(row, true)} className="border border-[#1D4ED8] bg-[#2563EB] px-3 py-2 font-bold text-white disabled:opacity-40">{t('Duyệt và cấp NOTRI', 'Approve and grant NOTRI')}</button>
                    <button type="button" disabled={busy} onClick={() => void reviewGmailReceipt(row, false)} className="border border-slate-400 bg-white px-3 py-2 font-bold text-slate-700 disabled:opacity-50">{t('Bỏ qua', 'Dismiss')}</button></div>
                </article>;
              })}
            </div>}
          </section>
          <section className="border border-slate-300 border-t-2 border-t-[#2563EB] bg-white p-4">
            <div className="mb-3 flex items-center gap-2"><Ticket className="text-[#2563EB]" size={17} /><h3 className="text-sm font-extrabold">{t('Mã giảm giá', 'Coupon codes')}</h3></div>
            <form onSubmit={createCoupon} className="mb-3 flex flex-wrap items-center gap-2">
              <input value={code} onChange={e => setCode(e.target.value)} maxLength={32} placeholder={t('Tên mã mới', 'New coupon code')} aria-label={t('Tên mã giảm giá mới', 'New coupon code')} className="h-9 min-w-[140px] flex-1 border border-slate-400 px-3 text-sm font-mono outline-none focus:border-[#2563EB]" />
              <select
                value={newTier}
                onChange={e => {
                  const nextTier = e.target.value === 'notri' ? 'notri' : 'notri_pro';
                  setNewTier(nextTier);
                  setNewDays(nextTier === 'notri' ? 30 : 365);
                }}
                aria-label={t('Chọn gói ưu đãi', 'Select coupon tier')}
                className="h-9 border border-slate-400 bg-white px-2.5 text-xs font-bold text-[#111827] outline-none focus:border-[#2563EB]"
              >
                <option value="notri">{t('NOTRI (30 ngày)', 'NOTRI (30 days)')}</option>
                <option value="notri_pro">{t('NOTRI PRO (1 năm)', 'NOTRI PRO (1 year)')}</option>
              </select>
              <label className="flex h-9 items-center gap-1 border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold">
                {t('Ngày', 'Days')}
                <input type="number" min={1} max={3650} value={newDays} onChange={e => setNewDays(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))} className="w-16 rounded-[2px] border border-slate-400 bg-white px-1.5 py-0.5 text-xs font-mono-tech" />
              </label>
              <label className="flex h-9 items-center gap-1 border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold">
                {t('Lượt', 'Slots')}
                <input type="number" min={1} max={100000} value={newLimit} onChange={e => setNewLimit(Math.max(1, Number(e.target.value) || 1))} className="w-16 rounded-[2px] border border-slate-400 bg-white px-1.5 py-0.5 text-xs font-mono-tech" />
              </label>
              <button disabled={busy || !code.trim()} className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] border border-[#1D4ED8] bg-[#2563EB] px-3 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"><Plus size={14} />{newTier === 'notri_pro' ? t('Tạo mã NOTRI PRO', 'Create NOTRI PRO code') : t('Tạo mã NOTRI', 'Create NOTRI code')}</button>
            </form>
            <div className="space-y-2">{data.coupons.length ? data.coupons.map(coupon => <div key={coupon.code} className="flex flex-wrap items-center gap-2 border border-slate-200 border-l-2 border-l-[#FACC15] bg-slate-50 px-3 py-2.5">
              <code className="min-w-0 flex-1 break-all text-xs font-bold text-slate-800">{coupon.code}</code>
              <span className={'border px-2 py-1 text-[10px] font-bold font-mono-tech ' + (coupon.tier === 'notri_pro' ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#2563EB]' : 'border-slate-300 bg-white text-[#111827]')}>
                {coupon.tier === 'notri_pro' ? 'NOTRI PRO' : 'NOTRI'} · {coupon.durationDays} {t('ngày', 'd')}
              </span>
              <span className="text-[11px] text-slate-500">{coupon.redemptionCount} / {coupon.maxRedemptions} {t('lượt', 'uses')}</span>
              <span className={'border px-2 py-1 text-[10px] font-bold ' + (coupon.active ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-400 bg-slate-100 text-slate-600')}>{coupon.active ? t('Đang hoạt động', 'Active') : t('Đã tắt', 'Inactive')}</span>
              <label className="flex items-center gap-1 text-[11px] font-semibold">{t('Tổng lượt', 'Max uses')}<input type="number" min={1} max={100000} value={couponLimits[coupon.code] ?? coupon.maxRedemptions} onChange={e => setCouponLimits(v => ({ ...v, [coupon.code]: Math.max(1, Number(e.target.value) || 1) }))} className="w-16 rounded-[2px] border border-slate-400 px-2 py-1" /></label>
              <button type="button" disabled={busy} onClick={() => void saveCouponLimit(coupon.code, couponLimits[coupon.code] ?? coupon.maxRedemptions)} className="border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{t('Lưu lượt', 'Save limit')}</button>
              <button type="button" disabled={busy} onClick={() => void toggleCoupon(coupon.code, !coupon.active)} className="border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{coupon.active ? t('Tắt mã', 'Deactivate') : t('Bật lại', 'Reactivate')}</button>
            </div>) : <p className="text-xs text-slate-500">{t('Chưa có mã giảm giá.', 'No coupons yet.')}</p>}</div>
          </section>
          <section className="border border-slate-300 border-t-2 border-t-[#FACC15] bg-white p-4">
            <div className="mb-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2"><Sparkles className="text-[#D97706]" size={17} /><h3 className="text-sm font-extrabold">{t('Mã bí mật Easter Egg (/code)', 'Easter Egg giftcodes (/code)')}</h3></div>
              <span className="border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 font-mono-tech">{easterData?.codes.length ?? 0} {t('mã', 'codes')}</span>
            </div>
            <p className="mb-3 text-[11px] text-slate-500">{t('Người chơi gõ /code MÃ trong khung chat để mở khóa huy hiệu, nhận XP và kích hoạt hiệu ứng Chibi. Mỗi ID chỉ dùng 1 lần.', 'Players type /code CODE in room chat to unlock a badge, gain XP, and trigger Chibi FX. One redemption per account.')}</p>
            <form onSubmit={createEasterCode} className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-12">
              <select
                value={eggIdInput}
                onChange={e => {
                  const nextId = e.target.value;
                  setEggIdInput(nextId);
                  const found = getEasterEgg(nextId);
                  if (found) setEggXpInput(found.defaultXp);
                }}
                aria-label={t('Chọn bí mật', 'Select Easter Egg')}
                className="h-9 border border-slate-400 bg-white px-2.5 text-xs font-semibold text-[#111827] lg:col-span-4"
              >
                {EASTER_EGGS.map(egg => (
                  <option key={egg.id} value={egg.id}>{egg.icon} {isEn ? egg.nameEn : egg.nameVi}</option>
                ))}
              </select>
              <input
                value={eggCodeInput}
                onChange={e => setEggCodeInput(e.target.value)}
                maxLength={32}
                placeholder={t('Để trống = tự sinh ANVA-XXXXXX', 'Blank = auto ANVA-XXXXXX')}
                aria-label={t('Mã bí mật tùy chỉnh', 'Custom secret code')}
                className="h-9 border border-slate-400 px-2.5 text-xs font-mono outline-none focus:border-[#2563EB] lg:col-span-3"
              />
              <label className="flex h-9 items-center justify-between gap-1 border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold lg:col-span-2">
                <span>XP</span>
                <input type="number" min={0} max={1000} value={eggXpInput} onChange={e => setEggXpInput(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} className="w-14 border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-mono-tech" />
              </label>
              <label className="flex h-9 items-center justify-between gap-1 border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold lg:col-span-2">
                <span>{t('Lượt', 'Max')}</span>
                <input type="number" min={1} max={100000} value={eggMaxInput} onChange={e => setEggMaxInput(Math.max(1, Number(e.target.value) || 1))} className="w-14 border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-mono-tech" />
              </label>
              <button disabled={busy} className="inline-flex h-9 items-center justify-center gap-1 rounded-[2px] border border-[#1D4ED8] bg-[#2563EB] px-3 text-xs font-bold text-white disabled:opacity-50 lg:col-span-1" title={t('Tạo mã bí mật', 'Create code')}><Plus size={14} /></button>
              <input
                value={eggNoteInput}
                onChange={e => setEggNoteInput(e.target.value)}
                maxLength={120}
                placeholder={t('Ghi chú nội bộ (vd: Event Discord tuần 1)', 'Internal note (optional)')}
                className="h-8 border border-slate-300 px-2.5 text-xs outline-none focus:border-[#2563EB] sm:col-span-2 lg:col-span-12"
              />
            </form>
            <div className="max-h-[30dvh] space-y-2 overflow-y-auto pr-1">
              {easterData?.codes.length ? easterData.codes.map(item => {
                const egg = getEasterEgg(item.eggId);
                return (
                  <div key={item.code} className="space-y-1.5 border border-slate-200 border-l-2 border-l-[#2563EB] bg-slate-50 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base leading-none" title={egg ? (isEn ? egg.nameEn : egg.nameVi) : item.eggId}>{egg?.icon ?? '🥚'}</span>
                      <code className="text-xs font-extrabold text-[#111827]">{item.code}</code>
                      <button type="button" onClick={() => copyEasterCommand(item.code)} className="inline-flex items-center gap-1 border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:border-[#2563EB]" title={t('Sao chép lệnh /code', 'Copy /code command')}>
                        {copiedEggCode === item.code ? <><Check size={11} className="text-emerald-600" />{t('Đã chép', 'Copied')}</> : <><Copy size={11} />/code</>}
                      </button>
                      <span className="text-[11px] font-semibold text-slate-700">{egg ? (isEn ? egg.nameEn : egg.nameVi) : item.eggId}</span>
                      <span className="border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 font-mono-tech">+{item.xpReward} XP</span>
                      <span className="text-[11px] text-slate-500 font-mono-tech ml-auto">{item.redemptionCount} / {item.maxRedemptions} {t('lượt', 'uses')}</span>
                      <span className={'border px-2 py-0.5 text-[10px] font-bold ' + (item.active ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-400 bg-slate-100 text-slate-600')}>{item.active ? t('Bật', 'Active') : t('Tắt', 'Off')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {item.note && <span className="text-slate-500 italic">{item.note}</span>}
                      {item.recentRedeemers.length > 0 && (
                        <span className="text-slate-500">
                          {t('Đã nhập:', 'Used by:')} {item.recentRedeemers.map(r => `@${r.username}`).join(', ')}
                        </span>
                      )}
                      <div className="ml-auto flex items-center gap-1.5">
                        <input type="number" min={1} max={100000} value={eggLimits[item.code] ?? item.maxRedemptions} onChange={e => setEggLimits(v => ({ ...v, [item.code]: Math.max(1, Number(e.target.value) || 1) }))} className="w-16 rounded-[2px] border border-slate-400 bg-white px-1.5 py-0.5 text-xs font-mono-tech" />
                        <button type="button" disabled={busy} onClick={() => void saveEasterCodeLimit(item.code, eggLimits[item.code] ?? item.maxRedemptions)} className="border border-slate-400 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{t('Lưu lượt', 'Save')}</button>
                        <button type="button" disabled={busy} onClick={() => void toggleEasterCode(item.code, !item.active)} className="border border-slate-400 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{item.active ? t('Tắt', 'Disable') : t('Bật', 'Enable')}</button>
                      </div>
                    </div>
                  </div>
                );
              }) : <p className="text-xs text-slate-500">{t('Chưa có mã Easter Egg nào. Hãy tạo mã đầu tiên phía trên!', 'No Easter Egg codes yet. Create one above!')}</p>}
            </div>
          </section>
          <section className="border border-slate-300 border-t-2 border-t-[#111827] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Users className="text-[#2563EB]" size={17} /><h3 className="text-sm font-extrabold">{t('Tài khoản NOTRI đang hoạt động', 'Active NOTRI accounts')}</h3></div>
              <span className="border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">{data.members.length}</span></div>
            <div className="max-h-[36dvh] space-y-2 overflow-y-auto pr-1">{data.members.length ? data.members.map(member => <div key={member.id} className="flex flex-wrap items-center gap-2 border border-slate-200 px-3 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{member.displayName} <span className="font-medium text-slate-500">@{member.username}</span></p><p className="text-[11px] text-slate-500">{t('Hết hạn', 'Expires')} {new Date(member.expiresAt).toLocaleDateString(isEn ? 'en-GB' : 'vi-VN')}</p></div>
              <span className={'border px-2 py-1 text-[10px] font-extrabold ' + (member.tier === 'notri_pro' ? 'border-amber-600 bg-amber-50 text-amber-900' : 'border-blue-500 bg-blue-50 text-blue-800')}>{member.tier === 'notri_pro' ? 'NOTRI PRO' : 'NOTRI'}</span>
              <button type="button" disabled={busy} onClick={() => void revoke(member)} title={t('Gỡ quyền hội viên', 'Revoke membership')} className="inline-flex h-8 items-center gap-1 border border-rose-300 bg-white px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><UserMinus size={14} />{t('Gỡ quyền', 'Revoke')}</button>
            </div>) : <p className="py-3 text-center text-xs text-slate-500">{t('Chưa có hội viên đang hoạt động.', 'No active members.')}</p>}</div>
          </section>
        </>}
      </div>
    </NotriPanel>
  </div>;
}

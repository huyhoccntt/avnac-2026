import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Mail, Plus, RefreshCw, ShieldCheck, Ticket, UserMinus, Users, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  createNotriAdminCoupon, disconnectNotriGmail, getNotriAdminOverview, getNotriGmailOAuthUrl,
  revokeNotriMembership, reviewNotriGmailReceipt,
  setNotriAdminCouponActive, setNotriAdminCouponMax, type NotriAdminOverview,
} from '../services/accountAuth';
import { NotriPanel } from './NotriCheckout';

export function NotriAdminModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isEn, t } = useLanguage();
  const [data, setData] = useState<NotriAdminOverview | null>(null);
  const [code, setCode] = useState('');
  const [newLimit, setNewLimit] = useState(10);
  const [couponLimits, setCouponLimits] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const reload = useCallback(async () => {
    try {
      setError('');
      setData(await getNotriAdminOverview());
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Không tải được dữ liệu quản trị.', 'Could not load admin data.'));
    }
  }, [t]);
  useEffect(() => { if (open) void reload(); }, [open, reload, refreshKey]);
  if (!open) return null;

  const createCoupon = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try { await createNotriAdminCoupon(code, newLimit); setCode(''); setRefreshKey(v => v + 1); }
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
    setBusy(true); setError('');
    try { await disconnectNotriGmail(); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không ngắt được Gmail.', 'Could not disconnect Gmail.')); }
    finally { setBusy(false); }
  };
  const reviewGmailReceipt = async (row: NonNullable<NotriAdminOverview['gmailReceipts']>[number], approve: boolean) => {
    if (approve && !window.confirm(t(
      `Bạn đã xác nhận tiền vào VCB Digibank cho @${row.username}, số tiền ${row.amount.toLocaleString('vi-VN')} ₫, đơn ${row.orderCode}?`,
      `Have you verified this deposit in VCB Digibank for @${row.username}, ${row.amount.toLocaleString('en-US')} VND, order ${row.orderCode}?`,
    ))) return;
    setBusy(true); setError('');
    try { await reviewNotriGmailReceipt(row.messageId, approve); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không xử lý được biên lai.', 'Could not process receipt.')); }
    finally { setBusy(false); }
  };
  const revoke = async (member: NotriAdminOverview['members'][number]) => {
    const yes = window.confirm(t(`Gỡ quyền NÔTRI của ${member.displayName} (@${member.username})?`, `Remove NÔTRI from ${member.displayName} (@${member.username})?`));
    if (!yes) return;
    setBusy(true); setError('');
    try { await revokeNotriMembership(member.id); setRefreshKey(v => v + 1); }
    catch (e) { setError(e instanceof Error ? e.message : t('Không gỡ được quyền hội viên.', 'Could not revoke membership.')); }
    finally { setBusy(false); }
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="notri-admin-title" className="fixed inset-0 z-[9800] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm">
    <NotriPanel title={t('Quản lý NÔTRI', 'NÔTRI management')} titleId="notri-admin-title" wide onClose={onClose}>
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
              <div className="flex min-w-0 items-center gap-2"><Mail className="shrink-0 text-[#2563EB]" size={17} /><div><h3 className="text-sm font-extrabold">{t('Biên lai VCB qua Gmail', 'VCB receipts through Gmail')}</h3>
                <p className="text-[11px] text-slate-500">{t('Quét mỗi phút · chỉ đọc · tự cấp khi mọi thông tin khớp', 'Checks every minute · read-only · activates when all details match')}</p></div></div>
              {data.gmail?.connected ? <span className="border border-emerald-600 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">{t('Đã kết nối', 'Connected')}</span>
                : <span className="border border-amber-500 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900">{t('Chưa kết nối', 'Not connected')}</span>}
            </div>
            {!data.gmail?.configured ? <p className="border border-amber-300 border-l-2 border-l-amber-500 bg-amber-50 p-3 text-xs text-amber-900">{t(
              'Cần cấu hình Gmail OAuth Client ID, Client Secret, Redirect URI và khóa mã hóa token trên máy chủ trước khi kết nối.',
              'Configure Gmail OAuth Client ID, Client Secret, Redirect URI, and the token encryption key on the server before connecting.',
            )}</p> : data.gmail.connected ? <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0"><strong className="break-all">{data.gmail.email}</strong><p className="text-slate-500">{data.gmail.lastCheckedAt ? t('Kiểm tra gần nhất ', 'Last checked ') + new Date(data.gmail.lastCheckedAt).toLocaleString(isEn ? 'en-GB' : 'vi-VN') : t('Đang chờ lần quét đầu tiên.', 'Waiting for the first poll.')}
                {data.gmail.state === 'reauth' && <span className="ml-1 font-bold text-amber-700">· {t('Cần kết nối lại', 'Reconnect required')}</span>}
                {data.gmail.state === 'needs-payment-config' && <span className="ml-1 font-bold text-amber-700">· {t('Thanh toán NÔTRI chưa bật hoặc thiếu cấu hình VCB', 'NÔTRI payments are disabled or VCB is incomplete')}</span>}
                {data.gmail.state === 'error' && <span className="ml-1 font-bold text-rose-700">· {t('Lỗi khi quét thư', 'Mailbox poll error')}</span>}</p></div>
              <button type="button" disabled={busy} onClick={() => void disconnectGmail()} className="border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{t('Ngắt kết nối', 'Disconnect')}</button>
            </div> : <button type="button" disabled={busy} onClick={() => void connectGmail()} className="min-h-9 border border-[#1D4ED8] bg-[#2563EB] px-3 text-xs font-bold text-white disabled:opacity-50">{t('Kết nối Google chỉ đọc', 'Connect Google read-only')}</button>}
            {!!data.gmailReceipts?.length && <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-extrabold">{t('Biên lai chờ kiểm tra', 'Receipts pending review')}</h4><span className="border border-blue-300 bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800">{data.gmailReceipts.length}</span></div>
              {data.gmailReceipts.map(row => {
                const amountMatches = row.amount === row.expectedAmount;
                return <article key={row.messageId} className="space-y-3 border border-slate-200 border-l-2 border-l-[#FACC15] bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong>{row.subject || t('Biên lai Vietcombank', 'Vietcombank receipt')}</strong><p className="break-all text-slate-500">{row.sender} · {new Date(row.bookedAt).toLocaleString(isEn ? 'en-GB' : 'vi-VN')}</p></div>
                    <span className={'border px-2 py-1 text-[10px] font-bold ' + (amountMatches ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-rose-500 bg-rose-50 text-rose-800')}>{amountMatches ? t('Số tiền khớp', 'Amount matches') : t('Sai số tiền', 'Amount mismatch')}</span></div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><p><span className="block text-slate-500">{t('Số tiền biên lai', 'Receipt amount')}</span><strong>{row.amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} ₫</strong></p>
                    <p><span className="block text-slate-500">{t('Mã giao dịch', 'Transaction reference')}</span><strong className="break-all">{row.transactionId}</strong></p>
                    <p><span className="block text-slate-500">{t('Đơn / tài khoản', 'Order / account')}</span><strong>{row.orderCode} · @{row.username}</strong></p>
                    <p><span className="block text-slate-500">{t('Tài khoản nhận', 'Receiving account')}</span><strong className="text-emerald-700">{t('Đã khớp tài khoản Anva', 'Matches Anva account')}</strong></p>
                    <p><span className="block text-slate-500">{t('Gói', 'Plan')}</span><strong>{row.tier === 'notri_pro' ? 'NÔTRI PRO · 1 năm' : 'NÔTRI · 30 ngày'}</strong></p>
                    <p><span className="block text-slate-500">{t('Xác thực thư', 'Mail authentication')}</span><strong>{row.authPass ? t('DKIM và SPF đạt', 'DKIM and SPF pass') : t('Chưa xác thực đủ', 'Not fully authenticated')}</strong></p>
                  </div>
                  <p className="break-all border border-slate-200 bg-white px-2 py-1.5"><span className="font-semibold text-slate-500">{t('Nội dung chuyển khoản ', 'Transfer description ')}</span>{row.description}</p>
                  <p className="flex gap-2 border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950"><AlertTriangle className="shrink-0" size={14} />{t('Email là tín hiệu đối chiếu. Hãy kiểm tra tiền đã vào VCB Digibank trước khi duyệt.', 'Treat email as a lead. Verify the deposit in VCB Digibank before approval.')}</p>
                  <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !amountMatches} onClick={() => void reviewGmailReceipt(row, true)} className="border border-[#1D4ED8] bg-[#2563EB] px-3 py-2 font-bold text-white disabled:opacity-40">{t('Duyệt và cấp NÔTRI', 'Approve and grant NÔTRI')}</button>
                    <button type="button" disabled={busy} onClick={() => void reviewGmailReceipt(row, false)} className="border border-slate-400 bg-white px-3 py-2 font-bold text-slate-700 disabled:opacity-50">{t('Bỏ qua', 'Dismiss')}</button></div>
                </article>;
              })}
            </div>}
          </section>
          <section className="border border-slate-300 border-t-2 border-t-[#2563EB] bg-white p-4">
            <div className="mb-3 flex items-center gap-2"><Ticket className="text-[#2563EB]" size={17} /><h3 className="text-sm font-extrabold">{t('Mã giảm giá', 'Coupon codes')}</h3></div>
            <form onSubmit={createCoupon} className="mb-3 flex flex-wrap gap-2">
              <input value={code} onChange={e => setCode(e.target.value)} maxLength={32} placeholder={t('Tên mã mới', 'New coupon code')} aria-label={t('Tên mã giảm giá mới', 'New coupon code')} className="min-w-[140px] flex-1 border border-slate-400 px-3 text-sm font-mono outline-none focus:border-[#2563EB]" />
              <label className="flex items-center gap-1 text-[11px] font-semibold">{t('Lượt', 'Slots')}<input type="number" min={1} max={100000} value={newLimit} onChange={e => setNewLimit(Math.max(1, Number(e.target.value) || 1))} className="w-16 rounded-[2px] border border-slate-400 px-2 text-sm" /></label>
              <button disabled={busy || !code.trim()} className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] border border-[#1D4ED8] bg-[#2563EB] px-3 text-xs font-bold text-white disabled:opacity-50"><Plus size={14} />{t('Tạo mã PRO 1 năm', 'Create 1-year PRO code')}</button>
            </form>
            <div className="space-y-2">{data.coupons.length ? data.coupons.map(coupon => <div key={coupon.code} className="flex flex-wrap items-center gap-2 border border-slate-200 border-l-2 border-l-[#FACC15] bg-slate-50 px-3 py-2.5">
              <code className="min-w-0 flex-1 break-all text-xs font-bold text-slate-800">{coupon.code}</code>
              <span className="text-[11px] text-slate-500">{coupon.redemptionCount} / {coupon.maxRedemptions} {t('lượt', 'uses')}</span>
              <span className={'border px-2 py-1 text-[10px] font-bold ' + (coupon.active ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-400 bg-slate-100 text-slate-600')}>{coupon.active ? t('Đang hoạt động', 'Active') : t('Đã tắt', 'Inactive')}</span>
              <label className="flex items-center gap-1 text-[11px] font-semibold">{t('Tổng lượt', 'Max uses')}<input type="number" min={1} max={100000} value={couponLimits[coupon.code] ?? coupon.maxRedemptions} onChange={e => setCouponLimits(v => ({ ...v, [coupon.code]: Math.max(1, Number(e.target.value) || 1) }))} className="w-16 rounded-[2px] border border-slate-400 px-2 py-1" /></label>
              <button type="button" disabled={busy} onClick={() => void saveCouponLimit(coupon.code, couponLimits[coupon.code] ?? coupon.maxRedemptions)} className="border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{t('Lưu lượt', 'Save limit')}</button>
              <button type="button" disabled={busy} onClick={() => void toggleCoupon(coupon.code, !coupon.active)} className="border border-slate-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-blue-500 disabled:opacity-50">{coupon.active ? t('Tắt mã', 'Deactivate') : t('Bật lại', 'Reactivate')}</button>
            </div>) : <p className="text-xs text-slate-500">{t('Chưa có mã giảm giá.', 'No coupons yet.')}</p>}</div>
          </section>
          <section className="border border-slate-300 border-t-2 border-t-[#111827] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Users className="text-[#2563EB]" size={17} /><h3 className="text-sm font-extrabold">{t('Tài khoản NÔTRI đang hoạt động', 'Active NÔTRI accounts')}</h3></div>
              <span className="border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-800">{data.members.length}</span></div>
            <div className="max-h-[36dvh] space-y-2 overflow-y-auto pr-1">{data.members.length ? data.members.map(member => <div key={member.id} className="flex flex-wrap items-center gap-2 border border-slate-200 px-3 py-2.5">
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{member.displayName} <span className="font-medium text-slate-500">@{member.username}</span></p><p className="text-[11px] text-slate-500">{t('Hết hạn', 'Expires')} {new Date(member.expiresAt).toLocaleDateString(isEn ? 'en-GB' : 'vi-VN')}</p></div>
              <span className={'border px-2 py-1 text-[10px] font-extrabold ' + (member.tier === 'notri_pro' ? 'border-amber-600 bg-amber-50 text-amber-900' : 'border-blue-500 bg-blue-50 text-blue-800')}>{member.tier === 'notri_pro' ? 'NÔTRI PRO' : 'NÔTRI'}</span>
              <button type="button" disabled={busy} onClick={() => void revoke(member)} title={t('Gỡ quyền hội viên', 'Revoke membership')} className="inline-flex h-8 items-center gap-1 border border-rose-300 bg-white px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><UserMinus size={14} />{t('Gỡ quyền', 'Revoke')}</button>
            </div>) : <p className="py-3 text-center text-xs text-slate-500">{t('Chưa có hội viên đang hoạt động.', 'No active members.')}</p>}</div>
          </section>
        </>}
      </div>
    </NotriPanel>
  </div>;
}

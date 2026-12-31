import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Crown, TicketCheck, Zap } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { redeemNotriCoupon } from '../services/accountAuth';
import { NOTRI_DAYS, NOTRI_PRICE_VND, NOTRI_PRO_PRICE_VND, type NotriPlan } from '../types/notriPayment';
import { NotriCheckout, NotriPanel } from './NotriCheckout';

interface NotriUpgradeModalProps {
  open: boolean;
  accountId?: string;
  onLogin: () => void;
  onPaid: (until: string, tier: NotriPlan) => void;
  reasonMessage?: string | null;
  onClose: () => void;
}

type SelectedPlan = NotriPlan | null;

const NOTRI_PERKS_VI = [
  'Tên gradient động, tự chọn màu',
  'Đổi avatar không giới hạn',
  'Thêm nhạc phòng YouTube & Spotify',
  'Đăng ảnh lên bảng không giới hạn',
  'Mở khóa Kết giới (Barrier)',
  'Trọng số vote NÔTRI ×2',
];
const NOTRI_PERKS_EN = [
  'Animated name gradient with custom colors', 'Unlimited avatar changes',
  'Room music from YouTube & Spotify', 'Unlimited daily board images',
  'Unlock Barrier tool', 'NÔTRI vote weight ×2',
];
const NOTRI_PRO_PERKS_VI = [
  'Toàn bộ đặc quyền NÔTRI',
  'Trọng số vote PRO ×3, hơn NÔTRI 1 điểm',
  'Chọn font riêng cho tên hiển thị',
  'Huy hiệu NÔTRI PRO trên hồ sơ',
  'Dùng lớp bảo vệ ảnh hiện có của bảng, hạn chế lưu trực tiếp',
  'Thời hạn 1 năm, nhận thông báo khi kích hoạt',
];
const NOTRI_PRO_PERKS_EN = [
  'Every NÔTRI benefit included',
  'PRO vote weight ×3, one point above NÔTRI',
  'Choose a custom font for your display name',
  'NÔTRI PRO badge on your profile',
  'Protected image rendering to deter direct saving',
  'One-year term and an activation notification',
];

export const NotriUpgradeModal: React.FC<NotriUpgradeModalProps> = ({
  open, accountId, onLogin, onPaid, reasonMessage, onClose,
}) => {
  const { isEn, t } = useLanguage();
  const [plan, setPlan] = useState<SelectedPlan>(null);
  useEffect(() => {
    if (!open) {
      setPlan(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const plans = [
    { id: 'notri' as const, name: 'NÔTRI', price: `${NOTRI_PRICE_VND.toLocaleString('vi-VN')}đ`, period: `${NOTRI_DAYS} ${t('ngày', 'days')}`, perks: isEn ? NOTRI_PERKS_EN : NOTRI_PERKS_VI },
    { id: 'notri_pro' as const, name: 'NÔTRI PRO', price: `${NOTRI_PRO_PRICE_VND.toLocaleString('vi-VN')}đ`, period: t('1 năm', '1 year'), perks: isEn ? NOTRI_PRO_PERKS_EN : NOTRI_PRO_PERKS_VI },
  ];

  return <div data-testid="notri-upgrade-modal" role="dialog" aria-modal="true" aria-labelledby="notri-upgrade-title"
    className="fixed inset-0 z-[9750] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-[3px]">
    <NotriPanel title={plan ? t('Thanh toán', 'Checkout') : t('Đặc quyền NÔTRI', 'NÔTRI Membership')}
      wide={!plan} onClose={onClose}>
      {plan === 'notri_pro' && accountId ? (
        <ProCheckout key={accountId} onPaid={onPaid} onClose={onClose} onLogin={onLogin} onBack={() => setPlan(null)} />
      ) : plan ? (
        <NotriCheckout key={`${accountId ?? 'guest'}-${plan}`} signedIn={Boolean(accountId)} plan={plan}
          onBack={() => setPlan(null)} onLogin={onLogin} onClose={onClose} onPaid={onPaid} />
      ) : (
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">
          {reasonMessage && <p data-testid="notri-upgrade-reason" className="mb-4 border border-blue-300 bg-blue-50 p-3 text-sm text-blue-800">{reasonMessage}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {plans.map(({ id, name, price, period, perks }) => {
              const pro = id === 'notri_pro';
              return <section key={id} data-testid={id.replace('_', '-') + '-plan-card'}
                className={'relative flex flex-col border-2 p-4 sm:p-5 ' + (pro
                  ? 'border-[#2563EB] bg-gradient-to-br from-white via-blue-50/60 to-amber-50/70 shadow-[4px_4px_0_#FACC15]'
                  : 'border-slate-300 bg-blue-50/50')}>
                {pro && <span className="absolute -top-3 right-4 border-2 border-[#2563EB] bg-white px-2.5 py-1 text-[10px] font-black tracking-[0.13em] text-[#1D4ED8] shadow-[2px_2px_0_#FACC15]">
                  BEST VALUE
                </span>}
                <div className="flex items-center gap-2">
                  {pro ? <Crown size={18} className="text-amber-600" /> : <Zap size={17} className="fill-blue-600 text-blue-600" />}
                  <h3 className="flex-1 text-sm font-extrabold">{name}</h3>
                  {pro && <span className="border border-[#FACC15] bg-[#2563EB] px-2 py-1 text-xs font-bold text-white">{t('1 NĂM', '1 YEAR')}</span>}
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-2">
                  <span data-testid={id.replace('_', '-') + '-price-current'} className="text-2xl font-extrabold tracking-tight">{price}</span>
                  <span className="text-xs text-slate-600">/ {period}</span>
                </div>
                <ul className="my-5 flex-1 space-y-2">
                  {perks.map(perk => <li key={perk} className="flex items-start gap-2 text-[13px] text-slate-700">
                    <Check size={15} className="mt-0.5 shrink-0 text-blue-600" />{perk}
                  </li>)}
                </ul>
                <button type="button" data-testid={'buy-' + id.replace('_', '-') + '-btn'} onClick={() => setPlan(id)}
                  className={'min-h-10 cursor-pointer border border-[#1D4ED8] text-sm font-semibold ' + (pro
                    ? 'bg-[#2563EB] text-white shadow-[2px_2px_0_#FACC15] hover:bg-blue-700' : 'bg-[#2563EB] text-white hover:bg-blue-700')}>
                  {pro ? t('Chọn PRO · 1 năm', 'Choose PRO · 1 year') : t('Chọn NÔTRI · 30 ngày', 'Choose NÔTRI · 30 days')}
                </button>
              </section>;
            })}
          </div>
          <p className="mt-3 text-center text-[11px] leading-4 text-slate-500">
            {t('Lưu ý: lớp bảo vệ ảnh hạn chế thao tác lưu trực tiếp trong giao diện, không thể ngăn chụp màn hình.', 'Note: image protection deters direct saving in the interface and cannot prevent screenshots.')}
          </p>
        </div>
      )}
    </NotriPanel>
  </div>;
};

function ProCheckout({ onPaid, onClose, onBack, onLogin }: Pick<NotriUpgradeModalProps, 'onPaid' | 'onClose' | 'onLogin'> & { onBack: () => void }) {
  const { t } = useLanguage();
  const [step, setStep] = useState<'summary' | 'qr' | 'activated'>('summary');
  const price = NOTRI_PRO_PRICE_VND.toLocaleString('vi-VN') + 'đ';
  const activated = step === 'activated';
  const [coupon, setCoupon] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();
    setCouponError('');
    if (couponBusy || !coupon.trim()) return;
    setCouponBusy(true);
    try {
      const result = await redeemNotriCoupon(coupon.trim());
      onPaid(result.validUntil, result.tier);
      setCoupon('');
      setStep('activated');
    } catch (error) {
      setCouponError(error instanceof Error ? error.message : t('Không thể kiểm tra mã.', 'Could not check the code.'));
    } finally {
      setCouponBusy(false);
    }
  };


  if (step === 'qr') return <NotriCheckout signedIn plan="notri_pro" onPaid={onPaid}
    onBack={() => setStep('summary')} onClose={onClose} onLogin={onLogin} />;

  return <div className="space-y-4 px-4 pb-5 sm:px-6">
    <div className="flex items-center gap-2 border-l-4 border-blue-600 bg-blue-50 p-3 font-bold">
      <Crown size={18} className="text-amber-600" /> NÔTRI PRO · {t('1 năm', '1 year')}
      <span className="ml-auto">{price}</span>
    </div>
      {!activated && <form onSubmit={redeem} className="mb-3 border border-blue-300 bg-white/90 p-3">
        <label htmlFor="notri-pro-coupon" className="mb-1.5 block text-xs font-bold text-slate-700">{t('Mã ưu đãi PRO', 'PRO coupon code')}</label>
        <div className="flex gap-2">
          <input id="notri-pro-coupon" value={coupon} autoComplete="off" disabled={couponBusy} onChange={e => { setCoupon(e.target.value); setCouponError(''); }} maxLength={32}
            className="min-w-0 flex-1 border border-slate-400 px-2.5 text-xs font-mono outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100" />
          <button type="submit" disabled={couponBusy || !coupon.trim()} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 border border-[#FACC15] bg-[#111827] px-3 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50">
            <TicketCheck size={14} />{couponBusy ? t('Đang kiểm tra…', 'Checking…') : t('Dùng mã', 'Apply')}
          </button>
        </div>
        {couponError && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{couponError}</p>}
        </form>}

    <div aria-live="polite">
      {activated && <div className="mb-2 flex justify-between text-sm text-emerald-700">
        {t('Giảm giá', 'Discount')}<span>−{price}</span>
      </div>}
      <div className="flex justify-between border-t border-slate-200 pt-3 font-bold">
        {t('Tổng thanh toán', 'Total')}<span>{activated ? '0đ' : price}</span>
      </div>
      {activated && <p className="mt-3 text-sm text-emerald-700">{t('Đã kích hoạt NÔTRI PRO 1 năm. Bạn không cần chuyển khoản.', 'Your annual PRO plan is active. No transfer needed.')}</p>}
    </div>
    <div className="flex flex-wrap justify-end gap-2 text-sm font-bold">
      {!activated && <button disabled={couponBusy} onClick={onBack} className="flex items-center gap-1 border border-slate-300 px-3 py-2"><ArrowLeft size={15}/>{t('Quay lại','Back')}</button>}
      <button disabled={couponBusy} onClick={activated ? onClose : () => setStep('qr')}
        className="border border-blue-800 bg-blue-600 px-4 py-2 text-white shadow-[2px_2px_0_#FACC15] disabled:opacity-50">
        {activated ? t('Hoàn tất','Done') : t('Thanh toán bằng mã QR','Pay by QR code')}
      </button>
    </div>
  </div>;
}

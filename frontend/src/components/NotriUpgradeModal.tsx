import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Crown, TicketCheck } from 'lucide-react';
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
  'Tăng tốc độ nhận EXP ×1.5',
  'Tên gradient động & màu nền bong bóng chat tùy chỉnh',
  'Đổi avatar không giới hạn thời gian chờ',
  'Thêm nhạc phòng YouTube, Spotify & SoundCloud',
  'Đăng 50 ảnh / 5 giờ ở Public (phòng riêng không giới hạn)',
  'Trọng số vote NOTRI ×2',
];
const NOTRI_PERKS_EN = [
  '×1.5 EXP boost',
  'Animated name gradient & custom chat bubble background',
  'Unlimited avatar changes with no cooldown',
  'Room music from YouTube, Spotify & SoundCloud',
  'Upload 50 images / 5h in Public rooms (unlimited in Private rooms)',
  'NOTRI vote weight ×2',
];
const NOTRI_PRO_PERKS_VI = [
  'Toàn bộ đặc quyền NOTRI',
  'Tăng tốc độ nhận EXP ×2',
  'Đăng 100 ảnh / 5 giờ ở Public (phòng riêng không giới hạn)',
  'Trọng số vote PRO ×3, hơn NOTRI 1 điểm',
  'Chọn kiểu chữ riêng cho tên hiển thị',
  'Huy hiệu NOTRI PRO trên hồ sơ · Thời hạn 1 năm',
];
const NOTRI_PRO_PERKS_EN = [
  'Every NOTRI benefit included',
  '×2 EXP boost',
  'Upload 100 images / 5h in Public rooms (unlimited in Private rooms)',
  'PRO vote weight ×3, one point above NOTRI',
  'Choose a custom font for your display name',
  'NOTRI PRO profile badge · One-year term',
];

const NotriFlameEmblem: React.FC<{ className?: string }> = ({ className = 'h-4 w-5' }) => (
  <svg viewBox="0 0 26 20" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
    <path d="M1.4 6.2H9.6L8.4 8.2H2.7L1.4 6.2Z" fill="#111827" />
    <path d="M3.1 9.8H9.2L8.5 11.7H4.3L3.1 9.8Z" fill="#2563EB" />
    <path d="M5.2 13.3H9.7L9.3 15H6.3L5.2 13.3Z" fill="#111827" />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M16.2 1.6C17.4 3.5 19.8 5.2 21.1 7.6C22.4 10.0 22.1 13.4 20.1 15.8C18.3 17.9 15.2 18.8 12.6 17.6C10.0 16.4 8.8 13.6 9.5 10.7C10.0 8.5 11.5 6.8 13.0 5.5C12.7 7.0 13.4 7.8 14.2 7.2C15.4 6.2 15.9 4.0 16.2 1.6ZM15.5 8.1L16.5 10.8L19.1 11.8L16.5 12.8L15.5 15.5L14.5 12.8L11.9 11.8L14.5 10.8L15.5 8.1Z"
      fill="#111827"
    />
    <path
      d="M22.7 2.0L23.3 3.7L25.0 4.3L23.3 4.9L22.7 6.6L22.1 4.9L20.4 4.3L22.1 3.7L22.7 2.0Z"
      fill="#2563EB"
    />
    <circle cx="15.5" cy="11.8" r="1.15" fill="#FACC15" />
  </svg>
);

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

  const monthlyProVnd = Math.round(NOTRI_PRO_PRICE_VND / 12);
  const savePct = Math.round((1 - NOTRI_PRO_PRICE_VND / (NOTRI_PRICE_VND * 12)) * 100);

  const plans = [
    {
      id: 'notri' as const,
      tierCode: 'TIER 01 // STANDARD',
      name: 'NOTRI',
      price: `${NOTRI_PRICE_VND.toLocaleString('vi-VN')}đ`,
      period: `${NOTRI_DAYS} ${t('ngày', 'days')}`,
      subNote: t('Thanh toán 1 lần · Không tự gia hạn', 'One-time · No auto-renewal'),
      specs: [
        { label: 'EXP', value: '×1.5' },
        { label: t('ẢNH / 5H', 'IMG / 5H'), value: '50' },
        { label: 'VOTE', value: '×2' },
      ],
      perks: isEn ? NOTRI_PERKS_EN : NOTRI_PERKS_VI,
    },
    {
      id: 'notri_pro' as const,
      tierCode: 'TIER 02 // ANNUAL PRO',
      name: 'NOTRI PRO',
      price: `${NOTRI_PRO_PRICE_VND.toLocaleString('vi-VN')}đ`,
      period: t('1 năm', '1 year'),
      subNote: t(
        `Chỉ ~${monthlyProVnd.toLocaleString('vi-VN')}đ / tháng · Tiết kiệm ${savePct}%`,
        `Only ~${monthlyProVnd.toLocaleString('vi-VN')}đ / mo · Save ${savePct}%`
      ),
      specs: [
        { label: 'EXP', value: '×2.0' },
        { label: t('ẢNH / 5H', 'IMG / 5H'), value: '100' },
        { label: 'VOTE', value: '×3' },
      ],
      perks: isEn ? NOTRI_PRO_PERKS_EN : NOTRI_PRO_PERKS_VI,
    },
  ];

  return (
    <div
      data-testid="notri-upgrade-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notri-upgrade-title"
      className="fixed inset-0 z-[9750] flex items-center justify-center bg-slate-950/55 p-3 sm:p-4 backdrop-blur-[3px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <NotriPanel
        title={plan ? t('Thanh toán NOTRI', 'NOTRI Checkout') : t('Chọn gói hội viên NOTRI', 'Choose NOTRI Plan')}
        wide={!plan}
        onClose={onClose}
      >
        {plan && accountId ? (
          <PlanCheckoutSummary
            key={`${accountId}-${plan}`}
            plan={plan}
            onPaid={onPaid}
            onClose={onClose}
            onLogin={onLogin}
            onBack={() => setPlan(null)}
          />
        ) : plan ? (
          <NotriCheckout
            key={`${accountId ?? 'guest'}-${plan}`}
            signedIn={Boolean(accountId)}
            plan={plan}
            onBack={() => setPlan(null)}
            onLogin={onLogin}
            onClose={onClose}
            onPaid={onPaid}
          />
        ) : (
          <div className="bg-[#F8FAFC] px-4 py-5 sm:px-6 sm:py-6">
            {reasonMessage && (
              <div
                data-testid="notri-upgrade-reason"
                className="mb-4 border border-[#93C5FD] bg-[#EFF6FF] px-3.5 py-2.5 text-xs font-medium text-[#1E3A8A] leading-relaxed"
              >
                {reasonMessage}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 items-stretch">
              {plans.map(({ id, tierCode, name, price, period, subNote, specs, perks }) => {
                const pro = id === 'notri_pro';
                return (
                  <section
                    key={id}
                    data-testid={id.replace('_', '-') + '-plan-card'}
                    className={`relative flex flex-col bg-white border transition-colors ${
                      pro
                        ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                        : 'border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {/* Crisp Endfield corner ticks */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-[1px] -left-[1px] h-2.5 w-2.5 border-t-2 border-l-2 ${
                        pro ? 'border-[#2563EB]' : 'border-[#111827]'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -bottom-[1px] -right-[1px] h-2.5 w-2.5 border-b-2 border-r-2 ${
                        pro ? 'border-[#FACC15]' : 'border-slate-400'
                      }`}
                    />

                    {/* Top Card Header Strip */}
                    <div
                      className={`px-4 py-3.5 sm:px-5 border-b ${
                        pro
                          ? 'bg-[#EFF6FF]/80 border-[#BFDBFE]'
                          : 'bg-slate-50/80 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono-tech text-[9.5px] font-bold tracking-[0.18em] uppercase ${
                            pro ? 'text-[#2563EB]' : 'text-slate-500'
                          }`}
                        >
                          {tierCode}
                        </span>
                        {pro ? (
                          <span className="inline-flex items-center gap-1 border border-[#2563EB] bg-[#2563EB] px-2 py-0.5 font-mono-tech text-[9.5px] font-bold tracking-wider text-white">
                            <span className="h-1.5 w-1.5 bg-[#FACC15]" aria-hidden="true" />
                            <span>{t(`TIẾT KIỆM ${savePct}%`, `SAVE ${savePct}%`)}</span>
                          </span>
                        ) : (
                          <span className="border border-slate-300 bg-white px-2 py-0.5 font-mono-tech text-[9.5px] font-bold tracking-wider text-slate-600">
                            {t('30 NGÀY', '30 DAYS')}
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        {pro ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center border border-[#2563EB]/30 bg-white text-[#2563EB]">
                            <Crown size={14} />
                          </span>
                        ) : (
                          <NotriFlameEmblem className="h-[18px] w-[23px]" />
                        )}
                        <h3 className="font-display text-base font-extrabold tracking-tight text-[#111827]">
                          {name}
                        </h3>
                      </div>

                      <div className="mt-3 flex items-baseline gap-1.5">
                        <span
                          data-testid={id.replace('_', '-') + '-price-current'}
                          className="font-numeric text-3xl font-extrabold tracking-tight text-[#111827] tabular-nums"
                        >
                          {price}
                        </span>
                        <span className="font-mono-tech text-xs font-medium text-slate-500">
                          / {period}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-slate-500">{subNote}</p>
                    </div>

                    {/* Key Numeric Telemetry Row */}
                    <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-white">
                      {specs.map((spec) => (
                        <div key={spec.label} className="px-2 py-2 text-center">
                          <span className="block font-mono-tech text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                            {spec.label}
                          </span>
                          <span
                            className={`mt-0.5 block font-mono-tech text-xs font-extrabold tabular-nums ${
                              pro ? 'text-[#2563EB]' : 'text-[#111827]'
                            }`}
                          >
                            {spec.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Perks List + CTA */}
                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <ul className="mb-5 flex-1 space-y-2.5">
                        {perks.map((perk) => (
                          <li key={perk} className="flex items-start gap-2 text-[12.5px] leading-snug text-slate-700">
                            <Check
                              size={14}
                              className={`mt-0.5 shrink-0 ${pro ? 'text-[#2563EB]' : 'text-[#111827]'}`}
                            />
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>

                      <button
                        type="button"
                        data-testid={'buy-' + id.replace('_', '-') + '-btn'}
                        onClick={() => setPlan(id)}
                        className={`relative w-full h-10 px-4 border text-xs font-display font-bold tracking-wide transition-colors cursor-pointer ${
                          pro
                            ? 'border-[#1D4ED8] bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                            : 'border-[#111827] bg-[#111827] text-white hover:bg-[#2563EB] hover:border-[#2563EB]'
                        }`}
                      >
                        {pro && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 bg-[#FACC15]"
                          />
                        )}
                        <span>
                          {pro
                            ? t('Chọn NOTRI PRO · 109.000đ', 'Choose NOTRI PRO · 109,000đ')
                            : t('Chọn NOTRI · 19.000đ', 'Choose NOTRI · 19,000đ')}
                        </span>
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {t(
                  'Phòng riêng tư luôn không giới hạn ảnh cho mọi thành viên.',
                  'Private rooms always allow unlimited images for all members.'
                )}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400">
                QR BANKING // AUTO-VERIFY
              </span>
            </div>
          </div>
        )}
      </NotriPanel>
    </div>
  );
};

function PlanCheckoutSummary({ plan, onPaid, onClose, onBack, onLogin }: Pick<NotriUpgradeModalProps, 'onPaid' | 'onClose' | 'onLogin'> & { plan: NotriPlan; onBack: () => void }) {
  const { t } = useLanguage();
  const isPro = plan === 'notri_pro';
  const [step, setStep] = useState<'summary' | 'qr' | 'activated'>('summary');
  const priceValue = isPro ? NOTRI_PRO_PRICE_VND : NOTRI_PRICE_VND;
  const price = priceValue.toLocaleString('vi-VN') + 'đ';
  const activated = step === 'activated';
  const [coupon, setCoupon] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [activatedInfo, setActivatedInfo] = useState<{ tier: NotriPlan; durationDays?: number } | null>(null);

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();
    setCouponError('');
    if (couponBusy || !coupon.trim()) return;
    setCouponBusy(true);
    try {
      const result = await redeemNotriCoupon(coupon.trim());
      setActivatedInfo({ tier: result.tier, durationDays: result.durationDays });
      onPaid(result.validUntil, result.tier);
      setCoupon('');
      setStep('activated');
    } catch (error) {
      setCouponError(error instanceof Error ? error.message : t('Không thể kiểm tra mã.', 'Could not check the code.'));
    } finally {
      setCouponBusy(false);
    }
  };

  if (step === 'qr') {
    return (
      <NotriCheckout
        signedIn
        plan={plan}
        onPaid={onPaid}
        onBack={() => setStep('summary')}
        onClose={onClose}
        onLogin={onLogin}
      />
    );
  }

  return (
    <div className="space-y-4 bg-[#F8FAFC] p-5 sm:p-6">
      <div className="flex items-center gap-3 border border-[#93C5FD] bg-[#EFF6FF] p-3.5">
        <span className="inline-flex h-8 w-8 items-center justify-center border border-[#2563EB]/30 bg-white text-[#2563EB] shrink-0">
          {isPro ? <Crown size={16} /> : <NotriFlameEmblem className="h-4 w-5" />}
        </span>
        <div className="min-w-0">
          <div className="font-display text-sm font-extrabold text-[#111827]">
            {isPro ? `NOTRI PRO · ${t('1 năm', '1 year')}` : `NOTRI · ${NOTRI_DAYS} ${t('ngày', 'days')}`}
          </div>
          <div className="font-mono-tech text-[10.5px] text-slate-500">
            {isPro ? `EXP ×2 · 100 ${t('ảnh/5h', 'img/5h')} · VOTE ×3` : `EXP ×1.5 · 50 ${t('ảnh/5h', 'img/5h')} · VOTE ×2`}
          </div>
        </div>
        <span className="ml-auto font-numeric text-xl font-extrabold text-[#111827] tabular-nums">
          {price}
        </span>
      </div>

      {!activated && (
        <form onSubmit={redeem} className="border border-slate-200 bg-white p-3.5">
          <label htmlFor="notri-plan-coupon" className="mb-1.5 block text-xs font-bold text-[#111827]">
            {t('Mã ưu đãi (nếu có)', 'Coupon code (optional)')}
          </label>
          <div className="flex gap-2">
            <input
              id="notri-plan-coupon"
              value={coupon}
              autoComplete="off"
              disabled={couponBusy}
              onChange={(e) => {
                setCoupon(e.target.value);
                setCouponError('');
              }}
              maxLength={32}
              placeholder={isPro ? 'ANVA-PRO-...' : 'ANVA-NOTRI-...'}
              className="min-w-0 flex-1 h-9 border border-slate-300 bg-slate-50 px-2.5 text-xs font-mono-tech uppercase outline-none focus:border-[#2563EB] focus:bg-white"
            />
            <button
              type="submit"
              disabled={couponBusy || !coupon.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 border border-[#111827] bg-[#111827] px-3.5 text-xs font-bold text-white hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <TicketCheck size={14} />
              <span>{couponBusy ? t('Đang kiểm tra…', 'Checking…') : t('Áp dụng', 'Apply')}</span>
            </button>
          </div>
          {couponError && (
            <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
              {couponError}
            </p>
          )}
        </form>
      )}

      <div aria-live="polite" className="border border-slate-200 bg-white p-3.5">
        {activated && (
          <div className="mb-2 flex justify-between text-xs font-semibold text-emerald-700">
            <span>{t('Giảm giá', 'Discount')}</span>
            <span className="font-mono-tech tabular-nums">−{price}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-sm font-bold text-[#111827]">
          <span>{t('Tổng thanh toán', 'Total')}</span>
          <span className="font-numeric text-lg font-extrabold tabular-nums">
            {activated ? '0đ' : price}
          </span>
        </div>
        {activated && (
          <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs font-medium text-emerald-700">
            {t(
              `Đã kích hoạt ${activatedInfo?.tier === 'notri_pro' ? 'NOTRI PRO' : 'NOTRI'}${activatedInfo?.durationDays ? ` (${activatedInfo.durationDays} ngày)` : ''}. Bạn không cần chuyển khoản.`,
              `${activatedInfo?.tier === 'notri_pro' ? 'NOTRI PRO' : 'NOTRI'}${activatedInfo?.durationDays ? ` (${activatedInfo.durationDays} days)` : ''} is active. No transfer needed.`
            )}
          </p>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {!activated && (
          <button
            type="button"
            disabled={couponBusy}
            onClick={onBack}
            className="inline-flex h-10 items-center gap-1.5 border border-slate-300 bg-white px-4 text-xs font-bold text-[#111827] hover:border-[#111827] transition-colors cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>{t('Quay lại', 'Back')}</span>
          </button>
        )}
        <button
          type="button"
          disabled={couponBusy}
          onClick={activated ? onClose : () => setStep('qr')}
          className="h-10 border border-[#1D4ED8] bg-[#2563EB] hover:bg-[#1D4ED8] px-5 text-xs font-bold text-white disabled:opacity-50 transition-colors cursor-pointer"
        >
          {activated ? t('Hoàn tất', 'Done') : t('Thanh toán bằng mã QR', 'Pay by QR code')}
        </button>
      </div>
    </div>
  );
}

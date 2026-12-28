import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crown, QrCode, Sparkles, Star, X, Zap } from 'lucide-react';
import { WORLD_CENTER_X, WORLD_CENTER_Y } from '../types/board';
import { assetUrl } from '../utils/assetUrl';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { computeDepthZIndex } from '../utils/worldCollision';

const VIP_NPC_SPRITE = assetUrl('/src/assets/images/femme_soule_coin_chibi_1798201350982.jpg');
const VIP_TIER_STORAGE_KEY = 'ancav_vip_tier_v1';

export type AncavVipTier = 'free' | 'spark' | 'hyper' | 'founder';

interface TierOption {
  id: Exclude<AncavVipTier, 'free'>;
  name: string;
  tagline: string;
  price: string;
  period: string;
  badge?: string;
  accent: string;
  perks: string[];
}

const VIP_TIERS: TierOption[] = [
  {
    id: 'spark',
    name: 'ANCAV Spark',
    tagline: 'Bật sáng phong cách Chibi của bạn',
    price: '29.000đ',
    period: '/ tháng',
    accent: '#2563EB',
    perks: [
      'Khung tên phát sáng & màu thẻ tùy biến',
      'Hiệu ứng dấu chân sao khi di chuyển WASD',
      'Lưu tối đa 15 nhân vật Chibi tự tạo',
      'Mở rộng sức chứa phòng lên 15 thành viên',
    ],
  },
  {
    id: 'hyper',
    name: 'ANCAV Hyper',
    tagline: 'Toàn bộ hào quang & công cụ không giới hạn',
    price: '59.000đ',
    period: '/ tháng',
    badge: 'Phổ biến nhất',
    accent: '#D97706',
    perks: [
      'Mọi quyền lợi của ANCAV Spark',
      'Hào quang Chibi + Thú cưng bé đậu chạy theo sau',
      'Xuất ảnh PNG 4K sắc nét & Lưu Cloud không giới hạn',
      'Room Boost 30 người, đổi nền sàn & đặt mật khẩu phòng',
      'Gemini AI Đồng Hành không giới hạn lượt ghim bảng',
    ],
  },
  {
    id: 'founder',
    name: 'ANCAV Founder',
    tagline: 'Huy hiệu Sáng Lập vàng vĩnh viễn',
    price: '199.000đ',
    period: '/ trọn đời',
    badge: 'Trọn đời',
    accent: '#7C3AED',
    perks: [
      'Trọn bộ quyền lợi ANCAV Hyper vĩnh viễn',
      'Huy hiệu Vương Miện Sáng Lập độc quyền',
      'Đặt NPC tùy chỉnh riêng trong phòng của bạn',
      'Ưu tiên trải nghiệm nhân vật & bản đồ mới sớm nhất',
    ],
  },
];

export const VipShopNpc: React.FC = React.memo(() => {
  const [spriteSrc, setSpriteSrc] = useState(VIP_NPC_SPRITE);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'tiers' | 'qr'>('tiers');
  const [selectedTier, setSelectedTier] = useState<Exclude<AncavVipTier, 'free'>>('hyper');
  const [activeTier, setActiveTier] = useState<AncavVipTier>(() => {
    if (typeof window === 'undefined') return 'free';
    try {
      const saved = window.localStorage.getItem(VIP_TIER_STORAGE_KEY);
      if (saved === 'spark' || saved === 'hyper' || saved === 'founder') return saved;
    } catch {
      // ignore
    }
    return 'free';
  });
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getTransparentSpriteUrl(VIP_NPC_SPRITE).then((url) => {
      if (!cancelled) setSpriteSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  const activateDemoTier = (tier: AncavVipTier) => {
    setActiveTier(tier);
    try {
      window.localStorage.setItem(VIP_TIER_STORAGE_KEY, tier);
    } catch {
      // ignore
    }
    setStatusNotice(
      tier === 'free'
        ? 'Đã chuyển về gói Hành Khách (Miễn phí).'
        : `Đã kích hoạt dùng thử ${tier.toUpperCase()} trên trình duyệt của bạn!`
    );
  };

  const left = WORLD_CENTER_X + 530;
  const top = WORLD_CENTER_Y + 20;
  const depthZ = computeDepthZIndex(top + 95);
  const activeTierObj = VIP_TIERS.find((t) => t.id === selectedTier) ?? VIP_TIERS[1];

  return (
    <>
      <div
        data-testid="npc-vip-shop"
        data-board-interactive="true"
        className="absolute pointer-events-auto select-none flex flex-col items-center"
        style={{ left, top, zIndex: depthZ }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Speech bubble */}
        <div
          className="animate-npc-bubble-float relative mb-1.5 max-w-[205px] rounded-2xl border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-center text-[11px] font-semibold text-amber-950 shadow-md backdrop-blur"
          style={{ animationDelay: '0.4s' }}
        >
          “Mở ANCAV Spark / Hyper — Hào quang Chibi cực chất ✨”
          <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-amber-300 bg-amber-50/95" />
        </div>

        {/* Clickable VIP NPC */}
        <button
          type="button"
          onClick={() => {
            setStatusNotice(null);
            setOpen(true);
          }}
          className="group relative flex flex-col items-center cursor-pointer focus:outline-none"
          title="Mở Cửa Hàng Hào Quang ANCAV (Nạp VIP)"
        >
          <span className="mb-0.5 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5">
            <Crown className="h-3 w-3" />
            <span>Trạm Nạp VIP</span>
          </span>
          <img
            src={spriteSrc}
            alt="NPC Trạm Nạp VIP ANCAV"
            draggable={false}
            style={{ animationDelay: '0.4s' }}
            className="animate-npc-breathe relative z-10 h-24 w-24 object-contain transition-transform duration-200 group-hover:scale-110 drop-shadow-[0_6px_12px_rgba(217,119,6,0.28)]"
          />
          <span className="animate-vip-glow-ring -mt-2 block h-3.5 w-16 rounded-full bg-amber-400/45 blur-[4px]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusNotice(null);
            setOpen(true);
          }}
          className="mt-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 px-3 py-0.5 text-[10px] font-bold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:opacity-95 cursor-pointer"
        >
          ✨ Cửa hàng Hào Quang
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-board-interactive="true"
            role="dialog"
            aria-modal="true"
            aria-label="Cửa Hàng Hào Quang ANCAV"
            className="animate-backdrop-fade fixed inset-0 z-[12000] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setOpen(false);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              className="animate-modal-pop-in w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between bg-[#0F172A] px-6 py-4 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/20 p-1">
                    <img
                      src={spriteSrc}
                      alt="NPC Nạp VIP"
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold">Cửa Hàng Hào Quang ANCAV</h3>
                      {activeTier !== 'free' && (
                        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-slate-950">
                          Đang bật: {activeTier}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Nâng cấp trải nghiệm ANCAV World — Hào quang Chibi, Room Boost &amp; Lưu trữ vô cực
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setOpen(false);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/25 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-2.5">
                <div className="inline-flex rounded-full border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setTab('tiers')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-semibold cursor-pointer ${
                      tab === 'tiers' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Các gói Hào Quang
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('qr')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-semibold cursor-pointer ${
                      tab === 'qr' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Thanh toán VietQR
                  </button>
                </div>

                {activeTier !== 'free' && (
                  <button
                    type="button"
                    onClick={() => activateDemoTier('free')}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Tắt dùng thử
                  </button>
                )}
              </div>

              <div className="p-6">
                {statusNotice && (
                  <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                    ✓ {statusNotice}
                  </div>
                )}

                {tab === 'tiers' ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {VIP_TIERS.map((tier) => {
                      const isCurrent = activeTier === tier.id;
                      return (
                        <div
                          key={tier.id}
                          className={`relative flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                            tier.id === 'hyper'
                              ? 'border-amber-400 bg-amber-50/35 shadow-md'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          {tier.badge && (
                            <span
                              className="absolute -top-2.5 right-4 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs"
                              style={{ backgroundColor: tier.accent }}
                            >
                              {tier.badge}
                            </span>
                          )}

                          <div>
                            <div className="flex items-center gap-1.5">
                              {tier.id === 'spark' ? (
                                <Zap className="h-4 w-4 text-[#2563EB]" />
                              ) : tier.id === 'hyper' ? (
                                <Star className="h-4 w-4 text-amber-500" />
                              ) : (
                                <Crown className="h-4 w-4 text-violet-600" />
                              )}
                              <h4 className="text-sm font-extrabold text-slate-900">{tier.name}</h4>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500">{tier.tagline}</p>

                            <div className="mt-3 flex items-baseline gap-1">
                              <span className="text-2xl font-black text-slate-950">{tier.price}</span>
                              <span className="text-xs text-slate-500">{tier.period}</span>
                            </div>

                            <ul className="mt-4 space-y-2 text-[11.5px] text-slate-700">
                              {tier.perks.map((perk) => (
                                <li key={perk} className="flex items-start gap-2">
                                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  <span>{perk}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="mt-5 space-y-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTier(tier.id);
                                setTab('qr');
                              }}
                              className="w-full rounded-xl py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 cursor-pointer"
                              style={{ backgroundColor: tier.accent }}
                            >
                              Nạp gói {tier.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => activateDemoTier(tier.id)}
                              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {isCurrent ? '✓ Đang dùng thử' : 'Dùng thử miễn phí'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-6 items-center">
                    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-5 text-center">
                      <QrCode className="h-24 w-24 text-slate-800" />
                      <span className="mt-2 text-[11px] font-bold text-amber-900">
                        VietQR · Tự động duyệt
                      </span>
                      <span className="mt-0.5 text-[10px] text-slate-500">
                        Gắn mã QR ngân hàng / SePay của bạn tại đây
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Gói đang chọn
                        </span>
                        <h4 className="text-lg font-extrabold text-slate-900">
                          {activeTierObj.name} · {activeTierObj.price} {activeTierObj.period}
                        </h4>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5 text-slate-700">
                        <div>
                          <span className="font-semibold text-slate-900">Nội dung chuyển khoản:</span>{' '}
                          <code className="rounded bg-white px-2 py-0.5 font-bold text-[#2563EB] border border-slate-200">
                            ANCAV {activeTierObj.id.toUpperCase()}
                          </code>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Khi kết nối cổng VietQR (SePay / PayOS / Casso), hệ thống sẽ tự kích hoạt gói sau 5–10 giây.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => activateDemoTier(activeTierObj.id)}
                          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          ✨ Kích hoạt dùng thử ngay
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab('tiers')}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          ← Chọn gói khác
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
});

VipShopNpc.displayName = 'VipShopNpc';

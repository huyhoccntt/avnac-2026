import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { WORLD_CENTER_X, WORLD_CENTER_Y } from '../types/board';
import { assetUrl } from '../utils/assetUrl';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { computeDepthZIndex } from '../utils/worldCollision';

const HUY_SPRITE_RAW = assetUrl('/npcs/npc-huy-hoshino.jpg');

const GUIDE_ITEMS = [
  {
    title: '1. Di chuyển & Nhân vật Chibi',
    desc: 'Dùng phím WASD / mũi tên hoặc click vào sàn ở chế độ Di chuyển để nhân vật đi bộ. Bấm nút Nhân vật ở thanh dưới để đổi giữa Nian, Dusk, Usagi, Femme Soule, Min và các bé đậu.',
  },
  {
    title: '2. Vẽ Bút Cảm Ứng & Công cụ Thiết kế',
    desc: 'Thanh công cụ bên trái hỗ trợ Bút cảm ứng lực (XP-Pen / Chuột), Tẩy, Chữ (Text), Hình khối, Mũi tên kết nối, Ảnh, và vùng rào cản.',
  },
  {
    title: '3. Phòng học & Trò chuyện trực tiếp',
    desc: 'Mở bảng Phòng để tạo/vào phòng theo mã, sao chép link mời bạn bè, bật Voice Chat hoặc nhắn tin ngay trong khung Chat.',
  },
  {
    title: '4. Lưu trữ Google Drive & Tài khoản',
    desc: 'Đăng nhập tài khoản để đồng bộ hồ sơ, lưu toàn bộ bảng trắng lên Google Drive và mở lại bất cứ lúc nào.',
  },
];

export const HuyNpcStation: React.FC = React.memo(() => {
  const [spriteSrc, setSpriteSrc] = useState<string>(HUY_SPRITE_RAW);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'talk' | 'guide'>('talk');
  const [talkLine, setTalkLine] = useState('nạp víp để mở tất cả các chức năng');

  useEffect(() => {
    let cancelled = false;
    void getTransparentSpriteUrl(HUY_SPRITE_RAW).then((url) => {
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

  const footY = WORLD_CENTER_Y + 85;
  const depthZ = computeDepthZIndex(footY);

  return (
    <>
      <div
        data-testid="npc-huy-hoshino"
        data-board-interactive="true"
        className="absolute pointer-events-auto select-none flex flex-col items-center"
        style={{
          left: WORLD_CENTER_X - 245,
          top: WORLD_CENTER_Y - 12,
          zIndex: depthZ,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Speech bubble */}
        <div className="relative mb-1.5 max-w-[200px] rounded-2xl border border-pink-200 bg-white/95 px-3 py-1.5 text-center text-[11px] font-semibold text-slate-800 shadow-md backdrop-blur">
          “nạp víp để mở tất cả các chức năng”
          <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-pink-200 bg-white/95" />
        </div>

        {/* Clickable Chibi NPC */}
        <button
          type="button"
          onClick={() => {
            setTab('talk');
            setTalkLine('nạp víp để mở tất cả các chức năng');
            setOpen(true);
          }}
          className="group flex flex-col items-center cursor-pointer focus:outline-none"
          title="Nhấn để nói chuyện & xem hướng dẫn từ Huy(Đẹp Gái)"
        >
          <span className="mb-0.5 rounded-full bg-gradient-to-r from-pink-500 to-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
            Huy(Đẹp Gái)
          </span>
          <img
            src={spriteSrc}
            alt="NPC Huy(Đẹp Gái) - Takanashi Hoshino"
            draggable={false}
            className="h-24 w-24 object-contain transition-transform duration-200 group-hover:scale-110 drop-shadow-[0_6px_12px_rgba(15,23,42,0.18)]"
          />
          <span className="-mt-1.5 block h-2.5 w-14 rounded-full bg-slate-900/18 blur-[2px]" />
        </button>

        {/* Quick buttons */}
        <div className="mt-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setTab('talk');
              setTalkLine('nạp víp để mở tất cả các chức năng');
              setOpen(true);
            }}
            className="rounded-full border border-pink-200 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-pink-700 shadow-xs hover:bg-pink-50 cursor-pointer"
          >
            💬 Nói chuyện
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('guide');
              setOpen(true);
            }}
            className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-xs hover:bg-slate-800 cursor-pointer"
          >
            📖 Hướng dẫn
          </button>
        </div>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-board-interactive="true"
            className="fixed inset-0 z-[12000] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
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
              className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-gradient-to-r from-slate-900 via-indigo-900 to-slate-900 px-5 py-4 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 p-1">
                    <img
                      src={spriteSrc}
                      alt="Huy(Đẹp Gái)"
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-pink-300">
                      Trạm Dừng Chân · Takanashi Hoshino (Blue Archive)
                    </p>
                    <h3 className="text-base font-bold">NPC Huy(Đẹp Gái)</h3>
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
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 text-base font-bold text-white hover:bg-white/30 cursor-pointer"
                  aria-label="Đóng"
                >
                  ✕
                </button>
              </div>

              <div className="border-b border-slate-100 bg-slate-50 px-5 py-2.5">
                <div className="inline-flex rounded-full border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setTab('talk')}
                    className={`rounded-full px-4 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      tab === 'talk'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    💬 Nói chuyện
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('guide')}
                    className={`rounded-full px-4 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      tab === 'guide'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📖 Hướng dẫn chi tiết
                  </button>
                </div>
              </div>

              <div className="max-h-[62vh] overflow-y-auto p-5">
                {tab === 'talk' ? (
                  <div className="flex flex-col items-center text-center">
                    <div className="relative mb-3 max-w-md rounded-2xl border border-pink-200 bg-pink-50 px-5 py-3 text-sm font-semibold text-slate-900 shadow-xs">
                      “{talkLine}”
                      <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-pink-200 bg-pink-50" />
                    </div>
                    <img
                      src={spriteSrc}
                      alt="Huy(Đẹp Gái)"
                      className="h-32 w-32 object-contain drop-shadow-md"
                      draggable={false}
                    />
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTab('guide')}
                        className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        📖 Xem hướng dẫn chi tiết
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTalkLine(
                            'nạp víp để mở tất cả các chức năng (đùa thôi, mọi chức năng đều đang mở sẵn cho bạn rồi đó ~)'
                          )
                        }
                        className="rounded-full border border-pink-200 bg-white px-4 py-2 text-xs font-semibold text-pink-700 hover:bg-pink-50 cursor-pointer"
                      >
                        💬 Hỏi thêm
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {GUIDE_ITEMS.map((item) => (
                      <div
                        key={item.title}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="text-xs font-bold text-slate-900">{item.title}</div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                      </div>
                    ))}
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

HuyNpcStation.displayName = 'HuyNpcStation';

import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getTransparentSpriteUrl } from '../../lib/sprite-cutout'

type Props = {
  open: boolean
  initialTab?: 'talk' | 'guide'
  onClose: () => void
}

const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'

const GUIDE_SECTIONS = [
  {
    title: '1. Thế giới 4000×4000, Trạm dừng chân & Nhân vật',
    items: [
      'Di chuyển tự do bằng phím WASD hoặc 4 phím mũi tên (↑ ↓ ← →).',
      'Bật nút 👣 Đi bộ ở góc dưới trái rồi click vào bất kỳ đâu để nhân vật tự đi tới.',
      'Bấm vào tên nhân vật ở góc dưới trái (hoặc ngoài Trang bắt đầu) để chọn trong 8 nhân vật Chibi & đặt tên.',
      'Bấm ❤️ 💡 ❓ 🔥 👋 để nhân vật thả biểu cảm kèm animation riêng.',
    ],
  },
  {
    title: '2. Công cụ Thiết kế & Vector Board',
    items: [
      'Thanh dưới giữa: Thêm Hình khối (Chữ nhật, Tròn, Đa giác, Sao, Đường thẳng, Mũi tên), Chữ (Text) và Ảnh.',
      'Bảng bên trái: Layers (sắp xếp/ẩn/khóa), Uploads (tải ảnh lên), Images & Trends (Sticker 2026 & Unsplash), Icons (Hugeicons).',
      'Vector Board: Mở không gian vẽ vector toàn màn hình với bút Bezier nhiều layer và đặt trực tiếp lên canvas.',
    ],
  },
  {
    title: '3. Mẫu 2026 Trending, Bảng màu & Mã QR',
    items: [
      'New Canvas → Trending 2026 Templates: Tạo nhanh từ 6 mẫu thiết kế xu hướng 2026 (Frutiger Aero, Neon-Noir, Digi-Cute Y2K...).',
      'Apps → 2026 Trend Palettes: Đổi nền gradient/solid và thêm tiêu đề đồng bộ màu chỉ với 1 click.',
      'Apps → QR Code: Tạo mã QR tùy chỉnh màu sắc và chèn thẳng vào thiết kế.',
    ],
  },
  {
    title: '4. Studio NPCs, Comment & Danh sách kiểm tra',
    items: [
      'Click vào các NPC (Aria, Kaito, Mika, Yuna) để nhận xét tự động cho bức tranh.',
      'Khung Trò chuyện & Comment (góc dưới phải) hoặc nút NPCs & Comments (trên header) cho phép bình luận theo từng ảnh/layer.',
      'Tab Lists: Tích hợp Pre-Export Checklist, 2026 Font Pairings và Composition Ideas.',
    ],
  },
  {
    title: '5. Tài khoản, Lưu trữ & Xuất file',
    items: [
      'Tài khoản: Hỗ trợ Đăng nhập / Tạo tài khoản ngay ngoài Trang chủ, Tệp của tôi và Trang bắt đầu.',
      'Lưu tự động: Lưu cục bộ trên IndexedDB và đồng bộ PostgreSQL Cloud (nút Share sao chép link nhanh).',
      'Export: Xuất file độ nét cao dưới dạng PNG, JPG, WebP, PDF (chọn được chữ), ZIP hoặc JSON.',
    ],
  },
]

export default function HuyGuideModal({ open, initialTab = 'talk', onClose }: Props) {
  const [tab, setTab] = useState<'talk' | 'guide'>(initialTab)
  const [spriteSrc, setSpriteSrc] = useState(`${BASE_URL}npcs/npc-huy-hoshino.jpg`)
  const [talkLine, setTalkLine] = useState('nạp víp để mở tất cả các chức năng')

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setTalkLine('nạp víp để mở tất cả các chức năng')
  }, [open, initialTab])

  useEffect(() => {
    let cancelled = false
    void getTransparentSpriteUrl(`${BASE_URL}npcs/npc-huy-hoshino.jpg`).then(url => {
      if (!cancelled) setSpriteSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Trạm dừng chân — Huy(Đẹp Gái)"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-white/40 bg-white/95 shadow-[0_24px_80px_rgba(15,23,42,0.25)] backdrop-blur-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-[#1e293b] via-[#312e81] to-[#1e293b] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 p-1 backdrop-blur">
              <img
                src={spriteSrc}
                alt="Huy(Đẹp Gái)"
                className="h-full w-full animate-chibi-breathe object-contain"
                draggable={false}
              />
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-pink-300">
                Trạm Dừng Chân · Takanashi Hoshino (Blue Archive)
              </p>
              <h2 className="text-lg font-semibold">NPC Huy(Đẹp Gái)</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-sm text-white/85 hover:bg-white/25 hover:text-white"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="border-b border-black/[0.06] bg-neutral-50/80 px-6 py-2.5">
          <div className="inline-flex rounded-full border border-black/[0.08] bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('talk')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                tab === 'talk'
                  ? 'bg-neutral-950 text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              💬 Nói chuyện
            </button>
            <button
              type="button"
              onClick={() => setTab('guide')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                tab === 'guide'
                  ? 'bg-neutral-950 text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              📖 Hướng dẫn chi tiết
            </button>
          </div>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-6">
          {tab === 'talk' ? (
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-4 max-w-md rounded-2xl border border-pink-200 bg-pink-50/80 px-5 py-3.5 text-sm font-semibold text-neutral-900 shadow-sm">
                “{talkLine}”
                <span className="absolute -bottom-2 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-pink-200 bg-pink-50/80" />
              </div>

              <img
                src={spriteSrc}
                alt="Huy(Đẹp Gái)"
                className="h-36 w-36 animate-chibi-idle-daydream object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.14)]"
                draggable={false}
              />

              <p className="mt-2 text-xs text-neutral-500">
                Uwaa~ Chào mừng tới Trạm dừng chân 4000×4000 của Avnac World!
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setTab('guide')}
                  className="rounded-full bg-neutral-950 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800"
                >
                  📖 Xem hướng dẫn chi tiết các chức năng
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTalkLine(
                      'nạp víp để mở tất cả các chức năng (đùa thôi, hầu hết tính năng đã mở sẵn cho bạn rồi đó ~)',
                    )
                  }
                  className="rounded-full border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                >
                  Hỏi lại Huy(Đẹp Gái)
                </button>
                <Link
                  to="/sponsor"
                  onClick={onClose}
                  className="rounded-full border border-pink-300 bg-pink-50 px-4 py-2 text-xs font-semibold text-pink-700 no-underline hover:bg-pink-100"
                >
                  ✨ Ủng hộ / VIP
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900">
                <strong>Huy(Đẹp Gái):</strong> Dưới đây là hướng dẫn chi tiết toàn bộ chức năng
                đang có trong <strong>Avnac 2026</strong> tại Trạm dừng chân 4000×4000.
              </div>
              {GUIDE_SECTIONS.map(section => (
                <div
                  key={section.title}
                  className="rounded-2xl border border-black/[0.07] bg-neutral-50/70 p-4"
                >
                  <h3 className="text-sm font-semibold text-neutral-900">{section.title}</h3>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-neutral-600">
                    {section.items.map(item => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

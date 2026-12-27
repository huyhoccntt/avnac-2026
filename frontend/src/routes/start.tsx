import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import AccountStudioControls from '../components/account-studio-controls'
import NewCanvasDialog from '../components/new-canvas-dialog'
import ChibiSelectorModal from '../components/scene-editor/chibi-selector-modal'
import HuyGuideModal from '../components/scene-editor/huy-guide-modal'
import { getAllPlayableChibis, type PlayableChibi } from '../data/playable-chibis'
import { TRENDING_TEMPLATES, type TrendingTemplate } from '../data/trending-templates'
import {
  STORAGE_CHIBI_ID,
  STORAGE_PLAYER_NAME,
  subscribeAuthUser,
} from '../lib/avnac-auth'
import {
  type AvnacEditorIdbListItem,
  idbListDocuments,
  idbPutDocument,
} from '../lib/avnac-editor-idb'
import { createEmptyAvnacDocument } from '../lib/avnac-scene'
import { getTransparentSpriteUrl } from '../lib/sprite-cutout'

export const Route = createFileRoute('/start')({
  component: StartPage,
})

function CutoutChibi({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [resolved, setResolved] = useState(src)
  useEffect(() => {
    let cancelled = false
    void getTransparentSpriteUrl(src).then(url => {
      if (!cancelled) setResolved(url)
    })
    return () => {
      cancelled = true
    }
  }, [src])
  return <img src={resolved} alt={alt} draggable={false} className={className} />
}

function StartPage() {
  const navigate = Route.useNavigate()
  const [newCanvasOpen, setNewCanvasOpen] = useState(false)
  const [chibiOpen, setChibiOpen] = useState(false)
  const [chibiTab, setChibiTab] = useState<'select' | 'create'>('select')
  const [huyOpen, setHuyOpen] = useState(false)
  const [huyTab, setHuyTab] = useState<'talk' | 'guide'>('guide')
  const [recentFiles, setRecentFiles] = useState<AvnacEditorIdbListItem[]>([])
  const [chibiId, setChibiId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_CHIBI_ID) || 'dusk-bean'
    } catch {
      return 'dusk-bean'
    }
  })
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_PLAYER_NAME) || 'Bạn'
    } catch {
      return 'Bạn'
    }
  })

  const handleSelectChibi = (chibi: PlayableChibi, nextName: string) => {
    setChibiId(chibi.id)
    setPlayerName(nextName)
    try {
      localStorage.setItem(STORAGE_CHIBI_ID, chibi.id)
      localStorage.setItem(STORAGE_PLAYER_NAME, nextName)
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void idbListDocuments()
      .then(rows => setRecentFiles(rows.slice(0, 4)))
      .catch(() => setRecentFiles([]))
  }, [])

  useEffect(() => {
    const syncProfile = () => {
      try {
        setChibiId(localStorage.getItem(STORAGE_CHIBI_ID) || 'dusk-bean')
        setPlayerName(localStorage.getItem(STORAGE_PLAYER_NAME) || 'Bạn')
      } catch {
        /* ignore */
      }
    }
    const unsub = subscribeAuthUser(user => {
      if (user?.name) setPlayerName(user.name)
      else syncProfile()
    })
    window.addEventListener('storage', syncProfile)
    return () => {
      unsub()
      window.removeEventListener('storage', syncProfile)
    }
  }, [])

  const allChibis = getAllPlayableChibis()
  const activeChibi = allChibis.find(c => c.id === chibiId) ?? allChibis[0]

  const startFromTemplate = async (template: TrendingTemplate) => {
    const id = crypto.randomUUID()
    const doc = template.buildDocument()
    await idbPutDocument(id, doc, { name: template.name })
    void navigate({ to: '/create', search: { id } })
  }

  const startWorld4000 = async () => {
    const id = crypto.randomUUID()
    const doc = createEmptyAvnacDocument(4000, 4000)
    await idbPutDocument(id, doc, { name: 'Thế giới 4000×4000 · Trạm dừng chân' })
    void navigate({ to: '/create', search: { id } })
  }

  return (
    <main className="hero-page relative min-h-[100dvh] overflow-x-hidden px-5 py-6 sm:px-10 sm:py-8">
      <div className="hero-bg-orb hero-bg-orb-a" aria-hidden="true" />
      <div className="hero-bg-orb hero-bg-orb-b" aria-hidden="true" />
      <div className="hero-grid" aria-hidden="true" />

      <div className="relative z-10 mx-auto max-w-6xl">
        {/* Top Navigation */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/90 px-4 py-2 text-sm font-semibold text-neutral-900 no-underline shadow-xs backdrop-blur hover:bg-white"
            >
              <span>Avnac 2026</span>
            </Link>
            <Link
              to="/files"
              className="inline-flex items-center rounded-full border border-black/10 bg-white/75 px-3.5 py-2 text-xs font-semibold text-neutral-700 no-underline backdrop-blur hover:bg-white"
            >
              Tệp của tôi ({recentFiles.length})
            </Link>
          </div>
          <AccountStudioControls />
        </header>

        {/* Personalized Chibi Welcome Hero */}
        <section className="mb-10 overflow-hidden rounded-3xl border border-black/[0.08] bg-white/85 p-6 shadow-[0_20px_60px_rgba(15,23,42,0.08)] backdrop-blur-xl sm:p-8">
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Trang bắt đầu của {playerName}
              </span>
              <h1 className="display-title mt-4 text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
                Xin chào {playerName}, sẵn sàng sáng tạo hôm nay chưa?
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-neutral-600 sm:text-base">
                Chọn nhanh một mẫu xu hướng 2026, mở lại bản thiết kế gần đây, hoặc vào thế giới
                4000×4000 có Trạm dừng chân &amp; NPC Huy(Đẹp Gái).
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void startWorld4000()}
                  className="inline-flex h-11 items-center rounded-full bg-gradient-to-r from-indigo-600 to-pink-600 px-6 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
                >
                  🗺️ Thế giới 4000×4000 (Trạm dừng chân)
                </button>
                <button
                  type="button"
                  onClick={() => setNewCanvasOpen(true)}
                  className="inline-flex h-11 items-center rounded-full bg-neutral-950 px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-neutral-800"
                >
                  + Tạo thiết kế mới
                </button>
                <Link
                  to="/files"
                  className="inline-flex h-11 items-center rounded-full border border-black/15 bg-white px-5 text-sm font-semibold text-neutral-800 no-underline transition-colors hover:bg-neutral-50"
                >
                  Mở tệp đã lưu
                </Link>
              </div>
            </div>

            {activeChibi ? (
              <div className="flex flex-col items-center self-center rounded-3xl border border-black/[0.06] bg-neutral-50/80 px-8 py-5">
                <div className="relative mb-2 rounded-2xl border border-black/10 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 shadow-sm">
                  Chào {playerName}! Cùng vẽ nào ✨
                  <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-black/10 bg-white" />
                </div>
                <CutoutChibi
                  src={activeChibi.src}
                  alt={activeChibi.name}
                  className="h-28 w-28 animate-chibi-breathe object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.14)]"
                />
                <span
                  className="mt-1 rounded-full px-3 py-0.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: activeChibi.accentColor }}
                >
                  {playerName} · {activeChibi.name}
                </span>
              </div>
            ) : null}
          </div>
        </section>

        {/* Feature Launcher Hub */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                Trung tâm chức năng Avnac 2026
              </h2>
              <p className="text-xs text-neutral-500">
                Sắp xếp đầy đủ công cụ thiết kế, thế giới Ga Tàu Hỏa, nhân vật Chibi và hướng dẫn
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              onClick={() => void startWorld4000()}
              className="group flex items-start gap-3.5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/90 via-white to-pink-50/70 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-pink-600 text-lg text-white shadow-xs">
                🚆
              </span>
              <div>
                <div className="text-sm font-semibold text-indigo-950">
                  Ga Tàu Hỏa · Thế giới 4000×4000
                </div>
                <p className="mt-0.5 text-xs text-neutral-600">
                  Vào Trạm Dừng Chân ở giữa màn hình, zoom chuẩn 100%, di chuyển WASD &amp; gặp NPC.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setNewCanvasOpen(true)}
              className="group flex items-start gap-3.5 rounded-2xl border border-black/[0.08] bg-white/90 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-black/20 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-950 text-lg text-white shadow-xs">
                🎨
              </span>
              <div>
                <div className="text-sm font-semibold text-neutral-900">
                  Tạo thiết kế mới (Canvas 100%)
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Chọn kích thước mạng xã hội, Vector Board, bảng màu 2026, mã QR &amp; xuất PDF/PNG.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setChibiTab('create')
                setChibiOpen(true)
              }}
              className="group flex items-start gap-3.5 rounded-2xl border border-pink-200/80 bg-white/90 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-pink-300 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pink-500 text-lg text-white shadow-xs">
                ✨
              </span>
              <div>
                <div className="text-sm font-semibold text-neutral-900">
                  Tạo &amp; Cài đặt nhân vật Chibi
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Chọn 8 Chibi có sẵn hoặc tự tải ảnh lên tạo nhân vật riêng và đổi tên hiển thị.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setHuyTab('guide')
                setHuyOpen(true)
              }}
              className="group flex items-start gap-3.5 rounded-2xl border border-black/[0.08] bg-white/90 p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-black/20 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-lg text-neutral-950 shadow-xs">
                📖
              </span>
              <div>
                <div className="text-sm font-semibold text-neutral-900">
                  Huy(Đẹp Gái) · Hướng dẫn &amp; Nói chuyện
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Xem hướng dẫn chi tiết toàn bộ chức năng và trò chuyện cùng Takanashi Hoshino.
                </p>
              </div>
            </button>

            <Link
              to="/files"
              className="group flex items-start gap-3.5 rounded-2xl border border-black/[0.08] bg-white/90 p-4 text-left no-underline shadow-xs transition-all hover:-translate-y-0.5 hover:border-black/20 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-lg text-white shadow-xs">
                📁
              </span>
              <div>
                <div className="text-sm font-semibold text-neutral-900">
                  Quản lý tệp &amp; Đồng bộ ({recentFiles.length})
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Mở lại bản thiết kế đã lưu, nhập/xuất file JSON và chia sẻ link trực tuyến.
                </p>
              </div>
            </Link>

            <Link
              to="/sponsor"
              className="group flex items-start gap-3.5 rounded-2xl border border-black/[0.08] bg-white/90 p-4 text-left no-underline shadow-xs transition-all hover:-translate-y-0.5 hover:border-black/20 hover:shadow-md"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-lg text-white shadow-xs">
                ⭐
              </span>
              <div>
                <div className="text-sm font-semibold text-neutral-900">
                  Ủng hộ dự án / Gói VIP
                </div>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Khám phá thông tin VIP và đồng hành phát triển cùng Avnac 2026.
                </p>
              </div>
            </Link>
          </div>
        </section>

        {/* Trending 2026 Quick Start Templates */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                Bắt đầu nhanh với Mẫu 2026 Trending
              </h2>
              <p className="text-xs text-neutral-500">
                Bấm vào bất kỳ mẫu nào để mở trực tiếp trong trình chỉnh sửa
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TRENDING_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => void startFromTemplate(tpl)}
                className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white/85 p-4 text-left shadow-xs backdrop-blur transition-all hover:-translate-y-0.5 hover:border-black/20 hover:bg-white hover:shadow-md"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-700">
                      {tpl.trendTag}
                    </span>
                    <span className="text-[11px] text-neutral-400">
                      {tpl.width}×{tpl.height}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-neutral-900 group-hover:text-black">
                    {tpl.name}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{tpl.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-black/[0.05] pt-3">
                  <div className="flex items-center gap-1.5">
                    {tpl.previewColors.map(hex => (
                      <span
                        key={hex}
                        className="h-4 w-4 rounded-full border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <span className="text-xs font-semibold text-neutral-900 group-hover:underline">
                    Mở ngay →
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Recent Files */}
        {recentFiles.length > 0 ? (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-neutral-900">Thiết kế gần đây</h2>
              <Link
                to="/files"
                className="text-xs font-semibold text-neutral-600 no-underline hover:text-neutral-950"
              >
                Xem tất cả →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recentFiles.map(file => (
                <Link
                  key={file.id}
                  to="/create"
                  search={{ id: file.id }}
                  className="rounded-2xl border border-black/[0.08] bg-white/85 p-4 no-underline shadow-xs backdrop-blur transition-all hover:border-black/20 hover:bg-white"
                >
                  <div className="truncate text-sm font-semibold text-neutral-900">
                    {file.name || 'Untitled'}
                  </div>
                  <div className="mt-1 text-[11px] text-neutral-500">
                    Cập nhật: {new Date(file.updatedAt).toLocaleDateString('vi-VN')}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <NewCanvasDialog open={newCanvasOpen} onClose={() => setNewCanvasOpen(false)} />

      <ChibiSelectorModal
        open={chibiOpen}
        initialTab={chibiTab}
        selectedId={chibiId}
        playerName={playerName}
        onClose={() => setChibiOpen(false)}
        onSelect={handleSelectChibi}
      />

      <HuyGuideModal open={huyOpen} initialTab={huyTab} onClose={() => setHuyOpen(false)} />
    </main>
  )
}

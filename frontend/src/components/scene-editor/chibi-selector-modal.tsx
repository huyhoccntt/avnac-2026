import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  deleteCustomChibi,
  getAllPlayableChibis,
  PLAYABLE_CHIBIS,
  type PlayableChibi,
  saveCustomChibi,
} from '../../data/playable-chibis'
import { getTransparentSpriteUrl } from '../../lib/sprite-cutout'

type Props = {
  open: boolean
  initialTab?: 'select' | 'create'
  selectedId: string
  playerName: string
  onClose: () => void
  onSelect: (chibi: PlayableChibi, nextName: string) => void
}

const ACCENT_SWATCHES = [
  '#ec4899',
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#171717',
]

function CutoutPreview({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [resolvedSrc, setResolvedSrc] = useState(src)

  useEffect(() => {
    let cancelled = false
    void getTransparentSpriteUrl(src).then(url => {
      if (!cancelled) setResolvedSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [src])

  return <img src={resolvedSrc} alt={alt} draggable={false} className={className} />
}

export default function ChibiSelectorModal({
  open,
  initialTab = 'select',
  selectedId,
  playerName,
  onClose,
  onSelect,
}: Props) {
  const [tab, setTab] = useState<'select' | 'create'>(initialTab)
  const [chibis, setChibis] = useState<PlayableChibi[]>(() => getAllPlayableChibis())
  const [draftId, setDraftId] = useState(selectedId)
  const [draftName, setDraftName] = useState(playerName)

  // Custom character creator fields
  const [customName, setCustomName] = useState('')
  const [customTitle, setCustomTitle] = useState('Chibi Creator')
  const [customAccent, setCustomAccent] = useState('#ec4899')
  const [customSrc, setCustomSrc] = useState(PLAYABLE_CHIBIS[4]?.src ?? PLAYABLE_CHIBIS[0]!.src)
  const [previewWalk, setPreviewWalk] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setChibis(getAllPlayableChibis())
    setDraftId(selectedId)
    setDraftName(playerName)
  }, [open, initialTab, selectedId, playerName])

  if (!open || typeof document === 'undefined') return null

  const activeChibi = chibis.find(c => c.id === draftId) ?? chibis[0]

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void getTransparentSpriteUrl(reader.result).then(cutout => {
          setCustomSrc(cutout)
        })
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = customName.trim() || 'Nhân vật mới'
    const cleanTitle = customTitle.trim() || 'Chibi Creator'
    const newChibi: PlayableChibi = {
      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      title: cleanTitle,
      accentColor: customAccent,
      src: customSrc,
      isCustom: true,
    }
    saveCustomChibi(newChibi)
    setChibis(getAllPlayableChibis())
    onSelect(newChibi, cleanName)
    onClose()
  }

  return createPortal(
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chọn hoặc tạo nhân vật Chibi"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-white/40 bg-white/95 shadow-[0_24px_80px_rgba(15,23,42,0.24)] backdrop-blur-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-900 px-6 py-4 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
              AvnaC World · Character Studio
            </p>
            <h2 className="mt-0.5 text-lg font-semibold">
              {tab === 'select' ? 'Chọn nhân vật của bạn' : 'Tạo nhân vật Chibi mới'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm text-white/80 transition-colors hover:bg-white/20 hover:text-white"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="border-b border-black/[0.06] bg-neutral-50/80 px-6 py-2.5">
          <div className="inline-flex rounded-full border border-black/[0.08] bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('select')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                tab === 'select'
                  ? 'bg-neutral-950 text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              🐾 Chọn nhân vật ({chibis.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                tab === 'create'
                  ? 'bg-gradient-to-r from-indigo-600 to-pink-600 text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              ✨ Tạo nhân vật mới
            </button>
          </div>
        </div>

        {tab === 'select' ? (
          <div className="p-5 sm:p-6">
            <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-black/[0.06] bg-neutral-50/90 p-3.5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-black/[0.06]">
                  {activeChibi ? (
                    <CutoutPreview
                      src={activeChibi.src}
                      alt={activeChibi.name}
                      className="h-14 w-14 animate-chibi-breathe object-contain"
                    />
                  ) : null}
                </div>
                <div>
                  <div className="text-sm font-semibold text-neutral-900">{activeChibi?.name}</div>
                  <div className="text-xs text-neutral-500">{activeChibi?.title}</div>
                </div>
              </div>

              <div className="flex-1 sm:ml-4">
                <label
                  htmlFor="avnac-player-name-input"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-neutral-500"
                >
                  Tên hiển thị
                </label>
                <input
                  id="avnac-player-name-input"
                  type="text"
                  maxLength={24}
                  value={draftName}
                  onChange={e => setDraftName(e.target.value)}
                  placeholder="Nhập tên của bạn..."
                  className="w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-medium text-neutral-900 focus:border-neutral-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid max-h-[290px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
              {chibis.map(chibi => {
                const selected = chibi.id === draftId
                return (
                  <div
                    key={chibi.id}
                    className={`group relative flex flex-col items-center rounded-2xl border p-3 text-center transition-all ${
                      selected
                        ? 'border-neutral-900 bg-neutral-900/[0.04] shadow-sm ring-2 ring-neutral-900/15'
                        : 'border-black/[0.07] bg-white hover:border-black/20 hover:bg-neutral-50'
                    }`}
                  >
                    {chibi.isCustom ? (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation()
                          deleteCustomChibi(chibi.id)
                          const nextList = getAllPlayableChibis()
                          setChibis(nextList)
                          if (draftId === chibi.id && nextList[0]) {
                            setDraftId(nextList[0].id)
                          }
                        }}
                        title="Xóa nhân vật tự tạo"
                        className="absolute left-2 top-2 hidden h-5 w-5 items-center justify-center rounded-full bg-red-50 text-[10px] font-bold text-red-600 group-hover:flex hover:bg-red-100"
                      >
                        ✕
                      </button>
                    ) : null}

                    {selected ? (
                      <span
                        className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: chibi.accentColor }}
                      />
                    ) : null}

                    <button
                      type="button"
                      onClick={() => setDraftId(chibi.id)}
                      className="flex w-full flex-col items-center focus:outline-none"
                    >
                      <div className="mb-2 flex h-16 w-16 items-center justify-center">
                        <CutoutPreview
                          src={chibi.src}
                          alt={chibi.name}
                          className={`h-15 w-15 object-contain transition-transform duration-200 ${
                            selected ? 'animate-chibi-walk scale-105' : 'group-hover:scale-110'
                          }`}
                        />
                      </div>
                      <div className="line-clamp-1 text-xs font-semibold text-neutral-900">
                        {chibi.name}
                      </div>
                      <div className="mt-0.5 line-clamp-1 text-[10.5px] text-neutral-500">
                        {chibi.isCustom ? 'Tự tạo' : chibi.title}
                      </div>
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-black/[0.06] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeChibi) {
                    onSelect(activeChibi, draftName.trim() || 'Bạn')
                  }
                  onClose()
                }}
                className="rounded-full bg-neutral-950 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800"
              >
                Dùng nhân vật này
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateCustom} className="p-5 sm:p-6">
            <div className="grid gap-5 sm:grid-cols-[200px_1fr]">
              {/* Live Preview Column */}
              <div className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.07] bg-neutral-50/90 p-4">
                <span
                  className="mb-2 rounded-full px-3 py-0.5 text-[10.5px] font-semibold text-white shadow-xs"
                  style={{ backgroundColor: customAccent }}
                >
                  {customName.trim() || 'Nhân vật mới'}
                </span>
                <div className="flex h-28 w-28 items-center justify-center">
                  <CutoutPreview
                    src={customSrc}
                    alt="Preview"
                    className={`h-24 w-24 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.14)] ${
                      previewWalk ? 'animate-chibi-walk' : 'animate-chibi-breathe'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewWalk(v => !v)}
                  className="mt-2 rounded-full border border-black/10 bg-white px-3 py-1 text-[10.5px] font-semibold text-neutral-700 hover:bg-neutral-100"
                >
                  {previewWalk ? '👣 Đang đi bộ' : '🧍 Đang đứng thở'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadImage}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-2 w-full rounded-full border border-dashed border-indigo-300 bg-indigo-50/70 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  📷 Tải ảnh riêng lên
                </button>
              </div>

              {/* Form Fields Column */}
              <div className="space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="avnac-custom-name"
                      className="mb-1 block text-xs font-semibold text-neutral-700"
                    >
                      Tên nhân vật
                    </label>
                    <input
                      id="avnac-custom-name"
                      type="text"
                      required
                      maxLength={24}
                      value={customName}
                      onChange={e => setCustomName(e.target.value)}
                      placeholder="Ví dụ: Huy Mini"
                      className="w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="avnac-custom-title"
                      className="mb-1 block text-xs font-semibold text-neutral-700"
                    >
                      Danh hiệu
                    </label>
                    <input
                      id="avnac-custom-title"
                      type="text"
                      maxLength={30}
                      value={customTitle}
                      onChange={e => setCustomTitle(e.target.value)}
                      placeholder="Chibi Creator"
                      className="w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700">
                    Màu thẻ tên
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {ACCENT_SWATCHES.map(hex => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setCustomAccent(hex)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          customAccent === hex
                            ? 'scale-110 border-neutral-950 ring-2 ring-black/15'
                            : 'border-white shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Màu ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700">
                    Hoặc chọn mẫu gốc có sẵn
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PLAYABLE_CHIBIS.map(base => (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => setCustomSrc(base.src)}
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border bg-white p-1 transition-all ${
                          customSrc === base.src
                            ? 'border-neutral-900 ring-2 ring-neutral-900/15'
                            : 'border-black/10 hover:border-black/25'
                        }`}
                        title={base.name}
                      >
                        <CutoutPreview
                          src={base.src}
                          alt={base.name}
                          className="h-9 w-9 object-contain"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-black/[0.06] pt-4">
              <button
                type="button"
                onClick={() => setTab('select')}
                className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                Quay lại
              </button>
              <button
                type="submit"
                className="rounded-full bg-gradient-to-r from-indigo-600 to-pink-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
              >
                ✨ Tạo &amp; Dùng nhân vật
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  )
}

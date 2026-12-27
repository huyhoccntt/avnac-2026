import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PLAYABLE_CHIBIS, type PlayableChibi } from '../../data/playable-chibis'
import { getTransparentSpriteUrl } from '../../lib/sprite-cutout'

type Props = {
  open: boolean
  selectedId: string
  playerName: string
  onClose: () => void
  onSelect: (chibi: PlayableChibi, nextName: string) => void
}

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
  selectedId,
  playerName,
  onClose,
  onSelect,
}: Props) {
  const [draftId, setDraftId] = useState(selectedId)
  const [draftName, setDraftName] = useState(playerName)

  useEffect(() => {
    if (!open) return
    setDraftId(selectedId)
    setDraftName(playerName)
  }, [open, selectedId, playerName])

  if (!open || typeof document === 'undefined') return null

  const activeChibi = PLAYABLE_CHIBIS.find(c => c.id === draftId) ?? PLAYABLE_CHIBIS[0]

  return createPortal(
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chọn nhân vật Chibi"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-white/40 bg-white/95 shadow-[0_24px_80px_rgba(15,23,42,0.22)] backdrop-blur-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.06] bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-900 px-6 py-4 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
              AvnaC World · Character Studio
            </p>
            <h2 className="mt-0.5 text-lg font-semibold">Chọn nhân vật của bạn</h2>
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

          <div className="grid max-h-[300px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
            {PLAYABLE_CHIBIS.map(chibi => {
              const selected = chibi.id === draftId
              return (
                <button
                  key={chibi.id}
                  type="button"
                  onClick={() => setDraftId(chibi.id)}
                  className={`group relative flex flex-col items-center rounded-2xl border p-3 text-center transition-all ${
                    selected
                      ? 'border-neutral-900 bg-neutral-900/[0.04] shadow-sm ring-2 ring-neutral-900/15'
                      : 'border-black/[0.07] bg-white hover:border-black/20 hover:bg-neutral-50'
                  }`}
                >
                  {selected ? (
                    <span
                      className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: chibi.accentColor }}
                    />
                  ) : null}
                  <div className="mb-2 flex h-16 w-16 items-center justify-center">
                    <CutoutPreview
                      src={chibi.src}
                      alt={chibi.name}
                      className={`h-15 w-15 object-contain transition-transform duration-200 ${
                        selected ? 'animate-chibi-walk scale-105' : 'group-hover:scale-110'
                      }`}
                    />
                  </div>
                  <div className="text-xs font-semibold text-neutral-900">{chibi.name}</div>
                  <div className="mt-0.5 line-clamp-1 text-[10.5px] text-neutral-500">
                    {chibi.title}
                  </div>
                </button>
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
      </div>
    </div>,
    document.body,
  )
}

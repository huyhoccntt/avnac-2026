import { useCallback, useEffect, useRef, useState } from 'react'
import { generateNpcCritique, STUDIO_NPCS, type StudioNpc } from '../../data/studio-npcs'
import { createComment, type DocumentComment, fetchComments } from '../../lib/avnac-comments'
import { idbGetEditorRecord } from '../../lib/avnac-editor-idb'

type Props = {
  documentId: string
  visible: boolean
  onCommentAdded?: () => void
  onOpenCommentsDrawer?: () => void
}

type ReactionAnim = 'heart' | 'idea' | 'question' | 'spark' | 'wave' | null

type ActorPos = {
  x: number
  y: number
  facing: 'left' | 'right'
  bubble: string | null
  walking?: boolean
  reaction?: ReactionAnim
}

const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'

const INITIAL_NPC_POSITIONS: Record<string, { x: number; y: number }> = {
  'aria-director': { x: 18, y: 74 },
  'kaito-noir': { x: 30, y: 80 },
  'mika-craft': { x: 70, y: 78 },
  'yuna-y2k': { x: 82, y: 72 },
}

const QUICK_EMOJIS: Array<{ emoji: string; anim: Exclude<ReactionAnim, null> }> = [
  { emoji: '❤️', anim: 'heart' },
  { emoji: '💡', anim: 'idea' },
  { emoji: '❓', anim: 'question' },
  { emoji: '🔥', anim: 'spark' },
  { emoji: '👋', anim: 'wave' },
]

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export default function WorldNpcOverlay({
  documentId,
  visible,
  onCommentAdded,
  onOpenCommentsDrawer,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [walkMode, setWalkMode] = useState(false)
  const [walkTarget, setWalkTarget] = useState<{ x: number; y: number } | null>(null)
  const [player, setPlayer] = useState<ActorPos>({
    x: 50,
    y: 78,
    facing: 'right',
    bubble: 'Dùng WASD / phím mũi tên hoặc bật Đi bộ để di chuyển!',
    walking: false,
    reaction: null,
  })
  const [npcStates, setNpcStates] = useState<Record<string, ActorPos>>(() => {
    const out: Record<string, ActorPos> = {}
    for (const npc of STUDIO_NPCS) {
      const base = INITIAL_NPC_POSITIONS[npc.id] ?? { x: 50, y: 75 }
      out[npc.id] = {
        x: base.x,
        y: base.y,
        facing: base.x < 50 ? 'right' : 'left',
        bubble: npc.greeting,
        walking: false,
      }
    }
    return out
  })
  const [comments, setComments] = useState<DocumentComment[]>([])
  const [chatOpen, setChatOpen] = useState(true)
  const [chatInput, setChatInput] = useState('')
  const [busyNpcId, setBusyNpcId] = useState<string | null>(null)
  const pressedKeysRef = useRef<Set<string>>(new Set())

  const refreshComments = useCallback(async () => {
    if (!documentId) return
    const rows = await fetchComments(documentId)
    setComments(rows)
  }, [documentId])

  useEffect(() => {
    if (!visible) return
    void refreshComments()
    const timer = window.setTimeout(() => {
      setPlayer(prev =>
        prev.bubble === 'Dùng WASD / phím mũi tên hoặc bật Đi bộ để di chuyển!'
          ? { ...prev, bubble: null }
          : prev,
      )
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [visible, refreshComments])

  // Gentle idle wandering for NPCs with grounded walk waddle
  useEffect(() => {
    if (!visible) return
    let stopTimer: number | null = null
    const timer = window.setInterval(() => {
      const pick = STUDIO_NPCS[Math.floor(Math.random() * STUDIO_NPCS.length)]
      if (!pick) return
      setNpcStates(prev => {
        const next = { ...prev }
        const cur = next[pick.id]
        if (!cur) return prev
        const dx = (Math.random() - 0.5) * 8
        const dy = (Math.random() - 0.5) * 4
        const base = INITIAL_NPC_POSITIONS[pick.id] ?? { x: 50, y: 75 }
        const clampedX = Math.max(
          10,
          Math.min(90, Math.max(base.x - 10, Math.min(base.x + 10, cur.x + dx))),
        )
        const clampedY = Math.max(58, Math.min(88, cur.y + dy))
        next[pick.id] = {
          ...cur,
          x: clampedX,
          y: clampedY,
          facing: dx >= 0 ? 'right' : 'left',
          walking: true,
        }
        return next
      })
      if (stopTimer !== null) window.clearTimeout(stopTimer)
      stopTimer = window.setTimeout(() => {
        setNpcStates(prev => {
          const cur = prev[pick.id]
          if (!cur?.walking) return prev
          return { ...prev, [pick.id]: { ...cur, walking: false } }
        })
      }, 950)
    }, 3200)
    return () => {
      window.clearInterval(timer)
      if (stopTimer !== null) window.clearTimeout(stopTimer)
    }
  }, [visible])

  // Smooth continuous movement with WASD + Arrow keys + Click-to-Walk target
  useEffect(() => {
    if (!visible) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (
        key === 'w' ||
        key === 'a' ||
        key === 's' ||
        key === 'd' ||
        key === 'arrowup' ||
        key === 'arrowdown' ||
        key === 'arrowleft' ||
        key === 'arrowright'
      ) {
        if (key.startsWith('arrow')) e.preventDefault()
        pressedKeysRef.current.add(key)
        setWalkTarget(null)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.key.toLowerCase())
    }
    const onBlur = () => pressedKeysRef.current.clear()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    let rafId = 0
    let lastTime = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      const keys = pressedKeysRef.current
      let vx = 0
      let vy = 0
      if (keys.has('w') || keys.has('arrowup')) vy -= 1
      if (keys.has('s') || keys.has('arrowdown')) vy += 1
      if (keys.has('a') || keys.has('arrowleft')) vx -= 1
      if (keys.has('d') || keys.has('arrowright')) vx += 1

      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy)
        const speed = 26 // % per second
        const dx = (vx / len) * speed * dt
        const dy = (vy / len) * speed * dt
        setPlayer(prev => ({
          ...prev,
          x: Math.max(6, Math.min(94, prev.x + dx)),
          y: Math.max(12, Math.min(90, prev.y + dy)),
          facing: dx !== 0 ? (dx > 0 ? 'right' : 'left') : prev.facing,
          walking: true,
        }))
      } else if (walkTarget) {
        setPlayer(prev => {
          const dtx = walkTarget.x - prev.x
          const dty = walkTarget.y - prev.y
          const dist = Math.hypot(dtx, dty)
          if (dist < 0.8) {
            setWalkTarget(null)
            return prev.walking ? { ...prev, walking: false } : prev
          }
          const step = Math.min(dist, 28 * dt)
          const dx = (dtx / dist) * step
          const dy = (dty / dist) * step
          return {
            ...prev,
            x: Math.max(6, Math.min(94, prev.x + dx)),
            y: Math.max(12, Math.min(90, prev.y + dy)),
            facing: Math.abs(dx) > 0.01 ? (dx > 0 ? 'right' : 'left') : prev.facing,
            walking: true,
          }
        })
      } else {
        setPlayer(prev => (prev.walking ? { ...prev, walking: false } : prev))
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [visible, walkTarget])

  const handleWalkLayerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!walkMode || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const xPct = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100))
    const yPct = Math.max(12, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100))
    setWalkTarget({ x: xPct, y: yPct })
  }

  const triggerNpcReview = async (npc: StudioNpc) => {
    if (busyNpcId) return
    setBusyNpcId(npc.id)
    try {
      const record = await idbGetEditorRecord(documentId)
      const doc = record?.document
      const activePage = doc?.pages.find(p => p.id === doc.activePageId) ?? doc?.pages[0]
      const objects = activePage?.objects ?? doc?.objects ?? []
      const bg = activePage?.bg ?? doc?.bg
      const critique = generateNpcCritique(npc, {
        objectCount: objects.length,
        imageCount: objects.filter(o => o.type === 'image').length,
        textCount: objects.filter(o => o.type === 'text').length,
        hasGradientBg: bg?.type === 'gradient',
        width: activePage?.artboard.width ?? doc?.artboard.width ?? 1080,
        height: activePage?.artboard.height ?? doc?.artboard.height ?? 1080,
      })

      setNpcStates(prev => ({
        ...prev,
        [npc.id]: {
          ...(prev[npc.id] ?? { x: 50, y: 75, facing: 'right', bubble: null }),
          bubble: critique,
        },
      }))

      await createComment(documentId, {
        authorName: npc.name,
        authorRole: 'npc',
        npcId: npc.id,
        body: critique,
      })
      await refreshComments()
      onCommentAdded?.()
    } finally {
      setBusyNpcId(null)
    }
  }

  const sendPlayerBubble = async (
    text: string,
    persistComment: boolean,
    reaction: ReactionAnim = null,
  ) => {
    const clean = text.trim()
    if (!clean) return
    setPlayer(prev => ({ ...prev, bubble: clean, reaction }))
    window.setTimeout(() => {
      setPlayer(prev =>
        prev.bubble === clean ? { ...prev, bubble: null, reaction: null } : prev,
      )
    }, 4500)

    if (persistComment) {
      await createComment(documentId, {
        authorName: 'Bạn',
        authorRole: 'user',
        body: clean,
      })
      await refreshComments()
      onCommentAdded?.()
    }
  }

  if (!visible) return null

  const playerAnimClass = player.walking
    ? 'animate-chibi-walk'
    : player.reaction
      ? `animate-chibi-reaction-${player.reaction}`
      : 'animate-chibi-breathe'

  return (
    <div
      ref={containerRef}
      onClick={walkMode ? handleWalkLayerClick : undefined}
      className={`absolute inset-0 z-20 overflow-hidden select-none ${
        walkMode ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
      }`}
    >
      {/* Top-right controls hint pill (AvnaC World style) */}
      <div className="pointer-events-auto absolute right-4 top-3 hidden rounded-lg border border-black/[0.08] bg-white/90 px-3 py-1.5 text-[11px] font-medium text-neutral-600 shadow-sm backdrop-blur sm:block">
        WASD / Mũi tên: Di chuyển · {walkMode ? 'Click nền: Đi tới' : 'Click NPC: Nhận xét'}
      </div>

      {/* Click-to-walk target marker */}
      {walkTarget ? (
        <div
          style={{ left: `${walkTarget.x}%`, top: `${walkTarget.y}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        >
          <span className="block h-4 w-4 animate-ping rounded-full bg-amber-400/60" />
        </div>
      ) : null}

      {/* Studio NPC Chibis */}
      {STUDIO_NPCS.map(npc => {
        const st = npcStates[npc.id] ?? { x: 50, y: 75, facing: 'right', bubble: null }
        const isBusy = busyNpcId === npc.id
        const npcAnimClass = st.walking ? 'animate-chibi-walk' : 'animate-chibi-breathe'
        return (
          <div
            key={npc.id}
            style={{ left: `${st.x}%`, top: `${st.y}%` }}
            onClick={e => e.stopPropagation()}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-out"
          >
            {st.bubble ? (
              <div className="relative mb-1.5 max-w-[210px] rounded-xl border border-black/15 bg-white px-2.5 py-1.5 text-center text-[11px] leading-snug text-neutral-800 shadow-[0_6px_18px_rgba(0,0,0,0.08)]">
                <p className="line-clamp-3">{st.bubble}</p>
                <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-black/15 bg-white" />
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void triggerNpcReview(npc)}
              disabled={isBusy}
              title={`Nhấn để ${npc.name} (${npc.styleTag}) nhận xét bức tranh`}
              className="group relative flex flex-col items-center focus:outline-none"
            >
              <span
                className="mb-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm"
                style={{ backgroundColor: npc.accentColor }}
              >
                {npc.name}
              </span>
              <div className={`relative h-14 w-14 transition-transform group-hover:scale-110 ${npcAnimClass}`}>
                <img
                  src={npc.avatarSrc}
                  alt={npc.name}
                  draggable={false}
                  className={`h-full w-full object-contain mix-blend-multiply ${
                    st.facing === 'left' ? '-scale-x-100' : ''
                  }`}
                />
                <span className="mx-auto -mt-1 block h-2 w-9 rounded-full bg-black/10 blur-[2px]" />
              </div>
            </button>
          </div>
        )
      })}

      {/* Player Chibi ("Bạn") */}
      <div
        style={{ left: `${player.x}%`, top: `${player.y}%` }}
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      >
        {player.bubble ? (
          <div className="relative mb-1.5 max-w-[200px] rounded-xl border border-black/20 bg-white px-2.5 py-1.5 text-center text-[11px] font-medium text-neutral-900 shadow-[0_6px_18px_rgba(0,0,0,0.1)]">
            <p className="break-words">{player.bubble}</p>
            <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-black/20 bg-white" />
          </div>
        ) : null}
        <div className="flex flex-col items-center">
          <span className="mb-0.5 rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
            Bạn
          </span>
          <div className={`relative h-16 w-16 ${playerAnimClass}`}>
            <img
              src={`${BASE_URL}npcs/player-bean.jpg`}
              alt="Bạn"
              draggable={false}
              className={`h-full w-full object-contain mix-blend-multiply ${
                player.facing === 'left' ? '-scale-x-100' : ''
              }`}
            />
            <span className="mx-auto -mt-1 block h-2 w-10 rounded-full bg-black/15 blur-[2px]" />
          </div>
        </div>
      </div>

      {/* Bottom-center Walk Mode toggle + quick emoji reactions */}
      <div
        onClick={e => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-20 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/95 px-2.5 py-1 shadow-md backdrop-blur sm:bottom-5"
      >
        <button
          type="button"
          onClick={() => setWalkMode(v => !v)}
          className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
            walkMode
              ? 'bg-amber-400 text-neutral-950 shadow-sm'
              : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
          }`}
          title="Bật chế độ bấm vào màn hình để nhân vật đi bộ tới"
        >
          <span>👣</span>
          <span>{walkMode ? 'Đang đi bộ' : 'Đi bộ'}</span>
        </button>
        <span className="h-4 w-px bg-black/10" aria-hidden="true" />
        {QUICK_EMOJIS.map(({ emoji, anim }) => (
          <button
            key={emoji}
            type="button"
            onClick={() => void sendPlayerBubble(emoji, false, anim)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform hover:scale-115 hover:bg-neutral-100"
            title={`Biểu cảm ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Bottom-right Room Chat / Comment box (AvnaC World style) */}
      <div
        onClick={e => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-3 right-3 w-[270px] overflow-hidden rounded-xl border border-black/15 bg-white/95 shadow-lg backdrop-blur"
      >
        <div className="flex items-center justify-between bg-[#14161a] px-3 py-2 text-white">
          <button
            type="button"
            onClick={() => setChatOpen(v => !v)}
            className="flex items-center gap-1.5 text-[12px] font-semibold"
          >
            <span>💬 Trò chuyện &amp; Comment ({comments.length})</span>
          </button>
          <div className="flex items-center gap-1.5">
            {onOpenCommentsDrawer ? (
              <button
                type="button"
                onClick={onOpenCommentsDrawer}
                className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] hover:bg-white/25"
              >
                Chi tiết
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setChatOpen(v => !v)}
              className="px-1 text-xs text-neutral-300 hover:text-white"
              aria-label="Toggle chat"
            >
              {chatOpen ? '—' : '+'}
            </button>
          </div>
        </div>

        {chatOpen ? (
          <div className="flex flex-col">
            <div className="max-h-36 space-y-1.5 overflow-y-auto p-2.5 text-[11px]">
              {comments.length === 0 ? (
                <p className="text-center text-neutral-400">
                  Dùng WASD / Đi bộ để di chuyển, nhấn NPC để nhận xét!
                </p>
              ) : (
                comments.slice(0, 6).map(c => (
                  <div
                    key={c.id}
                    className={`flex flex-col ${c.authorRole === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <span className="mb-0.5 text-[9.5px] font-medium text-neutral-400">
                      {c.authorName}
                      {c.targetLabel ? ` · ${c.targetLabel}` : ''}
                    </span>
                    <div
                      className={`max-w-[92%] rounded-lg px-2.5 py-1.5 leading-snug ${
                        c.authorRole === 'user'
                          ? 'bg-[#14161a] text-white'
                          : 'bg-neutral-100 text-neutral-800'
                      }`}
                    >
                      {c.body}
                    </div>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={e => {
                e.preventDefault()
                const val = chatInput
                setChatInput('')
                void sendPlayerBubble(val, true)
              }}
              className="flex items-center gap-1.5 border-t border-black/[0.08] p-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                placeholder="Nhập bình luận cho tranh..."
                className="min-w-0 flex-1 rounded-lg border border-black/10 bg-neutral-50 px-2.5 py-1.5 text-[11.5px] text-neutral-800 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-neutral-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-neutral-800"
              >
                Gửi
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  )
}

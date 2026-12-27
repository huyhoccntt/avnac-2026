import { useCallback, useEffect, useRef, useState } from 'react'
import { getAllPlayableChibis, type PlayableChibi } from '../../data/playable-chibis'
import { generateNpcCritique, STUDIO_NPCS, type StudioNpc } from '../../data/studio-npcs'
import { createComment, type DocumentComment, fetchComments } from '../../lib/avnac-comments'
import { idbGetEditorRecord } from '../../lib/avnac-editor-idb'
import { getTransparentSpriteUrl } from '../../lib/sprite-cutout'
import ChibiSelectorModal from './chibi-selector-modal'
import HuyGuideModal from './huy-guide-modal'

type Props = {
  documentId: string
  visible: boolean
  onCommentAdded?: () => void
  onOpenCommentsDrawer?: () => void
}

type ReactionAnim = 'heart' | 'idea' | 'question' | 'spark' | 'wave' | null
type IdleVariant = 'breathe' | 'inspect' | 'daydream' | 'nod'

type ActorPos = {
  x: number
  y: number
  facing: 'left' | 'right'
  bubble: string | null
  walking?: boolean
  reaction?: ReactionAnim
  idleVariant?: IdleVariant
}

const STORAGE_CHIBI_ID = 'avnac-player-chibi-id'
const STORAGE_PLAYER_NAME = 'avnac-player-name'

const INITIAL_NPC_POSITIONS: Record<string, { x: number; y: number }> = {
  'aria-director': { x: 32, y: 66 },
  'kaito-noir': { x: 40, y: 73 },
  'mika-craft': { x: 60, y: 73 },
  'yuna-y2k': { x: 68, y: 66 },
}

const IDLE_VARIANTS: IdleVariant[] = ['breathe', 'inspect', 'daydream', 'nod']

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

function getIdleClass(variant?: IdleVariant): string {
  if (variant === 'inspect') return 'animate-chibi-idle-inspect'
  if (variant === 'daydream') return 'animate-chibi-idle-daydream'
  if (variant === 'nod') return 'animate-chibi-idle-nod'
  return 'animate-chibi-breathe'
}

function TransparentChibiImg({
  src,
  alt,
  className,
}: {
  src: string
  alt: string
  className?: string
}) {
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

export default function WorldNpcOverlay({
  documentId,
  visible,
  onCommentAdded,
  onOpenCommentsDrawer,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [walkMode, setWalkMode] = useState(false)
  const [selectorOpen, setSelectorOpen] = useState(false)
  const [huyGuideOpen, setHuyGuideOpen] = useState(false)
  const [huyGuideTab, setHuyGuideTab] = useState<'talk' | 'guide'>('talk')
  const [selectedChibiId, setSelectedChibiId] = useState<string>(() => {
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
  const [walkTarget, setWalkTarget] = useState<{ x: number; y: number } | null>(null)
  const [player, setPlayer] = useState<ActorPos>({
    x: 50,
    y: 68,
    facing: 'right',
    bubble: 'Dùng WASD / mũi tên hoặc bật Đi bộ để di chuyển!',
    walking: false,
    reaction: null,
    idleVariant: 'breathe',
  })
  const [npcStates, setNpcStates] = useState<Record<string, ActorPos>>(() => {
    const out: Record<string, ActorPos> = {}
    for (const [idx, npc] of STUDIO_NPCS.entries()) {
      const base = INITIAL_NPC_POSITIONS[npc.id] ?? { x: 50, y: 75 }
      out[npc.id] = {
        x: base.x,
        y: base.y,
        facing: base.x < 50 ? 'right' : 'left',
        bubble: npc.greeting,
        walking: false,
        idleVariant: IDLE_VARIANTS[idx % IDLE_VARIANTS.length],
      }
    }
    return out
  })
  const [comments, setComments] = useState<DocumentComment[]>([])
  const [worldActorsVisible, setWorldActorsVisible] = useState(true)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [busyNpcId, setBusyNpcId] = useState<string | null>(null)
  const pressedKeysRef = useRef<Set<string>>(new Set())

  const allChibis = getAllPlayableChibis()
  const activeChibi = allChibis.find(c => c.id === selectedChibiId) ?? allChibis[0]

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
        prev.bubble === 'Dùng WASD / mũi tên hoặc bật Đi bộ để di chuyển!'
          ? { ...prev, bubble: null }
          : prev,
      )
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [visible, refreshComments])

  // Cycle idle poses naturally for player & NPCs
  useEffect(() => {
    if (!visible) return
    const timer = window.setInterval(() => {
      setPlayer(prev => ({
        ...prev,
        idleVariant: IDLE_VARIANTS[Math.floor(Math.random() * IDLE_VARIANTS.length)],
      }))
    }, 4500)
    return () => window.clearInterval(timer)
  }, [visible])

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
        const clampedY = Math.max(58, Math.min(86, cur.y + dy))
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
          return {
            ...prev,
            [pick.id]: {
              ...cur,
              walking: false,
              idleVariant: IDLE_VARIANTS[Math.floor(Math.random() * IDLE_VARIANTS.length)],
            },
          }
        })
      }, 950)
    }, 3400)
    return () => {
      window.clearInterval(timer)
      if (stopTimer !== null) window.clearTimeout(stopTimer)
    }
  }, [visible])

  // Smooth continuous movement with WASD + Arrow keys + Click-to-Walk target
  useEffect(() => {
    if (!visible) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (selectorOpen || isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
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
  }, [visible, selectorOpen])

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
        const speed = 26
        const dx = (vx / len) * speed * dt
        const dy = (vy / len) * speed * dt
        setPlayer(prev => ({
          ...prev,
          x: Math.max(6, Math.min(94, prev.x + dx)),
          y: Math.max(12, Math.min(88, prev.y + dy)),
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
            y: Math.max(12, Math.min(88, prev.y + dy)),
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
    const yPct = Math.max(12, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100))
    setWalkTarget({ x: xPct, y: yPct })
  }

  const handleSelectChibi = (chibi: PlayableChibi, nextName: string) => {
    setSelectedChibiId(chibi.id)
    setPlayerName(nextName)
    try {
      localStorage.setItem(STORAGE_CHIBI_ID, chibi.id)
      localStorage.setItem(STORAGE_PLAYER_NAME, nextName)
    } catch {
      /* ignore storage errors */
    }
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
        authorName: playerName,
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
      : getIdleClass(player.idleVariant)

  return (
    <div
      ref={containerRef}
      onClick={walkMode ? handleWalkLayerClick : undefined}
      className={`absolute inset-0 z-20 overflow-hidden select-none ${
        walkMode ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
      }`}
    >
      {/* Top-right controls hint pill */}
      <div className="pointer-events-auto absolute right-4 top-3 hidden items-center gap-2 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[11px] font-medium text-neutral-600 shadow-sm backdrop-blur-md sm:flex">
        <span>WASD / Mũi tên: Di chuyển</span>
        <span className="text-neutral-300">•</span>
        <span>{walkMode ? 'Click nền: Đi tới' : 'Click NPC: Nhận xét'}</span>
      </div>

      {/* Click-to-walk target ripple */}
      {walkTarget ? (
        <div
          style={{ left: `${walkTarget.x}%`, top: `${walkTarget.y}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        >
          <span className="block h-5 w-5 animate-ping rounded-full bg-amber-400/70" />
        </div>
      ) : null}

      {/* Studio NPC Chibis (Transparent Cutout) */}
      {worldActorsVisible && STUDIO_NPCS.map(npc => {
        const st = npcStates[npc.id] ?? { x: 50, y: 75, facing: 'right', bubble: null }
        const isBusy = busyNpcId === npc.id
        const npcAnimClass = st.walking ? 'animate-chibi-walk' : getIdleClass(st.idleVariant)
        return (
          <div
            key={npc.id}
            style={{ left: `${st.x}%`, top: `${st.y}%` }}
            onClick={e => e.stopPropagation()}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-out"
          >
            {st.bubble ? (
              <div className="relative mb-1.5 max-w-[215px] rounded-2xl border border-black/10 bg-white/95 px-3 py-1.5 text-center text-[11px] leading-snug text-neutral-800 shadow-[0_8px_24px_rgba(15,23,42,0.1)] backdrop-blur">
                <p className="line-clamp-3">{st.bubble}</p>
                <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-black/10 bg-white/95" />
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
              <div
                className={`relative h-16 w-16 transition-transform group-hover:scale-110 ${npcAnimClass}`}
              >
                <TransparentChibiImg
                  src={npc.avatarSrc}
                  alt={npc.name}
                  className={`h-full w-full object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.14)] ${
                    st.facing === 'left' ? '-scale-x-100' : ''
                  }`}
                />
                <span className="mx-auto -mt-1.5 block h-2 w-9 rounded-full bg-black/15 blur-[2px]" />
              </div>
            </button>
          </div>
        )
      })}

      {/* Player Chibi (Transparent Cutout) */}
      {worldActorsVisible && activeChibi ? (
        <div
          style={{ left: `${player.x}%`, top: `${player.y}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        >
          {player.bubble ? (
            <div className="relative mb-1.5 max-w-[210px] rounded-2xl border border-black/15 bg-white/95 px-3 py-1.5 text-center text-[11px] font-medium text-neutral-900 shadow-[0_8px_24px_rgba(15,23,42,0.12)] backdrop-blur">
              <p className="break-words">{player.bubble}</p>
              <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-black/15 bg-white/95" />
            </div>
          ) : null}
          <div className="flex flex-col items-center">
            <span
              className="mb-0.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm"
              style={{ backgroundColor: activeChibi.accentColor }}
            >
              {playerName}
            </span>
            <div className={`relative h-18 w-18 ${playerAnimClass}`}>
              <TransparentChibiImg
                src={activeChibi.src}
                alt={playerName}
                className={`h-full w-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.18)] transition-transform duration-150 ease-out ${
                  player.facing === 'left' ? '-scale-x-100' : ''
                }`}
              />
              <span
                className={`mx-auto -mt-1.5 block h-2 rounded-full bg-black/15 blur-[2px] transition-all ${
                  player.walking ? 'w-8 opacity-75' : 'w-11 opacity-100'
                }`}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Bottom-left Glassmorphic World Dock: Character Picker + Walk Mode + Recenter + Show/Hide World + Reactions */}
      <div
        onClick={e => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-2 left-3 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-1 rounded-full border border-black/[0.08] bg-white/95 px-2 py-1 shadow-[0_10px_28px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:bottom-3 sm:left-4 sm:gap-1.5 sm:px-2.5 sm:py-1.5"
      >
        <button
          type="button"
          onClick={() => setSelectorOpen(true)}
          className="flex h-7 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-2 text-[11px] font-semibold text-neutral-800 shadow-xs transition-colors hover:bg-neutral-100 sm:h-8 sm:px-2.5 sm:text-[11.5px]"
          title="Đổi nhân vật và tên hiển thị"
        >
          {activeChibi ? (
            <TransparentChibiImg
              src={activeChibi.src}
              alt={activeChibi.name}
              className="h-5 w-5 object-contain"
            />
          ) : null}
          <span className="max-w-[72px] truncate">{playerName}</span>
          <span className="text-[10px] text-neutral-400">▾</span>
        </button>

        <button
          type="button"
          onClick={() => setWalkMode(v => !v)}
          className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-all sm:h-8 sm:px-3 sm:text-[11.5px] ${
            walkMode
              ? 'bg-amber-400 text-neutral-950 shadow-sm ring-2 ring-amber-400/30'
              : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
          }`}
          title="Bật chế độ bấm vào màn hình để nhân vật đi bộ tới"
        >
          <span>👣</span>
          <span>{walkMode ? 'Đang đi bộ' : 'Đi bộ'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setWorldActorsVisible(true)
            setPlayer(prev => ({
              ...prev,
              x: 50,
              y: 68,
              facing: 'right',
              walking: false,
              bubble: 'Đã về Ga Avnac! 🚆',
            }))
          }}
          className="flex h-7 items-center gap-1 rounded-full bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 sm:h-8 sm:text-[11.5px]"
          title="Đưa nhân vật về giữa Ga Tàu Hỏa"
        >
          <span>🚆</span>
          <span className="hidden md:inline">Về Ga</span>
        </button>

        <button
          type="button"
          onClick={() => setWorldActorsVisible(v => !v)}
          className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors sm:h-8 sm:text-[11.5px] ${
            worldActorsVisible
              ? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
              : 'bg-neutral-900 text-white hover:bg-neutral-800'
          }`}
          title="Ẩn/Hiện Ga Tàu và các nhân vật để tập trung vẽ"
        >
          <span>{worldActorsVisible ? '👁' : '✨'}</span>
          <span className="hidden md:inline">{worldActorsVisible ? 'Ẩn Ga' : 'Hiện Ga'}</span>
        </button>

        <span className="h-4 w-px bg-black/10" aria-hidden="true" />

        {QUICK_EMOJIS.map(({ emoji, anim }) => (
          <button
            key={emoji}
            type="button"
            onClick={() => void sendPlayerBubble(emoji, false, anim)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform hover:scale-120 hover:bg-neutral-100 sm:h-8 sm:w-8"
            title={`Biểu cảm ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Bottom-right Room Chat / Comment box positioned cleanly above CanvasZoomSlider */}
      <div
        onClick={e => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-14 right-3 w-[280px] overflow-hidden rounded-2xl border border-black/10 bg-white/95 shadow-[0_16px_40px_rgba(15,23,42,0.14)] backdrop-blur-xl sm:right-4"
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-[#14161a] to-[#23272f] px-3.5 py-2.5 text-white">
          <button
            type="button"
            onClick={() => setChatOpen(v => !v)}
            className="flex items-center gap-1.5 text-[12px] font-semibold"
          >
            <span>💬 Trò chuyện &amp; Comment</span>
            <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px]">
              {comments.length}
            </span>
          </button>
          <div className="flex items-center gap-1.5">
            {onOpenCommentsDrawer ? (
              <button
                type="button"
                onClick={onOpenCommentsDrawer}
                className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium hover:bg-white/25"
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
            <div className="max-h-40 space-y-2 overflow-y-auto p-3 text-[11.5px]">
              {comments.length === 0 ? (
                <p className="py-2 text-center text-neutral-400">
                  Dùng WASD / Đi bộ để di chuyển, nhấn NPC để nhận xét!
                </p>
              ) : (
                comments.slice(0, 6).map(c => (
                  <div
                    key={c.id}
                    className={`flex flex-col ${c.authorRole === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <span className="mb-0.5 text-[10px] font-medium text-neutral-400">
                      {c.authorName}
                      {c.targetLabel ? ` · ${c.targetLabel}` : ''}
                    </span>
                    <div
                      className={`max-w-[92%] rounded-2xl px-3 py-1.5 leading-snug ${
                        c.authorRole === 'user'
                          ? 'bg-neutral-900 text-white'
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
              className="flex items-center gap-1.5 border-t border-black/[0.06] bg-neutral-50/70 p-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                placeholder="Nhập bình luận cho tranh..."
                className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-3 py-1.5 text-[11.5px] text-neutral-800 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-full bg-neutral-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-neutral-800"
              >
                Gửi
              </button>
            </form>
          </div>
        ) : null}
      </div>

      {/* Trạm Dừng Chân Ga Tàu Hỏa & NPC Huy(Đẹp Gái) — Takanashi Hoshino */}
      {worldActorsVisible ? (
      <div
        onClick={e => e.stopPropagation()}
        className="pointer-events-auto absolute left-1/2 top-[15%] z-10 flex -translate-x-1/2 flex-col items-center"
      >
        {/* Floating Sparkle Effects */}
        <span className="animate-station-sparkle pointer-events-none absolute -left-8 top-4 text-sm text-pink-400">
          ✦
        </span>
        <span
          className="animate-station-sparkle pointer-events-none absolute -right-8 top-8 text-xs text-indigo-400"
          style={{ animationDelay: '0.9s' }}
        >
          ✧
        </span>
        <span
          className="animate-station-sparkle pointer-events-none absolute -left-5 bottom-16 text-xs text-amber-400"
          style={{ animationDelay: '1.5s' }}
        >
          ✨
        </span>

        {/* Train Station Canopy & Signboard */}
        <div className="relative flex flex-col items-center rounded-3xl border border-indigo-200/80 bg-white/92 px-5 pt-3 pb-3 shadow-[0_18px_48px_rgba(79,70,229,0.14)] backdrop-blur-md">
          {/* Striped Awning Roof */}
          <div className="absolute -top-2.5 left-3 right-3 h-3 rounded-t-2xl bg-[repeating-linear-gradient(90deg,#6366f1_0_14px,#ec4899_14px_28px)] opacity-90 shadow-xs" />

          {/* Station Signboard */}
          <div className="mt-1 flex items-center gap-2 rounded-full border border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-pink-50 px-3.5 py-1 text-[11px] font-bold tracking-wide text-indigo-950 shadow-xs">
            <span className="animate-station-signal h-2.5 w-2.5 rounded-full bg-pink-500" />
            <span>🚆 GA AVNAC · TRẠM DỪNG CHÂN 4000×4000</span>
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">
              LIVE
            </span>
          </div>

          {/* Animated Train & Railway Track */}
          <div className="relative mt-2.5 flex w-[250px] flex-col items-center overflow-hidden rounded-xl border border-slate-200/80 bg-gradient-to-b from-sky-50/90 to-indigo-50/70 px-3 pt-2.5 pb-1.5">
            {/* Rising Steam Puffs */}
            <div className="pointer-events-none absolute left-10 top-1 flex gap-1.5">
              <span className="animate-station-steam h-2 w-2 rounded-full bg-white/90 shadow-xs" />
              <span
                className="animate-station-steam h-2.5 w-2.5 rounded-full bg-pink-100/80"
                style={{ animationDelay: '0.7s' }}
              />
            </div>

            {/* Gliding Train */}
            <div className="animate-train-glide flex items-center gap-1 text-[15px] leading-none drop-shadow-xs">
              <span>🚂</span>
              <span className="rounded-md bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                AVNAC EXPRESS
              </span>
              <span>🚃</span>
              <span>🚃</span>
            </div>

            {/* Railway Track */}
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-[repeating-linear-gradient(90deg,#64748b_0_6px,transparent_6px_12px)] opacity-75" />
          </div>

          {/* Speech Bubble */}
          <div className="relative mt-2.5 mb-1.5 max-w-[220px] rounded-2xl border border-pink-200 bg-white px-3 py-1.5 text-center text-[11px] font-medium text-neutral-800 shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
            <p className="line-clamp-2">“nạp víp để mở tất cả các chức năng”</p>
            <span className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-pink-200 bg-white" />
          </div>

          {/* NPC Huy(Đẹp Gái) on Platform */}
          <button
            type="button"
            onClick={() => {
              setHuyGuideTab('talk')
              setHuyGuideOpen(true)
            }}
            title="Nhấn để nói chuyện & xem hướng dẫn từ Huy(Đẹp Gái)"
            className="group flex flex-col items-center focus:outline-none"
          >
            <span className="mb-0.5 rounded-full bg-gradient-to-r from-pink-500 to-indigo-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
              Huy(Đẹp Gái)
            </span>
            <div className="relative h-18 w-18 animate-chibi-idle-daydream transition-transform group-hover:scale-110">
              <TransparentChibiImg
                src={`${
                  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
                    ? import.meta.env.BASE_URL
                    : '/'
                }npcs/npc-huy-hoshino.jpg`}
                alt="Huy(Đẹp Gái)"
                className="h-full w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.16)]"
              />
              <span className="mx-auto -mt-1.5 block h-2 w-10 rounded-full bg-black/15 blur-[2px]" />
            </div>
          </button>

          {/* Station Platform Deck Bar */}
          <div className="mt-1 h-1.5 w-44 rounded-full bg-gradient-to-r from-indigo-200 via-pink-200 to-indigo-200" />

          {/* Action Buttons */}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setHuyGuideTab('talk')
                setHuyGuideOpen(true)
              }}
              className="rounded-full border border-pink-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-pink-700 shadow-xs hover:bg-pink-50"
            >
              💬 Nói chuyện
            </button>
            <button
              type="button"
              onClick={() => {
                setHuyGuideTab('guide')
                setHuyGuideOpen(true)
              }}
              className="rounded-full bg-neutral-900 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-xs hover:bg-neutral-800"
            >
              📖 Hướng dẫn
            </button>
          </div>
        </div>
      </div>
      ) : null}

      {/* Character Selector Modal */}
      <ChibiSelectorModal
        open={selectorOpen}
        selectedId={selectedChibiId}
        playerName={playerName}
        onClose={() => setSelectorOpen(false)}
        onSelect={handleSelectChibi}
      />

      {/* Huy(Đẹp Gái) Guide & Talk Modal */}
      <HuyGuideModal
        open={huyGuideOpen}
        initialTab={huyGuideTab}
        onClose={() => setHuyGuideOpen(false)}
      />
    </div>
  )
}

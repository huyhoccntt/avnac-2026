import { useEffect, useState } from 'react'
import { getAllPlayableChibis, type PlayableChibi } from '../data/playable-chibis'
import {
  type AvnacUser,
  getAuthUser,
  refreshAuthSession,
  signOutAccount,
  STORAGE_CHIBI_ID,
  STORAGE_PLAYER_NAME,
  subscribeAuthUser,
} from '../lib/avnac-auth'
import { getTransparentSpriteUrl } from '../lib/sprite-cutout'
import AuthModal from './auth-modal'
import ChibiSelectorModal from './scene-editor/chibi-selector-modal'

function MiniCutout({ src, alt }: { src: string; alt: string }) {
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
  return <img src={resolved} alt={alt} className="h-5 w-5 object-contain" draggable={false} />
}

export default function AccountStudioControls() {
  const [user, setUser] = useState<AvnacUser | null>(() => getAuthUser())
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [chibiOpen, setChibiOpen] = useState(false)
  const [chibiTab, setChibiTab] = useState<'select' | 'create'>('select')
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

  useEffect(() => {
    void refreshAuthSession()
    return subscribeAuthUser(nextUser => {
      setUser(nextUser)
      if (nextUser?.name) {
        setPlayerName(nextUser.name)
      }
    })
  }, [])

  const allChibis = getAllPlayableChibis()
  const activeChibi = allChibis.find(c => c.id === chibiId) ?? allChibis[0]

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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setChibiTab('select')
            setChibiOpen(true)
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/10 bg-white/90 px-3 text-xs font-semibold text-neutral-800 shadow-xs backdrop-blur transition-colors hover:bg-white"
          title="Cài đặt nhân vật & đặt tên"
        >
          {activeChibi ? <MiniCutout src={activeChibi.src} alt={activeChibi.name} /> : null}
          <span className="max-w-[90px] truncate">{playerName}</span>
          <span className="text-[10px] text-neutral-400">⚙</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setChibiTab('create')
            setChibiOpen(true)
          }}
          className="inline-flex h-9 items-center gap-1 rounded-full border border-pink-200 bg-pink-50/90 px-3 text-xs font-semibold text-pink-700 shadow-xs backdrop-blur transition-colors hover:bg-pink-100"
          title="Tạo nhân vật Chibi mới của riêng bạn"
        >
          <span>✨ Tạo nhân vật</span>
        </button>

        {user ? (
          <div className="inline-flex h-9 items-center gap-2 rounded-full border border-black/10 bg-white/90 px-3 text-xs font-medium text-neutral-700 shadow-xs backdrop-blur">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="max-w-[120px] truncate font-semibold text-neutral-900">
              {user.name}
            </span>
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900"
            >
              Đăng xuất
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login')
                setAuthOpen(true)
              }}
              className="inline-flex h-9 items-center rounded-full border border-black/10 bg-white/90 px-3.5 text-xs font-semibold text-neutral-800 shadow-xs backdrop-blur transition-colors hover:bg-white"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup')
                setAuthOpen(true)
              }}
              className="inline-flex h-9 items-center rounded-full bg-neutral-950 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-neutral-800"
            >
              Tạo tài khoản
            </button>
          </div>
        )}
      </div>

      <AuthModal open={authOpen} initialMode={authMode} onClose={() => setAuthOpen(false)} />

      <ChibiSelectorModal
        open={chibiOpen}
        initialTab={chibiTab}
        selectedId={chibiId}
        playerName={playerName}
        onClose={() => setChibiOpen(false)}
        onSelect={handleSelectChibi}
      />
    </>
  )
}

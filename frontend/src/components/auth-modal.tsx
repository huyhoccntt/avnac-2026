import { useState } from 'react'
import { createPortal } from 'react-dom'
import { signInWithEmail, signUpWithEmail } from '../lib/avnac-auth'

type Props = {
  open: boolean
  initialMode?: 'login' | 'signup'
  onClose: () => void
}

export default function AuthModal({ open, initialMode = 'login', onClose }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open || typeof document === 'undefined') return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result =
        mode === 'login'
          ? await signInWithEmail(email, password)
          : await signUpWithEmail(name, email, password)

      if (result.error) {
        setError(result.error)
        return
      }
      setPassword('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-white/40 bg-white/95 shadow-[0_24px_80px_rgba(15,23,42,0.24)] backdrop-blur-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-neutral-900 via-neutral-800 to-neutral-900 px-6 py-4 text-white">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
              Avnac Account
            </p>
            <h2 className="mt-0.5 text-lg font-semibold">
              {mode === 'login' ? 'Đăng nhập Studio' : 'Tạo tài khoản mới'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm text-white/80 hover:bg-white/20 hover:text-white"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="p-6">
          <div className="mb-5 flex rounded-full border border-black/[0.08] bg-neutral-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`flex-1 rounded-full py-1.5 text-xs font-semibold transition-all ${
                mode === 'login' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup')
                setError(null)
              }}
              className={`flex-1 rounded-full py-1.5 text-xs font-semibold transition-all ${
                mode === 'signup' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
              }`}
            >
              Tạo tài khoản
            </button>
          </div>

          <form onSubmit={e => void handleSubmit(e)} className="space-y-3.5">
            {mode === 'signup' ? (
              <div>
                <label
                  htmlFor="avnac-auth-name"
                  className="mb-1 block text-xs font-semibold text-neutral-700"
                >
                  Tên hiển thị
                </label>
                <input
                  id="avnac-auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Ví dụ: Minh Anh"
                  className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor="avnac-auth-email"
                className="mb-1 block text-xs font-semibold text-neutral-700"
              >
                Email
              </label>
              <input
                id="avnac-auth-email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="ban@example.com"
                className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="avnac-auth-password"
                className="mb-1 block text-xs font-semibold text-neutral-700"
              >
                Mật khẩu
              </label>
              <input
                id="avnac-auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Ít nhất 6 ký tự"
                className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>

            {error ? (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-neutral-950 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-neutral-800 disabled:opacity-60"
            >
              {busy
                ? 'Đang xử lý...'
                : mode === 'login'
                  ? 'Đăng nhập'
                  : 'Tạo tài khoản'}
            </button>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  )
}

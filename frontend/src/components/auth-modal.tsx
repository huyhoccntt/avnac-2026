import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from '@tanstack/react-router'
import {
  type SocialProvider,
  signInWithEmail,
  signInWithSocialProvider,
  signUpWithEmail,
} from '../lib/avnac-auth'

type Props = {
  open: boolean
  initialMode?: 'login' | 'signup'
  onClose: () => void
}

const SOCIAL_OPTIONS: Array<{
  id: SocialProvider
  label: string
  bgClass: string
  icon: React.ReactNode
}> = [
  {
    id: 'google',
    label: 'Google',
    bgClass: 'border-black/10 bg-white text-neutral-800 hover:bg-neutral-50',
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.41-.18-2.08H12z"
        />
        <path
          fill="#34A853"
          d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.91.61-2.07.98-3.32.98-2.55 0-4.72-1.72-5.49-4.04H3.1v2.64A10 10 0 0 0 12 22z"
        />
        <path
          fill="#FBBC05"
          d="M6.51 13.96A6.01 6.01 0 0 1 6.2 12c0-.68.12-1.34.31-1.96V7.4H3.1A10 10 0 0 0 2 12c0 1.61.39 3.14 1.1 4.6l3.41-2.64z"
        />
        <path
          fill="#4285F4"
          d="M12 6c1.47 0 2.79.5 3.83 1.49l2.87-2.87C16.95 2.99 14.7 2 12 2a10 10 0 0 0-8.9 5.4l3.41 2.64C7.28 7.72 9.45 6 12 6z"
        />
      </svg>
    ),
  },
  {
    id: 'github',
    label: 'GitHub',
    bgClass: 'border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.89-.01-1.74-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.64-1.38-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.25 10.25 0 0 0 22 12.23C22 6.58 17.52 2 12 2z" />
      </svg>
    ),
  },
  {
    id: 'discord',
    label: 'Discord',
    bgClass: 'border-[#5865F2] bg-[#5865F2] text-white hover:bg-[#4752C4]',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path d="M19.54 5.33A16.4 16.4 0 0 0 15.49 4c-.18.32-.38.76-.52 1.1a15.2 15.2 0 0 0-4.94 0c-.14-.34-.35-.78-.53-1.1a16.4 16.4 0 0 0-4.05 1.33C2.88 9.24 2.18 13.06 2.53 16.82a16.6 16.6 0 0 0 4.98 2.55c.4-.56.76-1.15 1.07-1.78a10.7 10.7 0 0 1-1.69-.82c.14-.11.28-.22.41-.34 3.25 1.52 6.78 1.52 10 0 .13.12.27.23.41.34-.54.33-1.11.6-1.7.82.31.63.67 1.22 1.07 1.78a16.5 16.5 0 0 0 4.99-2.55c.41-4.36-.7-8.15-2.53-11.49zM9.52 14.5c-.97 0-1.77-.9-1.77-2 0-1.11.78-2.01 1.77-2.01.99 0 1.78.9 1.77 2.01 0 1.1-.78 2-1.77 2zm4.96 0c-.97 0-1.77-.9-1.77-2 0-1.11.78-2.01 1.77-2.01.99 0 1.78.9 1.77 2.01 0 1.1-.78 2-1.77 2z" />
      </svg>
    ),
  },
  {
    id: 'facebook',
    label: 'Facebook',
    bgClass: 'border-[#1877F2] bg-[#1877F2] text-white hover:bg-[#1464CC]',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.87.24-1.46 1.5-1.46h1.6V4.46c-.28-.04-1.24-.12-2.36-.12-2.33 0-3.94 1.42-3.94 4.04v2.12H7.8v3h2.5V21h3.2z" />
      </svg>
    ),
  },
]

export default function AuthModal({ open, initialMode = 'login', onClose }: Props) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [socialDraft, setSocialDraft] = useState<SocialProvider | null>(null)
  const [socialName, setSocialName] = useState('')
  const [socialEmail, setSocialEmail] = useState('')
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
      if (mode === 'signup') {
        void navigate({ to: '/start' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSocialClick = async (provider: SocialProvider) => {
    setSocialDraft(provider)
    setSocialName('')
    setSocialEmail('')
    setError(null)
  }

  const confirmSocialSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!socialDraft || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await signInWithSocialProvider(socialDraft, {
        name: socialName,
        email: socialEmail,
      })
      if (res.redirected) return
      if (res.error) {
        setError(res.error)
        return
      }
      setSocialDraft(null)
      onClose()
      void navigate({ to: '/start' })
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
              {socialDraft
                ? `Tiếp tục với ${SOCIAL_OPTIONS.find(s => s.id === socialDraft)?.label}`
                : mode === 'login'
                  ? 'Đăng nhập Studio'
                  : 'Tạo tài khoản mới'}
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
          {socialDraft ? (
            <form onSubmit={e => void confirmSocialSignIn(e)} className="space-y-3.5">
              <p className="text-xs leading-relaxed text-neutral-600">
                Nhập tên hiển thị &amp; email tài khoản{' '}
                <strong>{SOCIAL_OPTIONS.find(s => s.id === socialDraft)?.label}</strong> của bạn để
                đồng bộ nhân vật vào Studio:
              </p>
              <div>
                <label
                  htmlFor="avnac-social-name"
                  className="mb-1 block text-xs font-semibold text-neutral-700"
                >
                  Tên hiển thị
                </label>
                <input
                  id="avnac-social-name"
                  type="text"
                  required
                  value={socialName}
                  onChange={e => setSocialName(e.target.value)}
                  placeholder="Ví dụ: Huy Nguyễn"
                  className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="avnac-social-email"
                  className="mb-1 block text-xs font-semibold text-neutral-700"
                >
                  Email (tuỳ chọn)
                </label>
                <input
                  id="avnac-social-email"
                  type="email"
                  value={socialEmail}
                  onChange={e => setSocialEmail(e.target.value)}
                  placeholder="ban@gmail.com"
                  className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSocialDraft(null)}
                  className="rounded-full border border-black/10 px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 rounded-full bg-neutral-950 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-neutral-800 disabled:opacity-60"
                >
                  {busy ? 'Đang kết nối...' : 'Xác nhận tiếp tục'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="mb-4 flex rounded-full border border-black/[0.08] bg-neutral-100 p-1">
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

              {/* Social Login / Sign Up Grid */}
              <div className="mb-4 grid grid-cols-2 gap-2">
                {SOCIAL_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void handleSocialClick(opt.id)}
                    className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold shadow-2xs transition-all ${opt.bgClass}`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              <div className="relative mb-4 flex items-center justify-center">
                <span className="h-px w-full bg-black/[0.08]" />
                <span className="bg-white px-2.5 text-[11px] font-medium text-neutral-400">
                  hoặc bằng Email
                </span>
                <span className="h-px w-full bg-black/[0.08]" />
              </div>

              <form onSubmit={e => void handleSubmit(e)} className="space-y-3">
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
                      className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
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
                    className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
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
                    className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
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
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

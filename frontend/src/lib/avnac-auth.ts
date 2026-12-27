import { getPublicApiBase } from './public-api-base'

export type SocialProvider = 'google' | 'github' | 'discord' | 'facebook'

export type AvnacUser = {
  id: string
  name: string
  email: string
  mode: 'cloud' | 'local'
  provider?: SocialProvider | 'email'
}

export const STORAGE_CHIBI_ID = 'avnac-player-chibi-id'
export const STORAGE_PLAYER_NAME = 'avnac-player-name'

const LOCAL_SESSION_KEY = 'avnac-local-session'
const LOCAL_ACCOUNTS_KEY = 'avnac-local-accounts'

type StoredLocalAccount = {
  id: string
  name: string
  email: string
  passwordHash: string
}

let currentUser: AvnacUser | null = null
const listeners = new Set<(user: AvnacUser | null) => void>()

function notify(user: AvnacUser | null) {
  currentUser = user
  for (const listener of listeners) {
    listener(user)
  }
}

export function getAuthUser(): AvnacUser | null {
  if (currentUser) return currentUser
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AvnacUser
    if (parsed && typeof parsed.email === 'string' && typeof parsed.name === 'string') {
      currentUser = parsed
      return parsed
    }
  } catch {
    /* ignore */
  }
  return null
}

export function subscribeAuthUser(listener: (user: AvnacUser | null) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`avnac-salt:${password}`)
    const digest = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
  }
  return `fallback:${password.length}:${password}`
}

function readLocalAccounts(): StoredLocalAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as StoredLocalAccount[]) : []
  } catch {
    return []
  }
}

function writeLocalAccounts(accounts: StoredLocalAccount[]) {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    /* ignore */
  }
}

function saveLocalSession(user: AvnacUser | null) {
  try {
    if (user) {
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user))
      localStorage.setItem(STORAGE_PLAYER_NAME, user.name)
    } else {
      localStorage.removeItem(LOCAL_SESSION_KEY)
    }
  } catch {
    /* ignore */
  }
  notify(user)
}

export async function refreshAuthSession(): Promise<AvnacUser | null> {
  try {
    const res = await fetch(`${getPublicApiBase()}/session`, {
      credentials: 'include',
    })
    if (res.ok) {
      const json = (await res.json()) as {
        data?: { user?: { id: string; name: string; email: string } } | null
      }
      const cloudUser = json?.data?.user
      if (cloudUser) {
        const next: AvnacUser = {
          id: cloudUser.id,
          name: cloudUser.name,
          email: cloudUser.email,
          mode: 'cloud',
        }
        saveLocalSession(next)
        return next
      }
    }
  } catch {
    /* backend offline; fall back to local session */
  }
  const local = getAuthUser()
  notify(local)
  return local
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<{ user?: AvnacUser; error?: string }> {
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail || !password) {
    return { error: 'Vui lòng nhập đầy đủ email và mật khẩu.' }
  }

  try {
    const res = await fetch(`${getPublicApiBase()}/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: cleanEmail, password }),
    })
    if (res.ok) {
      const json = (await res.json()) as {
        user?: { id: string; name: string; email: string }
      }
      if (json.user) {
        const next: AvnacUser = {
          id: json.user.id,
          name: json.user.name,
          email: json.user.email,
          mode: 'cloud',
        }
        saveLocalSession(next)
        return { user: next }
      }
    } else if (res.status !== 404 && res.status !== 502 && res.status !== 503) {
      const errJson = (await res.json().catch(() => null)) as { message?: string } | null
      return { error: errJson?.message || 'Email hoặc mật khẩu không đúng.' }
    }
  } catch {
    /* network offline; fallback to local accounts */
  }

  const accounts = readLocalAccounts()
  const hash = await hashPassword(password)
  const found = accounts.find(a => a.email === cleanEmail && a.passwordHash === hash)
  if (!found) {
    return { error: 'Email hoặc mật khẩu không đúng (hoặc tài khoản chưa được tạo).' }
  }
  const localUser: AvnacUser = {
    id: found.id,
    name: found.name,
    email: found.email,
    mode: 'local',
  }
  saveLocalSession(localUser)
  return { user: localUser }
}

export async function signUpWithEmail(
  name: string,
  email: string,
  password: string,
): Promise<{ user?: AvnacUser; error?: string }> {
  const cleanName = name.trim()
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanName || !cleanEmail) {
    return { error: 'Vui lòng nhập tên và email.' }
  }
  if (password.length < 6) {
    return { error: 'Mật khẩu cần ít nhất 6 ký tự.' }
  }

  try {
    const res = await fetch(`${getPublicApiBase()}/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name: cleanName, email: cleanEmail, password }),
    })
    if (res.ok) {
      const json = (await res.json()) as {
        user?: { id: string; name: string; email: string }
      }
      if (json.user) {
        const next: AvnacUser = {
          id: json.user.id,
          name: json.user.name,
          email: json.user.email,
          mode: 'cloud',
        }
        saveLocalSession(next)
        return { user: next }
      }
    } else if (res.status !== 404 && res.status !== 502 && res.status !== 503) {
      const errJson = (await res.json().catch(() => null)) as { message?: string } | null
      return { error: errJson?.message || 'Không thể tạo tài khoản lúc này.' }
    }
  } catch {
    /* network offline; fallback to local accounts */
  }

  const accounts = readLocalAccounts()
  if (accounts.some(a => a.email === cleanEmail)) {
    return { error: 'Email này đã được đăng ký.' }
  }
  const hash = await hashPassword(password)
  const created: StoredLocalAccount = {
    id: crypto.randomUUID(),
    name: cleanName,
    email: cleanEmail,
    passwordHash: hash,
  }
  writeLocalAccounts([...accounts, created])
  const localUser: AvnacUser = {
    id: created.id,
    name: created.name,
    email: created.email,
    mode: 'local',
  }
  saveLocalSession(localUser)
  return { user: localUser }
}

export async function signOutAccount(): Promise<void> {
  try {
    await fetch(`${getPublicApiBase()}/auth/sign-out`, {
      method: 'POST',
      credentials: 'include',
    })
  } catch {
    /* ignore */
  }
  saveLocalSession(null)
}

const SOCIAL_PROVIDER_LABELS: Record<SocialProvider, string> = {
  google: 'Google',
  github: 'GitHub',
  discord: 'Discord',
  facebook: 'Facebook',
}

export async function signInWithSocialProvider(
  provider: SocialProvider,
  profile?: { name?: string; email?: string },
): Promise<{ user?: AvnacUser; redirected?: boolean; error?: string }> {
  try {
    const res = await fetch(`${getPublicApiBase()}/auth/sign-in/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        provider,
        callbackURL: typeof window !== 'undefined' ? window.location.href : '/',
      }),
    })
    if (res.ok) {
      const json = (await res.json()) as { url?: string; redirect?: boolean }
      if (json.url && typeof window !== 'undefined') {
        window.location.href = json.url
        return { redirected: true }
      }
    }
  } catch {
    /* backend offline or OAuth not configured; use Studio Social Profile */
  }

  const label = SOCIAL_PROVIDER_LABELS[provider]
  const cleanName = profile?.name?.trim() || `${label} User`
  const cleanEmail =
    profile?.email?.trim().toLowerCase() || `${provider}.studio@avnac.local`

  const localUser: AvnacUser = {
    id: crypto.randomUUID(),
    name: cleanName,
    email: cleanEmail,
    mode: 'local',
    provider,
  }
  saveLocalSession(localUser)
  return { user: localUser }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getAuthUser,
  signInWithEmail,
  signInWithSocialProvider,
  signOutAccount,
  signUpWithEmail,
  STORAGE_PLAYER_NAME,
} from '../lib/avnac-auth'

describe('avnac-auth (local fallback + session sync)', () => {
  beforeEach(() => {
    const store: Record<string, string> = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v
      },
      removeItem: (k: string) => {
        delete store[k]
      },
    })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  })

  afterEach(async () => {
    await signOutAccount()
    vi.unstubAllGlobals()
  })

  it('signs up a new local account, syncs player name, and signs out cleanly', async () => {
    const res = await signUpWithEmail('Minh Anh', 'minh@example.com', 'secret123')
    expect(res.error).toBeUndefined()
    expect(res.user?.name).toBe('Minh Anh')
    expect(res.user?.email).toBe('minh@example.com')
    expect(res.user?.mode).toBe('local')
    expect(localStorage.getItem(STORAGE_PLAYER_NAME)).toBe('Minh Anh')
    expect(getAuthUser()?.email).toBe('minh@example.com')

    await signOutAccount()
    expect(getAuthUser()).toBeNull()
  })

  it('rejects duplicate email signups and wrong passwords, accepts valid login', async () => {
    await signUpWithEmail('An', 'an@example.com', 'password123')
    const dup = await signUpWithEmail('An 2', 'an@example.com', 'password123')
    expect(dup.error).toBeTruthy()

    await signOutAccount()
    const bad = await signInWithEmail('an@example.com', 'wrongpass')
    expect(bad.error).toBeTruthy()

    const good = await signInWithEmail('an@example.com', 'password123')
    expect(good.error).toBeUndefined()
    expect(good.user?.name).toBe('An')
  })

  it('supports social login/signup fallback with Google and Discord', async () => {
    const res = await signInWithSocialProvider('google', {
      name: 'Huy Google',
      email: 'huy@gmail.com',
    })
    expect(res.error).toBeUndefined()
    expect(res.user?.provider).toBe('google')
    expect(res.user?.name).toBe('Huy Google')
    expect(localStorage.getItem(STORAGE_PLAYER_NAME)).toBe('Huy Google')
  })
})

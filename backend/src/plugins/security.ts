import { Elysia } from 'elysia'

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
}

export const securityHeadersPlugin = new Elysia({ name: 'security-headers' }).onRequest(
  ({ set }) => {
    for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
      set.headers[header] = value
    }
  },
)

export interface RateLimitRule {
  prefix: string
  maxRequests: number
  windowMs: number
}

export interface RateLimitOptions {
  maxRequests?: number
  windowMs?: number
  rules?: RateLimitRule[]
  skipPaths?: string[]
}

function getClientIp(headers: Headers): string {
  const forwardedFor = headers.get('x-forwarded-for')
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim()
    if (first) return first
  }

  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  return 'local'
}

export function createRateLimitPlugin(options: RateLimitOptions = {}) {
  const defaultMax = options.maxRequests ?? 120
  const defaultWindowMs = options.windowMs ?? 60_000
  const rules = options.rules ?? []
  const skipPaths = new Set(options.skipPaths ?? ['/', '/health'])
  const hits = new Map<string, number[]>()

  return new Elysia({ name: 'rate-limit' }).onRequest(({ request, set }) => {
    const pathname = new URL(request.url).pathname
    if (skipPaths.has(pathname)) {
      return
    }

    const matchedRule = rules.find(
      rule => pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`),
    )
    const maxRequests = matchedRule?.maxRequests ?? defaultMax
    const windowMs = matchedRule?.windowMs ?? defaultWindowMs
    const routeGroup = matchedRule?.prefix ?? 'general'

    const now = Date.now()
    const cutoff = now - windowMs
    const key = `${getClientIp(request.headers)}:${routeGroup}`

    const existing = hits.get(key) ?? []
    const recent = existing.filter(ts => ts > cutoff)

    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
      hits.set(key, recent)

      set.status = 429
      set.headers['Retry-After'] = String(retryAfterSeconds)
      return {
        error: 'Too Many Requests',
        retryAfter: retryAfterSeconds,
      }
    }

    recent.push(now)
    hits.set(key, recent)

    if (hits.size > 10_000) {
      for (const [entryKey, timestamps] of hits.entries()) {
        if (timestamps.length === 0 || (timestamps[timestamps.length - 1] ?? 0) <= cutoff) {
          hits.delete(entryKey)
        }
      }
    }
  })
}

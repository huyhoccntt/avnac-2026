import { cors } from '@elysiajs/cors'
import { node } from '@elysiajs/node'
import { Elysia } from 'elysia'
import { ZodError } from 'zod'
import { auth } from './auth'
import { env } from './config/env'
import { sql } from './db'
import { HttpError } from './lib/http'
import { authPlugin } from './plugins/auth'
import {
  createRateLimitPlugin,
  type RateLimitOptions,
  securityHeadersPlugin,
} from './plugins/security'
import { commentsRoutes } from './routes/comments'
import { documentsRoutes } from './routes/documents'
import { mediaRoutes } from './routes/media'
import { sponsorRoutes } from './routes/sponsor'
import { unsplashRoutes } from './routes/unsplash'

function corsOrigins(value: string): string | string[] {
  const parts = value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  return parts.length <= 1 ? (parts[0] ?? value) : parts
}

const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  maxRequests: 120,
  windowMs: 60_000,
  rules: [
    { prefix: '/auth', maxRequests: 30, windowMs: 60_000 },
    { prefix: '/sponsor/checkout', maxRequests: 30, windowMs: 60_000 },
  ],
}

export interface CreateAppOptions {
  rateLimit?: RateLimitOptions
}

export function createApp(options: CreateAppOptions = {}) {
  return new Elysia({ adapter: node() })
    .use(securityHeadersPlugin)
    .use(createRateLimitPlugin(options.rateLimit ?? DEFAULT_RATE_LIMIT))
    .use(
      cors({
        origin: corsOrigins(env.CORS_ORIGIN),
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      }),
    )
    .use(authPlugin)
    .onError(({ code, error, set }) => {
      if (error instanceof HttpError) {
        set.status = error.status
        return {
          error: error.message,
          details: error.details ?? null,
        }
      }

      if (error instanceof ZodError) {
        set.status = 400
        return {
          error: 'Invalid request payload',
          details: error.issues,
        }
      }

      if (code === 'VALIDATION') {
        set.status = 400
        return {
          error: 'Invalid request payload',
          details: error.message,
        }
      }

      console.error(error)
      set.status = 500
      return {
        error: 'Internal server error',
      }
    })
    .get('/', () => ({
      name: 'avnac-backend',
      status: 'ok',
    }))
    .get('/health', async () => {
      await sql`select 1`
      return {
        status: 'ok',
        database: 'reachable',
      }
    })
    .get('/session', async ({ request }) => {
      const session = await auth.api.getSession({
        headers: request.headers,
      })

      return {
        data: session,
      }
    })
    .use(commentsRoutes)
    .use(documentsRoutes)
    .use(mediaRoutes)
    .use(sponsorRoutes)
    .use(unsplashRoutes)
}

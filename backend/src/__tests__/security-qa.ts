import '../load-env'

import assert from 'node:assert/strict'
import { createApp } from '../app'
import { sql } from '../db'

const EXPECTED_SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cross-origin-opener-policy': 'same-origin',
  'x-dns-prefetch-control': 'off',
}

function assertSecurityHeaders(res: Response, label: string): void {
  for (const [header, expected] of Object.entries(EXPECTED_SECURITY_HEADERS)) {
    const actual = res.headers.get(header)
    assert.equal(actual, expected, `${label}: expected header ${header}=${expected}, got ${actual}`)
  }
}

async function run(): Promise<void> {
  const app = createApp()

  // 1. Security headers on GET / and GET /health
  const rootRes = await app.handle(new Request('http://localhost/'))
  assert.equal(rootRes.status, 200, 'GET / should return 200')
  assertSecurityHeaders(rootRes, 'GET /')

  const healthRes = await app.handle(new Request('http://localhost/health'))
  assertSecurityHeaders(healthRes, 'GET /health')
  const dbReachable = healthRes.status === 200
  console.log(
    `[PASS] Security headers present on GET / and GET /health (dbReachable=${dbReachable})`,
  )

  // 2. SQL injection payloads on GET /documents/:id and PUT /documents/:id
  const sqliPayloads = [
    "' OR '1'='1",
    '1; DROP TABLE document; --',
    'admin\' UNION SELECT * FROM "user"--',
  ]

  for (const payload of sqliPayloads) {
    const encoded = encodeURIComponent(payload)

    const getRes = await app.handle(new Request(`http://localhost/documents/${encoded}`))
    assert.equal(
      getRes.status,
      400,
      `GET /documents/${payload} should return 400, got ${getRes.status}`,
    )
    const getBody = (await getRes.json()) as { error?: string }
    assert.equal(getBody.error, 'Invalid document ID format')
    assertSecurityHeaders(getRes, `GET /documents/${payload}`)

    const putRes = await app.handle(
      new Request(`http://localhost/documents/${encoded}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ document: {}, vectorBoards: {}, vectorBoardDocs: {} }),
      }),
    )
    assert.equal(
      putRes.status,
      400,
      `PUT /documents/${payload} should return 400, got ${putRes.status}`,
    )
    const putBody = (await putRes.json()) as { error?: string }
    assert.equal(putBody.error, 'Invalid document ID format')
  }

  if (dbReachable) {
    const [{ regclass }] = await sql<{ regclass: string | null }[]>`
      select to_regclass('public.document')::text as regclass
    `
    assert.ok(regclass, 'document table must still exist after SQLi attempts')
  }
  console.log('[PASS] SQLi payloads blocked with 400 on GET and PUT /documents/:id')

  // 3. Unauthenticated GET /documents returns 401
  const listRes = await app.handle(new Request('http://localhost/documents'))
  assert.equal(
    listRes.status,
    401,
    `Unauthenticated GET /documents should return 401, got ${listRes.status}`,
  )
  console.log('[PASS] Unauthenticated GET /documents returns 401')

  // 4. Invalid PUT /documents/11111111-1111-4111-8111-111111111111 payload returns 400 (not 500)
  const invalidPutRes = await app.handle(
    new Request('http://localhost/documents/11111111-1111-4111-8111-111111111111', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invalid: true }),
    }),
  )
  assert.equal(
    invalidPutRes.status,
    400,
    `Invalid PUT /documents/11111111-1111-4111-8111-111111111111 should return 400, got ${invalidPutRes.status}`,
  )
  const invalidPutBody = (await invalidPutRes.json()) as { error?: string; details?: unknown }
  assert.equal(invalidPutBody.error, 'Invalid request payload')
  assert.ok(Array.isArray(invalidPutBody.details), 'ZodError details should be an array of issues')
  console.log(
    '[PASS] Invalid PUT /documents/11111111-1111-4111-8111-111111111111 returns 400 with ZodError details',
  )

  // 4b. Oversized payload (> 2 MB) returns 413
  const oversizedString = 'a'.repeat(2 * 1024 * 1024 + 1024)
  const largePutRes = await app.handle(
    new Request('http://localhost/documents/11111111-1111-4111-8111-111111111111', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ document: { blob: oversizedString } }),
    }),
  )
  assert.equal(
    largePutRes.status,
    413,
    `Oversized PUT /documents/11111111-1111-4111-8111-111111111111 should return 413, got ${largePutRes.status}`,
  )
  console.log(
    '[PASS] Oversized PUT /documents/11111111-1111-4111-8111-111111111111 (> 2 MB) returns 413',
  )

  // 5. Rate limiter returns 429 after exceeding threshold, and skips / and /health
  const rateLimitedApp = createApp({
    rateLimit: {
      maxRequests: 3,
      windowMs: 60_000,
      rules: [
        { prefix: '/auth', maxRequests: 2, windowMs: 60_000 },
        { prefix: '/sponsor/checkout', maxRequests: 2, windowMs: 60_000 },
      ],
    },
  })

  // General route group limit = 3
  for (let i = 0; i < 3; i++) {
    const res = await rateLimitedApp.handle(
      new Request('http://localhost/documents/invalid!id', {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }),
    )
    assert.notEqual(res.status, 429, `General request ${i + 1} should not be rate limited`)
  }
  const generalLimitedRes = await rateLimitedApp.handle(
    new Request('http://localhost/documents/invalid!id', {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    }),
  )
  assert.equal(generalLimitedRes.status, 429, '4th general request should return 429')
  const retryAfter = Number(generalLimitedRes.headers.get('retry-after'))
  assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1, 'Retry-After header must be >= 1')
  assertSecurityHeaders(generalLimitedRes, '429 response')

  // Route group /auth limit = 2 (separate bucket from general and separate IP)
  for (let i = 0; i < 2; i++) {
    const res = await rateLimitedApp.handle(
      new Request('http://localhost/auth/get-session', {
        headers: { 'x-forwarded-for': '203.0.113.11' },
      }),
    )
    assert.notEqual(res.status, 429, `/auth request ${i + 1} should not be rate limited`)
  }
  const authLimitedRes = await rateLimitedApp.handle(
    new Request('http://localhost/auth/get-session', {
      headers: { 'x-forwarded-for': '203.0.113.11' },
    }),
  )
  assert.equal(authLimitedRes.status, 429, '3rd /auth request should return 429')

  // Skip / and /health even from a rate-limited IP
  for (let i = 0; i < 5; i++) {
    const res = await rateLimitedApp.handle(
      new Request('http://localhost/', {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }),
    )
    assert.equal(res.status, 200, 'GET / should bypass rate limiting')
  }
  console.log(
    '[PASS] Rate limiter enforces sliding-window limits with Retry-After and skips / & /health',
  )

  // 6. Comments API: SQLi payload in body is safely stored as literal text, CRUD works, invalid UUID returns 400
  const testDocId = '22222222-2222-4222-8222-222222222222'
  const badCommentRes = await app.handle(
    new Request('http://localhost/documents/not-a-uuid/comments'),
  )
  assert.equal(badCommentRes.status, 400, 'Invalid document ID on comments should return 400')

  const sqliCommentBody = "Great layout! '; DROP TABLE document_comment; --"
  const createCommentRes = await app.handle(
    new Request(`http://localhost/documents/${testDocId}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorName: 'Aria',
        authorRole: 'npc',
        npcId: 'aria-director',
        body: sqliCommentBody,
      }),
    }),
  )
  assert.equal(createCommentRes.status, 201, 'Valid comment creation should return 201')
  const createdJson = (await createCommentRes.json()) as { data: { id: string; body: string } }
  assert.equal(createdJson.data.body, sqliCommentBody)

  const patchCommentRes = await app.handle(
    new Request(`http://localhost/documents/${testDocId}/comments/${createdJson.data.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolved: true }),
    }),
  )
  assert.equal(patchCommentRes.status, 200, 'Resolving comment should return 200')

  const deleteCommentRes = await app.handle(
    new Request(`http://localhost/documents/${testDocId}/comments/${createdJson.data.id}`, {
      method: 'DELETE',
    }),
  )
  assert.equal(deleteCommentRes.status, 200, 'Deleting comment should return 200')
  console.log('[PASS] Comments API CRUD & SQLi literal-storage checks passed')

  console.log('\nAll security & SQLi QA checks passed!')
}

run()
  .then(async () => {
    await sql.end({ timeout: 2 })
    process.exit(0)
  })
  .catch(async error => {
    console.error(error)
    await sql.end({ timeout: 2 }).catch(() => {})
    process.exit(1)
  })

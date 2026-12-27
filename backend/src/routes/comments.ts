import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { z } from 'zod'
import { db } from '../db'
import { documentComment } from '../db/schema'
import { HttpError } from '../lib/http'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function assertValidUuid(value: string, label: string): string {
  if (!UUID_REGEX.test(value)) {
    throw new HttpError(400, `Invalid ${label} format`)
  }
  return value
}

function sanitizeText(raw: string): string {
  return Array.from(raw)
    .filter(ch => {
      const code = ch.charCodeAt(0)
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)
    })
    .join('')
    .trim()
}

const createCommentSchema = z.object({
  authorName: z.string().min(1).max(60),
  authorRole: z.enum(['user', 'npc']).default('user'),
  npcId: z.string().min(1).max(64).nullable().optional(),
  targetObjectId: z.string().min(1).max(128).nullable().optional(),
  targetLabel: z.string().min(1).max(120).nullable().optional(),
  body: z.string().min(1).max(1000),
})

const patchCommentSchema = z.object({
  resolved: z.boolean(),
})

export const commentsRoutes = new Elysia({ prefix: '/documents/:id/comments' })
  .get('/', async ({ params, set }) => {
    const documentId = assertValidUuid(params.id, 'document ID')
    const rows = await db
      .select()
      .from(documentComment)
      .where(eq(documentComment.documentId, documentId))
      .orderBy(desc(documentComment.createdAt))

    set.status = 200
    return { data: rows }
  })
  .post('/', async ({ params, body, set }) => {
    const documentId = assertValidUuid(params.id, 'document ID')
    const parsed = createCommentSchema.parse(body)
    const cleanBody = sanitizeText(parsed.body)
    const cleanAuthor = sanitizeText(parsed.authorName)

    if (!cleanBody || !cleanAuthor) {
      throw new HttpError(400, 'Comment author and body must not be empty')
    }

    const [created] = await db
      .insert(documentComment)
      .values({
        id: randomUUID(),
        documentId,
        authorName: cleanAuthor,
        authorRole: parsed.authorRole,
        npcId: parsed.npcId ? sanitizeText(parsed.npcId) : null,
        targetObjectId: parsed.targetObjectId ? sanitizeText(parsed.targetObjectId) : null,
        targetLabel: parsed.targetLabel ? sanitizeText(parsed.targetLabel) : null,
        body: cleanBody,
        resolved: false,
      })
      .returning()

    set.status = 201
    return { data: created }
  })
  .patch('/:commentId', async ({ params, body, set }) => {
    const documentId = assertValidUuid(params.id, 'document ID')
    const commentId = assertValidUuid(params.commentId, 'comment ID')
    const parsed = patchCommentSchema.parse(body)

    const [updated] = await db
      .update(documentComment)
      .set({ resolved: parsed.resolved })
      .where(and(eq(documentComment.id, commentId), eq(documentComment.documentId, documentId)))
      .returning()

    if (!updated) {
      throw new HttpError(404, 'Comment not found')
    }

    set.status = 200
    return { data: updated }
  })
  .delete('/:commentId', async ({ params, set }) => {
    const documentId = assertValidUuid(params.id, 'document ID')
    const commentId = assertValidUuid(params.commentId, 'comment ID')

    const [deleted] = await db
      .delete(documentComment)
      .where(and(eq(documentComment.id, commentId), eq(documentComment.documentId, documentId)))
      .returning({ id: documentComment.id })

    if (!deleted) {
      throw new HttpError(404, 'Comment not found')
    }

    set.status = 200
    return { deleted: true, id: deleted.id }
  })

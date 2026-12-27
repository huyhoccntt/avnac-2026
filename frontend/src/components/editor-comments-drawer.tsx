import { Cancel01Icon, RefreshIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DESIGN_CHECKLIST_ITEMS,
  FONT_PAIRINGS_LIST,
  TREND_IDEAS_LIST,
} from '../data/curated-lists'
import {
  generateNpcCritique,
  type NpcCritiqueContext,
  STUDIO_NPCS,
  type StudioNpc,
} from '../data/studio-npcs'
import {
  createComment,
  type DocumentComment,
  deleteComment,
  fetchComments,
  toggleCommentResolved,
} from '../lib/avnac-comments'
import { idbGetEditorRecord } from '../lib/avnac-editor-idb'
import type { SceneObject } from '../lib/avnac-scene'
import { Button, iconButtonClassName } from './ui/button'
import { Tabs } from './ui/tabs'
import { cx } from './ui/utils'

export type EditorCommentsDrawerProps = {
  open: boolean
  onClose: () => void
  documentId: string
  onCountChange?: (count: number) => void
}

type TargetOption = {
  id: string
  label: string
  shortName: string
}

type CanvasSnapshot = {
  width: number
  height: number
  hasGradientBg: boolean
  objectCount: number
  imageCount: number
  textCount: number
  targets: TargetOption[]
}

const DEFAULT_SNAPSHOT: CanvasSnapshot = {
  width: 1080,
  height: 1080,
  hasGradientBg: false,
  objectCount: 0,
  imageCount: 0,
  textCount: 0,
  targets: [],
}

function formatObjectLabel(obj: SceneObject): TargetOption {
  const customName = obj.name?.trim()
  switch (obj.type) {
    case 'image': {
      const shortName = customName || 'Image'
      return { id: obj.id, label: `Image: ${shortName}`, shortName }
    }
    case 'text': {
      const snippet = customName || obj.text.trim().replace(/\s+/g, ' ') || 'Text'
      const shortName = snippet.length > 28 ? `${snippet.slice(0, 27)}…` : snippet
      return { id: obj.id, label: `Text: ${shortName}`, shortName }
    }
    case 'icon': {
      const shortName = customName || obj.iconName || 'Icon'
      return { id: obj.id, label: `Icon: ${shortName}`, shortName }
    }
    case 'vector-board': {
      const shortName = customName || 'Vector Board'
      return { id: obj.id, label: `Vector: ${shortName}`, shortName }
    }
    case 'group': {
      const shortName = customName || `Group (${obj.children.length})`
      return { id: obj.id, label: `Group: ${shortName}`, shortName }
    }
    default: {
      const typeLabel = obj.type.charAt(0).toUpperCase() + obj.type.slice(1)
      const shortName = customName || typeLabel
      return { id: obj.id, label: `${typeLabel}: ${shortName}`, shortName }
    }
  }
}

function formatTimestamp(iso: string): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.floor((Date.now() - ts) / 1000)
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function getChecklistStorageKey(documentId: string): string {
  return `avnac-checklist-${documentId}`
}

function readChecklistState(documentId: string): Record<string, boolean> {
  if (typeof localStorage === 'undefined' || !documentId) return {}
  try {
    const raw = localStorage.getItem(getChecklistStorageKey(documentId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'boolean') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

function writeChecklistState(documentId: string, state: Record<string, boolean>): void {
  if (typeof localStorage === 'undefined' || !documentId) return
  try {
    localStorage.setItem(getChecklistStorageKey(documentId), JSON.stringify(state))
  } catch {
    // Ignore storage errors
  }
}

export default function EditorCommentsDrawer({
  open,
  onClose,
  documentId,
  onCountChange,
}: EditorCommentsDrawerProps) {
  const [activeTab, setActiveTab] = useState<'comments' | 'lists'>('comments')
  const [comments, setComments] = useState<DocumentComment[]>([])
  const [loadingComments, setLoadingComments] = useState(false)
  const [snapshot, setSnapshot] = useState<CanvasSnapshot>(DEFAULT_SNAPSHOT)
  const [refreshingCanvas, setRefreshingCanvas] = useState(false)
  const [selectedTargetId, setSelectedTargetId] = useState('')
  const [authorName, setAuthorName] = useState('Designer')
  const [commentBody, setCommentBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [busyNpcId, setBusyNpcId] = useState<string | null>(null)
  const [busyCommentId, setBusyCommentId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() =>
    readChecklistState(documentId),
  )

  const npcById = useMemo(() => {
    const map = new Map<string, StudioNpc>()
    for (const npc of STUDIO_NPCS) {
      map.set(npc.id, npc)
    }
    return map
  }, [])

  const selectedTarget = useMemo(
    () => snapshot.targets.find(t => t.id === selectedTargetId) ?? null,
    [snapshot.targets, selectedTargetId],
  )

  useEffect(() => {
    setChecklist(readChecklistState(documentId))
  }, [documentId])

  useEffect(() => {
    onCountChange?.(comments.length)
  }, [comments.length, onCountChange])

  const loadComments = useCallback(async () => {
    if (!documentId) return
    setLoadingComments(true)
    try {
      const list = await fetchComments(documentId)
      setComments(list)
    } finally {
      setLoadingComments(false)
    }
  }, [documentId])

  const refreshCanvasSnapshot = useCallback(async () => {
    if (!documentId) return
    setRefreshingCanvas(true)
    try {
      const record = await idbGetEditorRecord(documentId)
      if (!record) {
        setSnapshot(DEFAULT_SNAPSHOT)
        return
      }
      const doc = record.document
      const activePage =
        doc.pages.find(p => p.id === doc.activePageId) ?? {
          artboard: doc.artboard,
          bg: doc.bg,
          objects: doc.objects,
        }
      const objects = activePage.objects ?? []
      const targets = objects.map(formatObjectLabel)
      setSnapshot({
        width: activePage.artboard.width,
        height: activePage.artboard.height,
        hasGradientBg: activePage.bg.type === 'gradient',
        objectCount: objects.length,
        imageCount: objects.filter(o => o.type === 'image').length,
        textCount: objects.filter(o => o.type === 'text').length,
        targets,
      })
      setSelectedTargetId(prev => (prev && targets.some(t => t.id === prev) ? prev : ''))
    } catch {
      // Keep previous snapshot on transient IDB errors
    } finally {
      setRefreshingCanvas(false)
    }
  }, [documentId])

  useEffect(() => {
    void loadComments()
  }, [loadComments])

  useEffect(() => {
    if (!open) return
    void loadComments()
    void refreshCanvasSnapshot()
  }, [open, loadComments, refreshCanvasSnapshot])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const handleNpcReview = async (npc: StudioNpc) => {
    if (busyNpcId || !documentId) return
    setBusyNpcId(npc.id)
    setErrorMessage(null)
    try {
      const context: NpcCritiqueContext = {
        objectCount: snapshot.objectCount,
        imageCount: snapshot.imageCount,
        textCount: snapshot.textCount,
        hasGradientBg: snapshot.hasGradientBg,
        width: snapshot.width,
        height: snapshot.height,
        targetObjectName: selectedTarget?.shortName,
      }
      const critique = generateNpcCritique(npc, context)
      const created = await createComment(documentId, {
        authorName: npc.name,
        authorRole: 'npc',
        npcId: npc.id,
        targetObjectId: selectedTarget?.id ?? null,
        targetLabel: selectedTarget?.label ?? null,
        body: critique,
      })
      setComments(prev => [created, ...prev.filter(c => c.id !== created.id)])
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not post NPC review.')
    } finally {
      setBusyNpcId(null)
    }
  }

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedBody = commentBody.trim()
    if (!trimmedBody || submitting || !documentId) return
    setSubmitting(true)
    setErrorMessage(null)
    try {
      const created = await createComment(documentId, {
        authorName: authorName.trim() || 'Designer',
        authorRole: 'user',
        targetObjectId: selectedTarget?.id ?? null,
        targetLabel: selectedTarget?.label ?? null,
        body: trimmedBody,
      })
      setComments(prev => [created, ...prev.filter(c => c.id !== created.id)])
      setCommentBody('')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not post comment.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleResolved = async (comment: DocumentComment) => {
    if (busyCommentId) return
    setBusyCommentId(comment.id)
    try {
      const updated = await toggleCommentResolved(documentId, comment.id, !comment.resolved)
      if (updated) {
        setComments(prev => prev.map(c => (c.id === comment.id ? updated : c)))
      }
    } finally {
      setBusyCommentId(null)
    }
  }

  const handleDeleteComment = async (commentId: string) => {
    if (busyCommentId) return
    setBusyCommentId(commentId)
    try {
      const ok = await deleteComment(documentId, commentId)
      if (ok) {
        setComments(prev => prev.filter(c => c.id !== commentId))
      }
    } finally {
      setBusyCommentId(null)
    }
  }

  const handleToggleChecklistItem = (id: string) => {
    setChecklist(prev => {
      const next = { ...prev, [id]: !prev[id] }
      writeChecklistState(documentId, next)
      return next
    })
  }

  if (!open) return null

  const completedChecklistCount = DESIGN_CHECKLIST_ITEMS.filter(item => checklist[item.id]).length

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="NPCs and Comments"
        className="relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-black/[0.08] bg-white shadow-[-16px_0_48px_rgba(15,23,42,0.12)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.08] px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="m-0 text-sm font-semibold text-neutral-950">Studio Review</h2>
            <p className="m-0 mt-0.5 text-xs text-neutral-500">
              {snapshot.width}×{snapshot.height} · {snapshot.objectCount} layer
              {snapshot.objectCount === 1 ? '' : 's'} ({snapshot.imageCount} img,{' '}
              {snapshot.textCount} text)
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshCanvasSnapshot()}
              disabled={refreshingCanvas}
              className={iconButtonClassName({
                size: 'sm',
                variant: 'ghost',
                className: 'rounded-full text-neutral-600',
              })}
              title="Refresh canvas layers"
              aria-label="Refresh canvas layers"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                size={16}
                strokeWidth={1.75}
                className={refreshingCanvas ? 'animate-spin' : ''}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              className={iconButtonClassName({
                size: 'sm',
                variant: 'ghost',
                className: 'rounded-full text-neutral-600',
              })}
              aria-label="Close drawer"
              title="Close"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={17} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={val => setActiveTab(val === 'lists' ? 'lists' : 'comments')}
          items={[
            {
              id: 'comments',
              label: `NPCs & Comments${comments.length > 0 ? ` (${comments.length})` : ''}`,
            },
            {
              id: 'lists',
              label: 'Lists',
            },
          ]}
          className="px-2"
        />

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {activeTab === 'comments' ? (
            <div className="flex flex-col gap-5">
              {/* Target Selector */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="avnac-comment-target"
                  className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500"
                >
                  Review target
                </label>
                <select
                  id="avnac-comment-target"
                  value={selectedTargetId}
                  onChange={e => setSelectedTargetId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-black/[0.1] bg-neutral-50/70 px-3 text-[13px] font-medium text-neutral-900 outline-none transition focus:border-neutral-900 focus:bg-white"
                >
                  <option value="">Whole artwork</option>
                  {snapshot.targets.map(target => (
                    <option key={target.id} value={target.id}>
                      {target.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Studio NPCs 2x2 Grid */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
                    Studio NPCs
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    {selectedTarget ? `Focusing: ${selectedTarget.shortName}` : 'Full canvas'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {STUDIO_NPCS.map(npc => (
                    <div
                      key={npc.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-black/[0.08] bg-neutral-50/70 p-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm"
                          style={{ backgroundColor: `${npc.accentColor}1a` }}
                          aria-hidden="true"
                        >
                          {npc.avatarEmoji}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-neutral-900">
                            {npc.name}
                          </div>
                          <div className="line-clamp-2 text-[11px] leading-tight text-neutral-500">
                            {npc.role}
                          </div>
                        </div>
                      </div>
                      <Button
                        size="xs"
                        variant="secondary"
                        fullWidth
                        disabled={busyNpcId !== null}
                        onClick={() => void handleNpcReview(npc)}
                      >
                        {busyNpcId === npc.id ? 'Reviewing…' : 'Review'}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {/* User Comment Form */}
              <form
                onSubmit={e => void handleSubmitComment(e)}
                className="flex flex-col gap-2.5 rounded-2xl border border-black/[0.08] bg-neutral-50/60 p-3"
              >
                <div className="flex items-center gap-2">
                  <label htmlFor="avnac-comment-author" className="sr-only">
                    Author name
                  </label>
                  <input
                    id="avnac-comment-author"
                    type="text"
                    value={authorName}
                    onChange={e => setAuthorName(e.target.value)}
                    placeholder="Designer"
                    maxLength={60}
                    className="h-8 w-full rounded-lg border border-black/[0.08] bg-white px-2.5 text-[12.5px] font-medium text-neutral-900 outline-none focus:border-neutral-900"
                  />
                </div>
                <label htmlFor="avnac-comment-body" className="sr-only">
                  Comment
                </label>
                <textarea
                  id="avnac-comment-body"
                  value={commentBody}
                  onChange={e => setCommentBody(e.target.value)}
                  placeholder={
                    selectedTarget
                      ? `Leave a note on ${selectedTarget.shortName}…`
                      : 'Leave a note on this artwork…'
                  }
                  rows={2}
                  maxLength={1000}
                  className="w-full resize-none rounded-lg border border-black/[0.08] bg-white px-2.5 py-2 text-[13px] text-neutral-900 outline-none focus:border-neutral-900"
                />
                {errorMessage ? (
                  <p className="m-0 text-xs font-medium text-red-600">{errorMessage}</p>
                ) : null}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="xs"
                    variant="primary"
                    disabled={submitting || !commentBody.trim()}
                  >
                    {submitting ? 'Posting…' : 'Post comment'}
                  </Button>
                </div>
              </form>

              {/* Comment Feed */}
              <div className="flex flex-col gap-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
                  Comments ({comments.length})
                </span>
                {loadingComments && comments.length === 0 ? (
                  <p className="m-0 py-4 text-center text-xs text-neutral-500">
                    Loading comments…
                  </p>
                ) : comments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-black/[0.1] px-4 py-6 text-center">
                    <p className="m-0 text-[13px] font-medium text-neutral-700">No comments yet</p>
                    <p className="m-0 mt-1 text-xs text-neutral-500">
                      Ask a studio NPC for a critique or leave your own note above.
                    </p>
                  </div>
                ) : (
                  comments.map(comment => {
                    const npc = comment.npcId ? npcById.get(comment.npcId) : undefined
                    const isNpc = comment.authorRole === 'npc'
                    return (
                      <div
                        key={comment.id}
                        className={cx(
                          'flex flex-col gap-2 rounded-2xl border p-3 transition-opacity',
                          comment.resolved
                            ? 'border-black/[0.06] bg-neutral-50/70 opacity-70'
                            : 'border-black/[0.08] bg-white',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            {npc ? (
                              <span className="text-sm" aria-hidden="true">
                                {npc.avatarEmoji}
                              </span>
                            ) : null}
                            <span className="truncate text-[13px] font-semibold text-neutral-900">
                              {comment.authorName}
                            </span>
                            <span
                              className={cx(
                                'inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                                isNpc
                                  ? 'bg-violet-100 text-violet-800'
                                  : 'bg-neutral-100 text-neutral-600',
                              )}
                              style={
                                isNpc && npc
                                  ? {
                                      backgroundColor: `${npc.accentColor}20`,
                                      color: npc.accentColor,
                                    }
                                  : undefined
                              }
                            >
                              {isNpc ? 'NPC' : 'User'}
                            </span>
                          </div>
                          <span className="shrink-0 text-[11px] text-neutral-400">
                            {formatTimestamp(comment.createdAt)}
                          </span>
                        </div>

                        {comment.targetLabel ? (
                          <div>
                            <span className="inline-flex max-w-full items-center truncate rounded-md border border-black/[0.07] bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                              On: {comment.targetLabel}
                            </span>
                          </div>
                        ) : null}

                        <p
                          className={cx(
                            'm-0 whitespace-pre-wrap text-[13px] leading-relaxed text-neutral-800',
                            comment.resolved && 'line-through text-neutral-500',
                          )}
                        >
                          {comment.body}
                        </p>

                        <div className="flex items-center justify-end gap-1.5 pt-0.5">
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={busyCommentId === comment.id}
                            onClick={() => void handleToggleResolved(comment)}
                          >
                            {comment.resolved ? 'Reopen' : 'Resolve'}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            disabled={busyCommentId === comment.id}
                            onClick={() => void handleDeleteComment(comment.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {/* Pre-Export Checklist */}
              <section className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
                    Pre-Export Checklist
                  </h3>
                  <span className="text-[11px] font-medium text-neutral-500">
                    {completedChecklistCount}/{DESIGN_CHECKLIST_ITEMS.length} done
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {DESIGN_CHECKLIST_ITEMS.map(item => {
                    const checked = Boolean(checklist[item.id])
                    return (
                      <label
                        key={item.id}
                        className={cx(
                          'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-colors',
                          checked
                            ? 'border-emerald-200/80 bg-emerald-50/40'
                            : 'border-black/[0.08] bg-white hover:bg-neutral-50/60',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleChecklistItem(item.id)}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-black/20 accent-neutral-900"
                        />
                        <div className="min-w-0">
                          <div
                            className={cx(
                              'text-[13px] font-medium text-neutral-900',
                              checked && 'line-through text-neutral-500',
                            )}
                          >
                            {item.label}
                          </div>
                          <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-neutral-500">
                            {item.hint}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </section>

              {/* 2026 Font Pairings */}
              <section className="flex flex-col gap-2.5">
                <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
                  2026 Font Pairings
                </h3>
                <div className="flex flex-col gap-2">
                  {FONT_PAIRINGS_LIST.map(pair => (
                    <div
                      key={pair.id}
                      className="rounded-xl border border-black/[0.08] bg-neutral-50/60 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-neutral-900">
                          {pair.title}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium text-neutral-600 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                          {pair.headingFont} + {pair.bodyFont}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-neutral-500">
                        {pair.vibe}
                      </div>
                      <div className="mt-2 rounded-lg border border-black/[0.05] bg-white px-2.5 py-2">
                        <div className="text-[13px] font-semibold text-neutral-900">
                          {pair.sampleHeading}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-neutral-600">
                          {pair.sampleBody}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2026 Composition Ideas */}
              <section className="flex flex-col gap-2.5">
                <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">
                  2026 Composition Ideas
                </h3>
                <div className="flex flex-col gap-2">
                  {TREND_IDEAS_LIST.map(idea => (
                    <div
                      key={idea.id}
                      className="rounded-xl border border-black/[0.08] bg-white p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-neutral-900">
                          {idea.title}
                        </span>
                        <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10.5px] font-medium text-neutral-600">
                          {idea.trend}
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-xs leading-relaxed text-neutral-600">
                        {idea.tip}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

import type { ColumnChapter, ColumnChapterPublishStatus, ColumnDraft, ColumnMemberLevelCode, ManagedColumn } from '../types/columns'
import { COLUMN_MEMBER_LEVEL_OPTIONS } from '../types/columns'
import { emptyContent, normalizeContent } from './richContent'

const LEVEL_CODES = new Set(COLUMN_MEMBER_LEVEL_OPTIONS.map((item) => item.value))

export function normalizeColumnLevel(value: unknown): ColumnMemberLevelCode {
  return LEVEL_CODES.has(value as ColumnMemberLevelCode) ? (value as ColumnMemberLevelCode) : 'normal'
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function safeContent(value: unknown) {
  try { return normalizeContent(value ?? emptyContent()) } catch { return emptyContent() }
}

function pickPublishStatus(value: unknown): ColumnChapterPublishStatus {
  return value === 'draft' || value === 'published' ? value : 'published'
}

/** 从后台原始草稿（可能含 course*）规范化为编辑页使用的 ColumnDraft。 */
export function normalizeColumnDraft(raw: unknown): ColumnDraft {
  const source = asRecord(raw)
  const courseTitle = asString(source.courseTitle)
  const courseSummary = asString(source.courseSummary)
  const courseCoverUrl = asString(source.courseCoverUrl)
  const title = courseTitle || asString(source.title)
  const summary = courseSummary || asString(source.summary)
  const coverUrl = courseCoverUrl || asString(source.coverUrl)
  const content = source.courseContent != null ? safeContent(source.courseContent) : safeContent(source.content)
  const rawChapters = Array.isArray(source.courseChapters)
    ? source.courseChapters
    : Array.isArray(source.chapters)
      ? source.chapters
      : []
  let carouselUrls = Array.isArray(source.carouselUrls)
    ? source.carouselUrls.map((item) => asString(item)).filter(Boolean).slice(0, 5)
    : []
  if (!carouselUrls.length && coverUrl) carouselUrls = [coverUrl]

  const chapters: ColumnChapter[] = rawChapters.map((item, index) => {
    const chapter = asRecord(item)
    const publishStatus = pickPublishStatus(chapter.publishStatus)
    const publishedRaw = chapter.published != null && typeof chapter.published === 'object' ? asRecord(chapter.published) : null
    return {
      id: asString(chapter.id) || crypto.randomUUID(),
      title: asString(chapter.title),
      summary: asString(chapter.summary),
      type: chapter.type === 'video' ? 'video' : 'article',
      order: typeof chapter.order === 'number' ? chapter.order : index + 1,
      accessibility: 'column-required' as const,
      requireMemberLevel: normalizeColumnLevel(chapter.requireMemberLevel),
      content: safeContent(chapter.content),
      videoUrl: asString(chapter.videoUrl),
      posterUrl: asString(chapter.posterUrl),
      publishStatus,
      published: publishedRaw
        ? {
            title: asOptionalString(publishedRaw.title),
            summary: asOptionalString(publishedRaw.summary),
            type: publishedRaw.type === 'video' || publishedRaw.type === 'article' ? publishedRaw.type : undefined,
            content: publishedRaw.content != null ? safeContent(publishedRaw.content) : undefined,
            videoUrl: asOptionalString(publishedRaw.videoUrl),
            posterUrl: asOptionalString(publishedRaw.posterUrl),
            requireMemberLevel: publishedRaw.requireMemberLevel != null ? normalizeColumnLevel(publishedRaw.requireMemberLevel) : undefined,
          }
        : undefined,
      hasUnpublishedChanges: typeof chapter.hasUnpublishedChanges === 'boolean' ? chapter.hasUnpublishedChanges : undefined,
    }
  })

  return {
    columnId: asString(source.columnId) || crypto.randomUUID(),
    productId: asString(source.productId),
    title,
    summary,
    coverUrl: carouselUrls[0] || coverUrl,
    carouselUrls,
    content,
    chapters,
  }
}

export function normalizeManagedColumn(raw: unknown): ManagedColumn {
  const row = asRecord(raw)
  const draft = normalizeColumnDraft(row.draft ?? row)
  const publication = row.publication != null && typeof row.publication === 'object'
    ? (() => {
        const pub = asRecord(row.publication)
        // 真实目录接口曾只返回 { publishedAt, offlineAt }；不能把整个 pub 当成 column
        const rawColumn = pub.column != null && typeof pub.column === 'object' ? pub.column : null
        return {
          revision: typeof pub.revision === 'number' ? pub.revision : 0,
          publishedAt: asString(pub.publishedAt),
          draftVersion: typeof pub.draftVersion === 'number' ? pub.draftVersion : 0,
          column: normalizeColumnDraft(rawColumn ?? {
            columnId: draft.columnId,
            productId: draft.productId,
            title: '',
            summary: '',
            coverUrl: '',
            carouselUrls: [],
            content: emptyContent(),
            chapters: [],
          }),
        }
      })()
    : null
  const status = row.status === 'published' || row.status === 'offline' || row.status === 'draft'
    ? row.status
    : publication ? 'published' : 'draft'
  return {
    draft,
    version: typeof row.version === 'number' ? row.version : 1,
    status,
    publication,
  }
}

/** 列表上判断课时是否有未发布修改。 */
export function chapterHasUnpublishedChanges(chapter: ColumnChapter): boolean {
  if (typeof chapter.hasUnpublishedChanges === 'boolean') return chapter.hasUnpublishedChanges
  if ((chapter.publishStatus ?? 'published') !== 'published') return false
  if (!chapter.published) return false
  const snap = chapter.published
  return (
    (snap.title ?? '') !== (chapter.title ?? '')
    || (snap.summary ?? '') !== (chapter.summary ?? '')
    || (snap.type ?? chapter.type) !== chapter.type
    || (snap.videoUrl ?? '') !== (chapter.videoUrl ?? '')
    || (snap.posterUrl ?? '') !== (chapter.posterUrl ?? '')
    || (snap.requireMemberLevel ?? chapter.requireMemberLevel) !== chapter.requireMemberLevel
    || JSON.stringify(snap.content ?? null) !== JSON.stringify(chapter.content ?? null)
  )
}


/** 专栏是否有未发布到小程序的修改（头部或已发布课时）。 */
export function columnHasUnpublishedChanges(column: ManagedColumn): boolean {
  if (!column.publication) return column.status === 'draft'
  const draft = column.draft
  const published = column.publication.column
  if ((draft.title ?? '') !== (published.title ?? '')) return true
  if ((draft.summary ?? '') !== (published.summary ?? '')) return true
  if ((draft.coverUrl ?? '') !== (published.coverUrl ?? '')) return true
  if (JSON.stringify(draft.carouselUrls ?? []) !== JSON.stringify(published.carouselUrls ?? [])) return true
  if (JSON.stringify(draft.content ?? null) !== JSON.stringify(published.content ?? null)) return true
  const draftPublished = draft.chapters.filter((chapter) => (chapter.publishStatus ?? 'published') === 'published')
  const pubChapters = published.chapters ?? []
  if (draftPublished.length !== pubChapters.length) return true
  for (let i = 0; i < draftPublished.length; i += 1) {
    const current = draftPublished[i]
    const live = pubChapters[i]
    if (!live || live.id !== current.id) return true
    if (chapterHasUnpublishedChanges(current)) return true
  }
  // 仍有未发布课时草稿时，也算有未发布修改
  if (draft.chapters.some((chapter) => (chapter.publishStatus ?? 'published') === 'draft')) return true
  return false
}

export function syncColumnCover(carouselUrls: string[], coverUrl: string): string {
  return carouselUrls.find(Boolean) || coverUrl || ''
}

import * as api from '../../api'
import { AnnouncementError, type AnnouncementCatalog, type AnnouncementDraft, type AnnouncementMutation, type AnnouncementStats, type ManagedAnnouncement } from '../../types/announcements'
import { arr, asPage, bool, mapHqError, mutationBody, num, record, str, stringList, nullableStr, unwrapData } from './bridge'

const emptyRich = { version: 1 as const, format: 'nodes' as const, nodes: [] as never[] }

function mapDraft(raw: unknown): AnnouncementDraft {
  const r = record(raw)
  const content = record(r.content)
  return {
    id: str(r.id || r.announcementId || r.draftId),
    title: str(r.title),
    summary: str(r.summary),
    content: {
      version: 1,
      format: 'nodes',
      nodes: arr(content.nodes ?? r.nodes) as never[],
    },
    coverUrl: str(r.coverUrl || r.cover),
    coverAssetId: nullableStr(r.coverAssetId) || null,
    pinned: bool(r.pinned),
    audience: stringList(r.audience || r.roles) as AnnouncementDraft['audience'],
    publishAt: nullableStr(r.publishAt || r.scheduledAt),
  }
}

export function mapManagedAnnouncement(raw: unknown): ManagedAnnouncement {
  const r = record(raw)
  const draft = mapDraft(r.draft ?? r)
  const statusRaw = str(r.status, 'draft').toLowerCase()
  const status = (['draft', 'scheduled', 'published', 'offline'].includes(statusRaw) ? statusRaw : 'draft') as ManagedAnnouncement['status']
  const publicationRaw = r.publication
  const publication = publicationRaw == null ? null : (() => {
    const p = record(publicationRaw)
    return {
      revision: num(p.revision, 1),
      publishedAt: str(p.publishedAt || p.createdAt),
      value: mapDraft(p.value ?? p.draft ?? p),
    }
  })()
  return { draft, version: num(r.version, 1), status, publication }
}

function mapAudit(raw: unknown) {
  const r = record(raw)
  return {
    id: str(r.id || r.operationId),
    announcementId: str(r.announcementId || r.targetId),
    action: str(r.action, 'save') as never,
    reason: str(r.reason),
    operatorName: str(r.operatorName || r.operator),
    requestId: str(r.requestId),
    occurredAt: str(r.occurredAt || r.createdAt),
    beforeVersion: num(r.beforeVersion),
    afterVersion: num(r.afterVersion ?? r.version),
  }
}

export function mapAnnouncementCatalog(raw: unknown, listItems: unknown[] = []): AnnouncementCatalog {
  const r = record(raw)
  const itemsSrc = arr(r.items).length ? arr(r.items) : listItems
  return {
    items: itemsSrc.map(mapManagedAnnouncement),
    audit: arr(r.audit).map(mapAudit),
  }
}

export function mapAnnouncementStats(raw: unknown): AnnouncementStats {
  const r = record(raw)
  return {
    targetCount: num(r.targetCount ?? r.total),
    readCount: num(r.readCount),
    unreadCount: num(r.unreadCount),
    available: bool(r.available, true),
    recipients: arr(r.recipients).map((item) => {
      const row = record(item)
      return {
        accountId: str(row.accountId || row.id),
        nickname: str(row.nickname || row.name),
        phone: str(row.phone || row.mobile),
        roles: stringList(row.roles || row.audience) as never[],
        firstReadAt: nullableStr(row.firstReadAt),
      }
    }),
  }
}

export async function realAnnouncementCatalog() {
  try {
    const [catalog, list] = await Promise.all([
      unwrapData(await api.getAnnouncementsCatalog()),
      unwrapData(await api.getAnnouncements({ page: 1, pageSize: 100 })),
    ])
    return { ...mapAnnouncementCatalog(catalog, asPage(list).items), mockOnly: false }
  } catch (error) { return mapHqError(error, AnnouncementError) }
}

export async function realAnnouncementStats(id: string) {
  try {
    return { ...mapAnnouncementStats(await unwrapData(await api.getAnnouncementsByAnnouncementId({ announcementId: id }))), mockOnly: false }
  } catch (error) { return mapHqError(error, AnnouncementError) }
}

export async function realAnnouncementMutate(input: AnnouncementMutation) {
  try {
    const announcementId = str(input.id || (input.action === 'save' ? input.value.id : ''))
    const isCreate = input.action === 'save' && !announcementId
    const action = input.action === 'save' ? (isCreate ? 'create' : 'save') : input.action
    const draft = input.action === 'save' ? record(input.value) : {}
    const body = mutationBody({
      action,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      version: input.version,
      ...(input.action === 'save'
        ? {
            title: draft.title,
            summary: draft.summary,
            content: draft.content,
            audience: draft.audience,
            coverUrl: str(draft.coverUrl),
            coverAssetId: str(draft.coverUrl) ? (nullableStr(draft.coverAssetId) || null) : null,
            pinned: bool(draft.pinned),
            publishAt: draft.publishAt ?? null,
          }
        : {}),
      ...(!isCreate && announcementId ? { announcementId } : {}),
    })
    if (isCreate) {
      await unwrapData(await api.postAnnouncementsMutate(body as never))
    } else {
      await unwrapData(await api.postAnnouncementsByAnnouncementIdMutate({ announcementId }, body as never))
    }
    return realAnnouncementCatalog()
  } catch (error) { return mapHqError(error, AnnouncementError) }
}

/** 公告封面/正文插图走一次 POST /assets。优先 purpose=announcement，现网不识别时回退 generic。 */
export async function realAnnouncementUpload(file: File) {
  try {
    const { realUploadAssetWithPurposeFallback } = await import('./assets')
    const { ANNOUNCEMENT_UPLOAD_PURPOSES } = await import('../../types/hq/assets')
    return await realUploadAssetWithPurposeFallback(file, ANNOUNCEMENT_UPLOAD_PURPOSES)
  } catch (error) { return mapHqError(error, AnnouncementError) }
}

export function realAnnouncementAssetUrl(url: string) { return url }

void emptyRich

import * as api from '../../api'
import { ApiError } from '../../api/client'
import {
  PromoMaterialError,
  resolvePromoCatalogLinkFields,
  type PromoMaterialCatalog,
  type PromoMaterialDetail,
  type PromoMaterialErrorCode,
  type PromoMaterialList,
  type PromoMaterialMutation,
  type PromoMaterialMutationResult,
  type PromoMaterialQuery,
  type PromoMaterialStatus,
  type PromoMaterialTemplate,
  type PromoMaterialType,
} from '../../types/promo-materials'
import { arr, asPage, bool, mapHqError, mutationBody, num, record, str, stringList, nullableStr, unwrapData } from './bridge'

const ERROR_CODES: PromoMaterialErrorCode[] = [
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID_INPUT',
  'INVALID_STATE',
  'VERSION_CONFLICT',
  'IDEMPOTENCY_CONFLICT',
  'QR_REGION_REQUIRED',
  'QR_SLOT_REQUIRED',
  'QR_REGION_INVALID',
]

const TYPE_LABELS: { id: PromoMaterialType; label: string }[] = [
  { id: 'image', label: '图片素材' },
  { id: 'article', label: '图文素材' },
  { id: 'video', label: '视频素材' },
]

const STATUS_LABELS: { value: PromoMaterialStatus; label: string }[] = [
  { value: 'DRAFT', label: '草稿' },
  { value: 'PUBLISHED', label: '已发布' },
  { value: 'OFFLINE', label: '已下线' },
]

function mapPromoError(error: unknown): never {
  if (error instanceof ApiError) {
    const raw = record(error.response as unknown)
    const errorCode = str(raw.errorCode)
    if (ERROR_CODES.includes(errorCode as PromoMaterialErrorCode)) {
      throw new PromoMaterialError(errorCode as PromoMaterialErrorCode, error.message || '操作失败')
    }
  }
  return mapHqError(error, PromoMaterialError)
}

function mapType(raw: unknown): PromoMaterialType {
  const typeRaw = str(raw, 'image').toLowerCase()
  return typeRaw === 'article' || typeRaw === 'video' ? typeRaw : 'image'
}

/** 只认 DRAFT / PUBLISHED / OFFLINE；绝不把资料中心的 online 当成 PUBLISHED。 */
function mapStatus(raw: unknown): PromoMaterialStatus {
  const statusRaw = str(raw, 'DRAFT').toUpperCase()
  if (statusRaw === 'PUBLISHED' || statusRaw === 'OFFLINE' || statusRaw === 'DRAFT') return statusRaw
  return 'DRAFT'
}

export function mapPromoTemplate(raw: unknown): PromoMaterialTemplate {
  const r = record(raw)
  const type = mapType(r.type)
  const status = mapStatus(r.status)
  const article = r.articleContent == null ? null : {
    version: 1 as const,
    format: 'nodes' as const,
    nodes: arr(record(r.articleContent).nodes) as never[],
  }
  const qr = r.qrRegion == null ? null : (() => {
    const q = record(r.qrRegion)
    return { x: num(q.x), y: num(q.y), width: num(q.width), height: num(q.height) }
  })()
  const ops = stringList(r.partnerOperations) as PromoMaterialTemplate['partnerOperations']
  return {
    materialId: str(r.materialId),
    title: str(r.title, '未命名素材'),
    type,
    categoryId: str(r.categoryId),
    categoryName: str(r.categoryName),
    status,
    coverUrl: str(r.coverUrl),
    mediaUrl: str(r.mediaUrl),
    posterUrl: nullableStr(r.posterUrl),
    summary: str(r.summary),
    articleContent: article,
    qrSlotAtEnd: bool(r.qrSlotAtEnd),
    qrRegion: qr,
    mediaWidth: num(r.mediaWidth),
    mediaHeight: num(r.mediaHeight),
    videoDeliveryMode: str(r.videoDeliveryMode) === 'INTERACTIVE_H5' ? 'INTERACTIVE_H5' : null,
    h5RouteReady: bool(r.h5RouteReady),
    h5RouteNote: str(r.h5RouteNote),
    shareUrlTemplate: str(r.shareUrlTemplate),
    partnerOperations: ops,
    composedAssetForbidden: true,
    version: num(r.version, 0),
    updatedAt: str(r.updatedAt),
    publishedAt: nullableStr(r.publishedAt),
    mockOnly: false,
    allowedActions: stringList(r.allowedActions) as PromoMaterialTemplate['allowedActions'],
  }
}

function mapAudit(raw: unknown) {
  const r = record(raw)
  return {
    operationId: str(r.operationId || r.id),
    requestId: str(r.requestId),
    action: str(r.action, 'save') as never,
    targetId: str(r.targetId || r.materialId),
    before: str(r.before),
    after: str(r.after),
    reason: str(r.reason),
    operatorId: str(r.operatorId),
    operatorName: str(r.operatorName || r.operator),
    occurredAt: str(r.occurredAt || r.createdAt),
    beforeVersion: num(r.beforeVersion),
    afterVersion: num(r.afterVersion ?? r.version),
  }
}

export function mapPromoCatalog(raw: unknown): PromoMaterialCatalog {
  const r = record(raw)
  const types = arr(r.types).length
    ? arr(r.types).map((item) => {
        const row = record(item)
        return { id: mapType(row.id || row.type), label: str(row.label || row.name) }
      })
    : TYPE_LABELS
  const statuses = arr(r.statuses).length
    ? arr(r.statuses).map((item) => {
        const row = record(item)
        return { value: mapStatus(row.value || row.id || row.status), label: str(row.label || row.name) }
      })
    : STATUS_LABELS
  return {
    categories: arr(r.categories).map((item) => {
      const row = record(item)
      return {
        categoryId: str(row.categoryId),
        name: str(row.name),
        type: mapType(row.type),
      }
    }),
    types,
    statuses,
    composeGapNote: str(r.composeGapNote),
    videoH5GapNote: str(r.videoH5GapNote),
    ...(() => {
      const links = resolvePromoCatalogLinkFields(r)
      const policy = record(r.pendingPolicy)
      const pending = Object.prototype.hasOwnProperty.call(policy, 'dedicatedWebViewRoutePending')
        ? bool(policy.dedicatedWebViewRoutePending, !links.h5RouteReady)
        : !links.h5RouteReady
      return {
        pendingPolicy: {
          dedicatedWebViewRoutePending: pending,
          clientSideComposeForbidden: true as const,
        },
        h5PublicOrigin: links.h5PublicOrigin,
        inviteUrlTemplateDefault: links.inviteUrlTemplateDefault,
        shareUrlTemplateDefault: links.shareUrlTemplateDefault,
        articleContentUrlTemplate: links.articleContentUrlTemplate,
        videoContentUrlTemplate: links.videoContentUrlTemplate,
        h5RouteReady: links.h5RouteReady,
      }
    })(),
    mockOnly: false,
  }
}

export function mapPromoDetail(raw: unknown): PromoMaterialDetail {
  const r = record(raw)
  return {
    template: mapPromoTemplate(r.template ?? r),
    audit: arr(r.audit).map(mapAudit),
    composeGapNote: str(r.composeGapNote),
    videoH5GapNote: str(r.videoH5GapNote),
  }
}

export async function realPromoMaterialCatalog() {
  try { return mapPromoCatalog(await unwrapData(await api.getPromoMaterialsCatalog())) }
  catch (error) { return mapPromoError(error) }
}

export async function realPromoMaterialList(query: PromoMaterialQuery): Promise<PromoMaterialList> {
  try {
    const page = asPage(await unwrapData(await api.getPromoMaterials({ ...query })), query.page, query.pageSize)
    const items = page.items.map(mapPromoTemplate)
    const summary = record(page.summary)
    return {
      items,
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
      summary: {
        templates: num(summary.templates, page.total),
        draft: num(summary.draft, 0),
        published: num(summary.published, 0),
        offline: num(summary.offline, 0),
        imageWithRegion: num(summary.imageWithRegion, 0),
        videoH5: num(summary.videoH5, 0),
        missingQrRegion: num(summary.missingQrRegion, 0),
      },
    }
  } catch (error) { return mapPromoError(error) }
}

export async function realPromoMaterialDetail(materialId: string) {
  try { return mapPromoDetail(await unwrapData(await api.getPromoMaterialsByMaterialId({ materialId }))) }
  catch (error) { return mapPromoError(error) }
}

export async function realPromoMaterialMutate(input: PromoMaterialMutation): Promise<PromoMaterialMutationResult> {
  try {
    const action = str((input as { action?: string }).action, 'save') as PromoMaterialMutation['action']
    const body = mutationBody({
      ...record(input as never),
      action,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      version: (input as { version?: number }).version,
    })
    const raw = record(await unwrapData(await api.postPromoMaterialsMutate(body as never)))
    let template: PromoMaterialTemplate | null = raw.template ? mapPromoTemplate(raw.template) : null
    if (!template) {
      const materialId = str(raw.materialId || (input as { materialId?: string }).materialId)
      if (materialId) {
        const detail = await realPromoMaterialDetail(materialId).catch(() => null)
        template = detail?.template ?? null
      }
    }
    if (!template) {
      throw new PromoMaterialError('INVALID_INPUT', '写回执未返回完整模板，请刷新后重试')
    }
    return {
      action,
      template,
      mockOnly: false,
      message: str(raw.message, '已提交'),
    }
  } catch (error) { return mapPromoError(error) }
}

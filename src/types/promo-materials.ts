import type { RichContent } from './cms'
/** HQ-24 推广素材、二维码区域模板、视频互动 H5。对照 partner/materials、material-edit；总部维护模板与唯一二维码填充区；禁止前端伪造服务端合成终图；视频不烧录二维码。总部 React 不实现公开内容页。 */
/** 正式 H5 源站（产品确认）。不要再用 example.local / h5.naoshang.example.com。 */
export const DEFAULT_H5_PUBLIC_ORIGIN = 'https://shotr.xtdub.com.cn'

const EXAMPLE_HOST_RE = /example\.local|naoshang\.example\.com|h5\.example\.com|(?:^|[/.])example\.com/i

export function normalizeH5PublicOrigin(raw?: string | null): string {
  const value = (raw ?? '').trim().replace(/\/$/, '')
  if (!value || value === '{h5PublicOrigin}' || EXAMPLE_HOST_RE.test(value)) return DEFAULT_H5_PUBLIC_ORIGIN
  return value
}

export function defaultInviteUrlTemplate(origin?: string | null): string {
  return `${normalizeH5PublicOrigin(origin)}/#/pages/register/index?inviteCode={inviteCode}`
}

export function defaultArticleContentUrlTemplate(origin?: string | null): string {
  return `${normalizeH5PublicOrigin(origin)}/#/pages/promo-content/article/index?shareId={shareId}`
}

export function defaultVideoContentUrlTemplate(origin?: string | null): string {
  return `${normalizeH5PublicOrigin(origin)}/#/pages/promo-content/video/index?shareId={shareId}`
}

/** 邀请注册链默认模板（已替换源站）。只表示二维码指向的注册邀请页，不是图文/视频对外分享地址。 */
export const DEFAULT_SHARE_URL_TEMPLATE = defaultInviteUrlTemplate()
export const DEFAULT_INVITE_URL_TEMPLATE = DEFAULT_SHARE_URL_TEMPLATE
export const DEFAULT_ARTICLE_CONTENT_URL_TEMPLATE = defaultArticleContentUrlTemplate()
export const DEFAULT_VIDEO_CONTENT_URL_TEMPLATE = defaultVideoContentUrlTemplate()

function asCatalogText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function looksLikeInviteTemplate(value: string): boolean {
  return value.includes('{inviteCode}') || /\/pages\/register\//.test(value)
}

function looksLikeContentTemplate(value: string, kind: 'article' | 'video'): boolean {
  return value.includes('{shareId}') && value.includes(`/promo-content/${kind}/`)
}

function substituteOriginPlaceholder(value: string, origin: string): string {
  return value.split('{h5PublicOrigin}').join(origin)
}

/**
 * 把 catalog 里的邀请链 / 内容页模板整理成页面可用的默认值。
 * 旧目录缺字段或仍返回邀请注册链时，用源站推导内容页模板，且不把邀请链当成内容页已就绪。
 */
export function resolvePromoCatalogLinkFields(raw: object): {
  h5PublicOrigin: string
  inviteUrlTemplateDefault: string
  shareUrlTemplateDefault: string
  articleContentUrlTemplate: string
  videoContentUrlTemplate: string
  h5RouteReady: boolean
} {
  const rec = raw as Record<string, unknown>
  const origin = normalizeH5PublicOrigin(asCatalogText(rec.h5PublicOrigin))
  const inviteCandidate = substituteOriginPlaceholder(
    asCatalogText(rec.inviteUrlTemplateDefault) || asCatalogText(rec.shareUrlTemplateDefault),
    origin,
  )
  const invite = (
    !inviteCandidate || EXAMPLE_HOST_RE.test(inviteCandidate) || !looksLikeInviteTemplate(inviteCandidate)
      ? defaultInviteUrlTemplate(origin)
      : inviteCandidate
  )

  const pickContent = (field: string, kind: 'article' | 'video', fallback: (origin?: string | null) => string) => {
    const candidate = substituteOriginPlaceholder(asCatalogText(rec[field]), origin)
    if (
      !candidate
      || EXAMPLE_HOST_RE.test(candidate)
      || looksLikeInviteTemplate(candidate)
      || !looksLikeContentTemplate(candidate, kind)
    ) {
      return fallback(origin)
    }
    return candidate
  }

  let h5RouteReady = false
  if (typeof rec.h5RouteReady === 'boolean') h5RouteReady = rec.h5RouteReady
  else if (rec.h5RouteReady === 'true' || rec.h5RouteReady === 1 || rec.h5RouteReady === '1') h5RouteReady = true

  return {
    h5PublicOrigin: origin,
    inviteUrlTemplateDefault: invite,
    shareUrlTemplateDefault: invite,
    articleContentUrlTemplate: pickContent('articleContentUrlTemplate', 'article', defaultArticleContentUrlTemplate),
    videoContentUrlTemplate: pickContent('videoContentUrlTemplate', 'video', defaultVideoContentUrlTemplate),
    h5RouteReady,
  }
}

export type PromoMaterialType = 'image' | 'article' | 'video'
export type PromoMaterialStatus = 'DRAFT' | 'PUBLISHED' | 'OFFLINE'
/** 视频仅互动 H5；不默认烧录二维码。 */
export type VideoDeliveryMode = 'INTERACTIVE_H5'
/** copy-link 的对象是内容页分享链，不是邀请注册链；图片无 copy-link / create-content-share。 */
export type PartnerMaterialOp = 'upload-qr' | 'render' | 'download' | 'copy-link' | 'create-content-share'
export type PromoMaterialAction = 'save' | 'set-qr-region' | 'publish' | 'offline' | 'delete'

/** 原图上唯一二维码填充区；归一化坐标 0–1，相对 mediaWidth/mediaHeight。 */
export interface QrFillRegion {
  x: number
  y: number
  width: number
  height: number
}

export interface PromoMaterialCategory {
  categoryId: string
  name: string
  type: PromoMaterialType
}

export interface PromoMaterialTemplate {
  materialId: string
  title: string
  type: PromoMaterialType
  categoryId: string
  categoryName: string
  status: PromoMaterialStatus
  coverUrl: string
  mediaUrl: string
  posterUrl: string | null
  summary: string
  /** 图文正文（文字+图片）；图片/视频为 null。 */
  articleContent: RichContent | null
  /** 图文末尾唯一二维码预留位；图片用 qrRegion；视频恒 false。 */
  qrSlotAtEnd: boolean
  /** 图片发布前必填正方形区；图文/视频为 null（图文用 qrSlotAtEnd；视频走 H5，不烧录）。 */
  qrRegion: QrFillRegion | null
  mediaWidth: number
  mediaHeight: number
  videoDeliveryMode: VideoDeliveryMode | null
  /** 互动 H5 内容页是否已部署。不是编辑器手填开关；为 false 时不阻止总部发布视频，但合伙人还不能生成视频内容页链接。 */
  h5RouteReady: boolean
  h5RouteNote: string
  /** 只表示邀请注册链模板，须含 {inviteCode}，不是图文/视频对外分享地址。 */
  shareUrlTemplate: string
  partnerOperations: PartnerMaterialOp[]
  /** 恒 true：合图仅服务端；前端不得展示/生成伪终图。 */
  composedAssetForbidden: true
  version: number
  updatedAt: string
  publishedAt: string | null
  mockOnly: boolean
  allowedActions: PromoMaterialAction[]
}

export interface PromoMaterialAudit {
  operationId: string
  requestId: string
  action: PromoMaterialAction
  targetId: string
  before: string
  after: string
  reason: string
  operatorId: string
  operatorName: string
  occurredAt: string
  beforeVersion: number
  afterVersion: number
}

export interface PromoMaterialQuery {
  page: number
  pageSize: number
  keyword?: string
  type?: PromoMaterialType
  status?: PromoMaterialStatus
  categoryId?: string
}

export interface PromoMaterialList {
  items: PromoMaterialTemplate[]
  total: number
  page: number
  pageSize: number
  summary: {
    templates: number
    draft: number
    published: number
    offline: number
    imageWithRegion: number
    videoH5: number
    missingQrRegion: number
  }
}

export interface PromoMaterialCatalog {
  categories: PromoMaterialCategory[]
  types: { id: PromoMaterialType; label: string }[]
  statuses: { value: PromoMaterialStatus; label: string }[]
  composeGapNote: string
  videoH5GapNote: string
  pendingPolicy: {
    dedicatedWebViewRoutePending: boolean
    clientSideComposeForbidden: true
  }
  /** 正式值为 https://shotr.xtdub.com.cn */
  h5PublicOrigin: string
  /** 邀请注册链默认模板，与 shareUrlTemplateDefault 同义，只能表示邀请链。 */
  inviteUrlTemplateDefault: string
  shareUrlTemplateDefault: string
  /** 图文内容页模板，须含 {shareId}。 */
  articleContentUrlTemplate: string
  /** 视频内容页模板，须含 {shareId}。 */
  videoContentUrlTemplate: string
  /** 互动 H5 内容页路由是否已部署；缺省按未就绪处理。 */
  h5RouteReady: boolean
  mockOnly: boolean
}

export interface PromoMaterialDetail {
  template: PromoMaterialTemplate
  audit: PromoMaterialAudit[]
  composeGapNote: string
  videoH5GapNote: string
}

export type PromoMaterialMutation =
  | {
      action: 'save'
      materialId?: string
      version: number
      reason: string
      idempotencyKey: string
      title: string
      type: PromoMaterialType
      categoryId: string
      coverUrl: string
      mediaUrl: string
      posterUrl?: string | null
      summary: string
      mediaWidth: number
      mediaHeight: number
      shareUrlTemplate: string
      articleContent?: RichContent | null
      qrSlotAtEnd?: boolean
    }
  | {
      action: 'set-qr-region'
      materialId: string
      version: number
      reason: string
      idempotencyKey: string
      qrRegion: QrFillRegion
    }
  | {
      action: 'publish' | 'offline' | 'delete'
      materialId: string
      version: number
      reason: string
      idempotencyKey: string
    }

export interface PromoMaterialMutationResult {
  action: PromoMaterialAction
  template: PromoMaterialTemplate
  mockOnly: boolean
  message: string
}

export type PromoMaterialErrorCode =
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'INVALID_STATE'
  | 'VERSION_CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'QR_REGION_REQUIRED'
  | 'QR_SLOT_REQUIRED'
  | 'QR_REGION_INVALID'

export class PromoMaterialError extends Error {
  constructor(public code: PromoMaterialErrorCode, message: string) {
    super(message)
    this.name = 'PromoMaterialError'
  }
}

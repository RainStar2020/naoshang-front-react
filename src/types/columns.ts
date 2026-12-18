import type { CmsAsset, CmsChapter, RichContent } from './cms'

/** 孩子会员等级代码；高等级包含低等级。 */
export type ColumnMemberLevelCode = 'normal' | 'fs' | 'jy' | 'cj' | 'xn' | 'ys'
export const COLUMN_MEMBER_LEVEL_OPTIONS: { value: ColumnMemberLevelCode; label: string }[] = [
  { value: 'normal', label: '普通会员' },
  { value: 'fs', label: '粉丝会员' },
  { value: 'jy', label: '1阶菁英会员' },
  { value: 'cj', label: '1阶超级会员' },
  { value: 'xn', label: '2阶行能会员' },
  { value: 'ys', label: '3阶羿烁会员' },
]

export type ColumnChapterPublishStatus = 'draft' | 'published'

/** 课时上次发布快照；小程序在再次发布前继续使用这份内容。 */
export interface ColumnChapterPublishedSnapshot {
  title?: string
  summary?: string
  type?: 'article' | 'video'
  content?: RichContent
  videoUrl?: string
  posterUrl?: string
  requireMemberLevel?: ColumnMemberLevelCode
}

/** HQ-07 草案。专栏归属账号；课程内容与商品字段拆开后，后台仍用 title/summary 读写课程头部。 */
export type ColumnChapter = Omit<CmsChapter, 'accessibility'> & {
  accessibility: 'column-required'
  requireMemberLevel: ColumnMemberLevelCode
  /** 列表上的课时小介绍；最多 200 字。 */
  summary?: string
  publishStatus?: ColumnChapterPublishStatus
  published?: ColumnChapterPublishedSnapshot
  /** 后端若返回则用于列表提示；否则前端用 published 与当前草稿比对。 */
  hasUnpublishedChanges?: boolean
}

export interface ColumnDraft {
  columnId: string
  /** 历史关联商品 ID；页面不再编辑，保存时原样带回。 */
  productId: string
  title: string
  summary: string
  coverUrl: string
  /** 轮播图，最多 5 张；缺省时用 coverUrl 凑一张。 */
  carouselUrls?: string[]
  content: RichContent
  chapters: ColumnChapter[]
}

export interface ColumnPublication { revision: number; publishedAt: string; draftVersion: number; column: ColumnDraft }
export interface ManagedColumn { draft: ColumnDraft; version: number; status: 'draft' | 'published' | 'offline'; publication: ColumnPublication | null }
export interface ColumnProduct { productId: string; title: string; fulfillmentType: 'COLUMN_ACCESS'; mockOnly: boolean }
export interface ColumnOrder { orderId: string; orderNo: string; accountId: string; columnId: string; productId: string; paymentStatus: 'PAID' | 'PENDING_PAYMENT'; fulfillmentStatus: 'PENDING_DELIVERY' | 'DELIVERED'; payableAmount: number; createdAt: string; mockOnly: boolean }
export interface ColumnGrant { accountId: string; columnId: string; unlocked: true; sourceCodeId: string | null; activatedAt: string; expiresAt: null; version: number }
export interface ColumnProgress { accountId: string; columnId: string; chapterId: string; positionSeconds: number; durationSeconds: number; percent: number; completed: boolean; lastStudiedAt: string; version: number }
export interface ColumnAccountRecord { accountId: string; nickname: string; phone: string; purchaseCount: number; pendingPurchaseCount: number; grant: ColumnGrant | null; progress: ColumnProgress[] }
export interface ColumnRecords { accounts: ColumnAccountRecord[]; orders: ColumnOrder[] }
export interface ColumnAudit { operationId: string; requestId: string; action: 'save' | 'publish' | 'offline' | 'publish-chapter'; columnId: string; chapterId?: string; operatorId: string; operatorName: string; reason: string; beforeVersion: number; afterVersion: number; occurredAt: string }
export interface ColumnCatalog { columns: ManagedColumn[]; products: ColumnProduct[]; audit: ColumnAudit[]; accounts: { accountId: string; nickname: string; phone: string }[] }
export type ColumnMutation = { reason: string; idempotencyKey: string; columnId: string; version: number } & ({ action: 'save'; value: ColumnDraft } | { action: 'publish' | 'offline' })
export interface ColumnChapterPublishRequest { columnId: string; chapterId: string; version: number; reason: string; idempotencyKey: string }
export type ColumnUploadResult = CmsAsset
export interface ColumnProgressWrite { accountId: string; columnId: string; chapterId: string; positionSeconds: number; durationSeconds: number; completed: boolean; ended: boolean; version: number; idempotencyKey: string }
export class ColumnError extends Error {
  constructor(public code: 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_INPUT' | 'INVALID_STATE' | 'VERSION_CONFLICT' | 'IDEMPOTENCY_CONFLICT' | 'PURCHASE_REQUIRED' | 'ALREADY_UNLOCKED', message: string) { super(message); this.name = 'ColumnError' }
}

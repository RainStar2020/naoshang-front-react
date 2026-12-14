/** 推广素材模板（新前缀 /api/hq/promo-materials*）。不是 HQ-07 资料中心。 */
import type { ApiResponse, Endpoint, PaginationQuery, PageData, MutationRequest } from './common'
import type {
  PromoMaterialAction,
  PromoMaterialCatalog,
  PromoMaterialDetail,
  PromoMaterialList,
  PromoMaterialMutation,
  PromoMaterialMutationResult,
  PromoMaterialStatus,
  PromoMaterialTemplate,
  PromoMaterialType,
} from '../promo-materials'

export interface PromoMaterialsListQuery extends PaginationQuery {
  keyword?: string
  type?: PromoMaterialType
  status?: PromoMaterialStatus
  categoryId?: string
}

export type PromoMaterialsListResponse = ApiResponse<PromoMaterialList | PageData<PromoMaterialTemplate, PromoMaterialList['summary']>>
export type PromoMaterialsCatalogResponse = ApiResponse<PromoMaterialCatalog>
export type PromoMaterialsDetailResponse = ApiResponse<PromoMaterialDetail>
export type PromoMaterialsMutateRequest = MutationRequest<PromoMaterialMutation & { action: PromoMaterialAction }>
export type PromoMaterialsMutateResponse = ApiResponse<PromoMaterialMutationResult>

export interface PromoMaterialsEndpoints {
  /** 固定分类、类型、状态、邀请注册链/内容页模板默认值与缺口说明。须先于 /:materialId 注册。 */
  'GET /promo-materials/catalog': Endpoint<never, never, never, PromoMaterialCatalog>
  /** 推广素材模板分页列表。 */
  'GET /promo-materials': Endpoint<never, PromoMaterialsListQuery, never, PromoMaterialList>
  /** 模板详情与审计。 */
  'GET /promo-materials/:materialId': Endpoint<{ materialId: string }, never, never, PromoMaterialDetail>
  /** 唯一写入口：save / set-qr-region / publish / offline / delete。 */
  'POST /promo-materials/mutate': Endpoint<never, never, PromoMaterialsMutateRequest, PromoMaterialMutationResult>
}

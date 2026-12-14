/** 推广素材模板。路径均为 /api/hq/promo-materials*；不要调用资料中心 /api/hq/materials*。 */
import { apiClient, mergeRequestHeaders, type RequestOptions } from './client'
import type { PromoMaterialsEndpoints } from '../types/hq/promoMaterials'

/**
 * 固定分类、类型、状态、默认分享模板与缺口说明。
 * @see GET /api/hq/promo-materials/catalog
 */
export async function getPromoMaterialsCatalog(
  options: RequestOptions = {},
): Promise<PromoMaterialsEndpoints['GET /promo-materials/catalog']['response']> {
  const response = await apiClient.get<PromoMaterialsEndpoints['GET /promo-materials/catalog']['response']>(
    '/promo-materials/catalog',
    options,
  )
  return response.data
}

/**
 * 推广素材模板分页列表。summary 为当前筛选条件下的全量计数。
 * @see GET /api/hq/promo-materials
 */
export async function getPromoMaterials(
  query?: PromoMaterialsEndpoints['GET /promo-materials']['query'],
  options: RequestOptions = {},
): Promise<PromoMaterialsEndpoints['GET /promo-materials']['response']> {
  const response = await apiClient.get<PromoMaterialsEndpoints['GET /promo-materials']['response']>(
    '/promo-materials',
    { ...options, params: query },
  )
  return response.data
}

/**
 * 单条模板详情与审计。
 * @see GET /api/hq/promo-materials/{materialId}
 */
export async function getPromoMaterialsByMaterialId(
  path: PromoMaterialsEndpoints['GET /promo-materials/:materialId']['path'],
  options: RequestOptions = {},
): Promise<PromoMaterialsEndpoints['GET /promo-materials/:materialId']['response']> {
  const response = await apiClient.get<PromoMaterialsEndpoints['GET /promo-materials/:materialId']['response']>(
    `/promo-materials/${encodeURIComponent(path.materialId)}`,
    options,
  )
  return response.data
}

/**
 * 保存、框选码区、发布、下线或删除。成功回执含更新后的完整 template。
 * @see POST /api/hq/promo-materials/mutate
 */
export async function postPromoMaterialsMutate(
  request: PromoMaterialsEndpoints['POST /promo-materials/mutate']['request'],
  options: RequestOptions = {},
): Promise<PromoMaterialsEndpoints['POST /promo-materials/mutate']['response']> {
  const response = await apiClient.post<PromoMaterialsEndpoints['POST /promo-materials/mutate']['response']>(
    '/promo-materials/mutate',
    request.body,
    {
      ...options,
      headers: mergeRequestHeaders(options, request.headers),
    },
  )
  return response.data
}

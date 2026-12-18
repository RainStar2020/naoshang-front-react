/** HQ-05 专栏内容。仅声明文档明确的契约；未定义的字段保留为 unknown。 */
import { apiClient, mergeRequestHeaders, type RequestOptions } from './client'
import type { ColumnsEndpoints } from '../types/hq/columns'

/**
 * 专栏筛选项与汇总。
 * @see GET /api/hq/columns/catalog
 */
export async function getColumnsCatalog(query?: ColumnsEndpoints['GET /columns/catalog']['query'], options: RequestOptions = {}): Promise<ColumnsEndpoints['GET /columns/catalog']['response']> {
  const response = await apiClient.get<ColumnsEndpoints['GET /columns/catalog']['response']>('/columns/catalog', { ...options, params: query })
  return response.data
}

/**
 * 专栏详情（含已发布章节）。
 * @see GET /api/hq/columns/:columnId
 */
export async function getColumnsByColumnId(path: ColumnsEndpoints['GET /columns/:columnId']['path'], query?: ColumnsEndpoints['GET /columns/:columnId']['query'], options: RequestOptions = {}): Promise<ColumnsEndpoints['GET /columns/:columnId']['response']> {
  const response = await apiClient.get<ColumnsEndpoints['GET /columns/:columnId']['response']>(`/columns/${encodeURIComponent(path.columnId)}`, { ...options, params: query })
  return response.data
}

/**
 * 专栏下的学习/购买记录。
 * @see GET /api/hq/columns/:columnId/records
 */
export async function getColumnsByColumnIdRecords(path: ColumnsEndpoints['GET /columns/:columnId/records']['path'], query?: ColumnsEndpoints['GET /columns/:columnId/records']['query'], options: RequestOptions = {}): Promise<ColumnsEndpoints['GET /columns/:columnId/records']['response']> {
  const response = await apiClient.get<ColumnsEndpoints['GET /columns/:columnId/records']['response']>(`/columns/${encodeURIComponent(path.columnId)}/records`, { ...options, params: query })
  return response.data
}

/**
 * 专栏写操作：保存/发布课程头部/下线。
 * @see POST /api/hq/columns/:columnId/mutate
 */
export async function postColumnsByColumnIdMutate(path: ColumnsEndpoints['POST /columns/:columnId/mutate']['path'], request: ColumnsEndpoints['POST /columns/:columnId/mutate']['request'], options: RequestOptions = {}): Promise<ColumnsEndpoints['POST /columns/:columnId/mutate']['response']> {
  const response = await apiClient.post<ColumnsEndpoints['POST /columns/:columnId/mutate']['response']>(`/columns/${encodeURIComponent(path.columnId)}/mutate`, request.body, {
    ...options,
    headers: mergeRequestHeaders(options, request.headers),
  })
  return response.data
}

/**
 * 按单节课时发布。
 * @see POST /api/hq/columns/:columnId/chapters/:chapterId/publish
 */
export async function postColumnsByColumnIdChaptersByChapterIdPublish(
  path: ColumnsEndpoints['POST /columns/:columnId/chapters/:chapterId/publish']['path'],
  request: ColumnsEndpoints['POST /columns/:columnId/chapters/:chapterId/publish']['request'],
  options: RequestOptions = {},
): Promise<ColumnsEndpoints['POST /columns/:columnId/chapters/:chapterId/publish']['response']> {
  const response = await apiClient.post<ColumnsEndpoints['POST /columns/:columnId/chapters/:chapterId/publish']['response']>(
    `/columns/${encodeURIComponent(path.columnId)}/chapters/${encodeURIComponent(path.chapterId)}/publish`,
    request.body,
    {
      ...options,
      headers: mergeRequestHeaders(options, request.headers),
    },
  )
  return response.data
}

/**
 * 上传/关联专栏素材资源。
 * @see POST /api/hq/columns/assets
 */
export async function postColumnsAssets(request: ColumnsEndpoints['POST /columns/assets']['request'], options: RequestOptions = {}): Promise<ColumnsEndpoints['POST /columns/assets']['response']> {
  const response = await apiClient.post<ColumnsEndpoints['POST /columns/assets']['response']>('/columns/assets', request.body, {
    ...options,
    headers: mergeRequestHeaders(options, request.headers),
  })
  return response.data
}

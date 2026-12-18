/** HQ-13 订单。仅声明文档明确的契约；未定义的字段保留为 unknown。 */
import { apiClient, mergeRequestHeaders, type RequestOptions } from './client'
import type { OrdersEndpoints } from '../types/hq/orders'

/**
 * 订单分页列表。
 * @see GET /api/hq/orders
 */
export async function getOrders(query?: OrdersEndpoints['GET /orders']['query'], options: RequestOptions = {}): Promise<OrdersEndpoints['GET /orders']['response']> {
  const response = await apiClient.get<OrdersEndpoints['GET /orders']['response']>('/orders', { ...options, params: query })
  return response.data
}

/**
 * 筛选项与汇总。
 * @see GET /api/hq/orders/catalog
 */
export async function getOrdersCatalog(query?: OrdersEndpoints['GET /orders/catalog']['query'], options: RequestOptions = {}): Promise<OrdersEndpoints['GET /orders/catalog']['response']> {
  const response = await apiClient.get<OrdersEndpoints['GET /orders/catalog']['response']>('/orders/catalog', { ...options, params: query })
  return response.data
}

/**
 * 订单详情（支付+履约双状态映射）。
 * @see GET /api/hq/orders/:orderId
 */
export async function getOrdersByOrderId(path: OrdersEndpoints['GET /orders/:orderId']['path'], query?: OrdersEndpoints['GET /orders/:orderId']['query'], options: RequestOptions = {}): Promise<OrdersEndpoints['GET /orders/:orderId']['response']> {
  const response = await apiClient.get<OrdersEndpoints['GET /orders/:orderId']['response']>(`/orders/${encodeURIComponent(path.orderId)}`, { ...options, params: query })
  return response.data
}

/**
 * 订单写操作：标记已付/退款/取消/完结。
 * @see POST /api/hq/orders/:orderId/mutate
 */
export async function postOrdersByOrderIdMutate(path: OrdersEndpoints['POST /orders/:orderId/mutate']['path'], request: OrdersEndpoints['POST /orders/:orderId/mutate']['request'], options: RequestOptions = {}): Promise<OrdersEndpoints['POST /orders/:orderId/mutate']['response']> {
  const response = await apiClient.post<OrdersEndpoints['POST /orders/:orderId/mutate']['response']>(`/orders/${encodeURIComponent(path.orderId)}/mutate`, request.body, {
    ...options,
    headers: mergeRequestHeaders(options, request.headers),
  })
  return response.data
}

/**
 * 线下退款。
 * @see POST /api/hq/orders/:orderId/refund-offline
 */
export async function postOrdersByOrderIdRefundOffline(path: OrdersEndpoints['POST /orders/:orderId/refund-offline']['path'], request: OrdersEndpoints['POST /orders/:orderId/refund-offline']['request'], options: RequestOptions = {}): Promise<OrdersEndpoints['POST /orders/:orderId/refund-offline']['response']> {
  const response = await apiClient.post<OrdersEndpoints['POST /orders/:orderId/refund-offline']['response']>(`/orders/${encodeURIComponent(path.orderId)}/refund-offline`, request.body, {
    ...options,
    headers: mergeRequestHeaders(options, request.headers),
  })
  return response.data
}

/**
 * 线上退款（渠道未接通时返回 CHANNEL_REFUND_NOT_CONNECTED）。
 * @see POST /api/hq/orders/:orderId/refund-online
 */
export async function postOrdersByOrderIdRefundOnline(path: OrdersEndpoints['POST /orders/:orderId/refund-online']['path'], request: OrdersEndpoints['POST /orders/:orderId/refund-online']['request'], options: RequestOptions = {}): Promise<OrdersEndpoints['POST /orders/:orderId/refund-online']['response']> {
  const response = await apiClient.post<OrdersEndpoints['POST /orders/:orderId/refund-online']['response']>(`/orders/${encodeURIComponent(path.orderId)}/refund-online`, request.body, {
    ...options,
    headers: mergeRequestHeaders(options, request.headers),
  })
  return response.data
}

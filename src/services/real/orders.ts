import * as api from '../../api'
import { ApiError } from '../../api/client'
import {
  OrderError,
  type OrderCommissionItem,
  type OrderDetail,
  type OrderList,
  type OrderMutation,
  type OrderOptions,
  type OrderQuery,
  type OrderRefundAction,
  type OrderRefundInfo,
  type OrderRefundOfflineInput,
  type OrderRefundOnlineInput,
  type OrderAction,
  type SalesOrder,
} from '../../types/orders'
import { arr, asPage, bool, cast, mapHqError, mutationBody, nullableStr, num, record, str, unwrapData, yuanToFen } from './bridge'

const FULFILLMENT_ACTIONS = new Set<string>(['ship', 'update-logistics', 'confirm-delivery'])
const REFUND_ACTIONS = new Set<string>(['refund-offline', 'refund-online'])

function mapAllowedActions(raw: unknown): Array<OrderAction | OrderRefundAction> {
  // 后端明确给了动作列表时，只保留前端认识的动作。不能退款的订单不会带退款动作，不能因此补成发货按钮。
  if (Array.isArray(raw)) {
    return raw.map((item) => str(item)).filter((item): item is OrderAction | OrderRefundAction => FULFILLMENT_ACTIONS.has(item) || REFUND_ACTIONS.has(item))
  }
  return ['ship', 'update-logistics', 'confirm-delivery']
}

function inferIsMallOrder(r: Record<string, unknown>, mapped: Record<string, unknown>): boolean | undefined {
  if (typeof r.isMallOrder === 'boolean') return r.isMallOrder
  const orderType = str(r.type ?? r.orderType ?? mapped.orderType)
  if (orderType) return orderType === 'product'
  const business = str(r.business ?? mapped.business)
  if (business) return business === 'MALL'
  const tx = record(r.transaction ?? mapped.transaction)
  const source = record(tx.source)
  const kind = str(source.kind)
  if (kind) return kind === 'MALL'
  return undefined
}

function mapOrder(raw: unknown): SalesOrder {
  const r = record(raw)
  const amounts = ['payableAmount', 'goodsAmount', 'discountAmount', 'originalTotalAmount', 'priceReductionAmount', 'tierDiscountAmount']
  const mapped: Record<string, unknown> = { ...r }
  for (const key of amounts) {
    if (key in r) {
      const v = num(r[key])
      mapped[key] = v > 0 && v < 100000 && String(r[key]).includes('.') ? yuanToFen(r[key]) : v
    }
  }
  if (!mapped.status) mapped.status = str(r.paymentStatus || r.orderStatus, 'PENDING_PAYMENT')
  if (!mapped.orderId) mapped.orderId = str(r.orderId || r.id)
  mapped.allowedActions = mapAllowedActions(r.allowedActions)
  mapped.orderType = nullableStr(r.type ?? r.orderType)
  mapped.business = nullableStr(r.business)
  const isMallOrder = inferIsMallOrder(r, mapped)
  if (typeof isMallOrder === 'boolean') mapped.isMallOrder = isMallOrder
  return cast(mapped)
}

function mapCommission(raw: unknown): OrderCommissionItem {
  const r = record(raw)
  return {
    commissionId: str(r.commissionId || r.id),
    ownerId: str(r.ownerId),
    ownerName: str(r.ownerName),
    identity: str(r.identity),
    subtype: str(r.subtype || r.type),
    amount: num(r.amount),
    status: str(r.status),
    reversedAt: nullableStr(r.reversedAt),
    reversalReason: nullableStr(r.reversalReason),
  }
}

function mapRefund(raw: unknown): OrderRefundInfo | null {
  if (raw == null) return null
  const r = record(raw)
  const status = str(r.refundStatus, 'NONE')
  return {
    refundStatus: (['NONE', 'REFUNDED', 'REFUNDING', 'FAILED'].includes(status) ? status : 'NONE') as OrderRefundInfo['refundStatus'],
    refundMode: str(r.refundMode) === 'ONLINE' || str(r.refundMode) === 'OFFLINE' ? (str(r.refundMode) as OrderRefundInfo['refundMode']) : null,
    refundAmount: r.refundAmount == null || r.refundAmount === '' ? null : num(r.refundAmount),
    refundedAt: nullableStr(r.refundedAt),
    refundedBy: nullableStr(r.refundedBy),
    reason: nullableStr(r.reason),
    voucherNo: nullableStr(r.voucherNo),
    voucherAssetId: nullableStr(r.voucherAssetId),
    voucherUrl: nullableStr(r.voucherUrl),
    commissionReversed: r.commissionReversed == null ? null : bool(r.commissionReversed),
    stockRestored: r.stockRestored == null ? null : bool(r.stockRestored),
    accessRevoked: r.accessRevoked == null ? null : bool(r.accessRevoked),
  }
}

function mapDetail(data: unknown): OrderDetail {
  const raw = record(data)
  const orderRaw = record(raw.order ?? raw)
  const order = mapOrder({
    ...orderRaw,
    allowedActions: orderRaw.allowedActions ?? raw.allowedActions,
    isMallOrder: orderRaw.isMallOrder ?? raw.isMallOrder,
    type: orderRaw.type ?? raw.type,
    business: orderRaw.business ?? raw.business,
  })
  const summaryRaw = raw.commissionSummary == null ? null : record(raw.commissionSummary)
  const paidAmount = 'paidAmount' in raw ? num(raw.paidAmount) : undefined
  const refundableAmount = 'refundableAmount' in raw ? num(raw.refundableAmount) : undefined
  const isMallOrder = typeof raw.isMallOrder === 'boolean' ? raw.isMallOrder : order.isMallOrder
  return {
    order: typeof isMallOrder === 'boolean' ? { ...order, isMallOrder } : order,
    audit: arr(raw.audit).map((a) => cast(a)),
    isMallOrder,
    commissions: raw.commissions == null ? undefined : arr(raw.commissions).map(mapCommission),
    commissionSummary: summaryRaw
      ? { total: num(summaryRaw.total), reversedTotal: num(summaryRaw.reversedTotal) }
      : raw.commissions == null
        ? undefined
        : null,
    paidAmount,
    refundableAmount,
    refund: raw.refund === undefined ? undefined : mapRefund(raw.refund),
  }
}

export async function realListOrders(query: OrderQuery): Promise<OrderList> {
  try {
    const data = await unwrapData(await api.getOrders({ ...query } as never))
    const page = asPage(data, query.page, query.pageSize)
    const summary = record(page.summary)
    return {
      items: page.items.map(mapOrder),
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
      summary: {
        orderCount: num(summary.orderCount, page.total),
        paidCount: num(summary.paidCount, 0),
        paidAmount: num(summary.paidAmount, 0) < 100000 && String(summary.paidAmount || '').includes('.') ? yuanToFen(summary.paidAmount) : num(summary.paidAmount, 0),
      },
    }
  } catch (error) {
    return mapHqError(error, OrderError)
  }
}

export async function realOrderDetail(orderId: string): Promise<OrderDetail> {
  try {
    const data = await unwrapData(await api.getOrdersByOrderId({ orderId }))
    return mapDetail(data)
  } catch (error) {
    return mapHqError(error, OrderError)
  }
}

export async function realOrderOptions(): Promise<OrderOptions> {
  try {
    const data = await unwrapData(await api.getOrdersCatalog())
    const raw = record(data)
    return {
      accounts: arr(raw.accounts).map((a) => cast(a)),
      members: arr(raw.members).map((a) => cast(a)),
      products: arr(raw.products).map((a) => cast(a)),
      stores: arr(raw.stores).map((a) => cast(a)),
    }
  } catch (error) {
    return mapHqError(error, OrderError)
  }
}

export async function realOrderMutate(input: OrderMutation): Promise<OrderDetail> {
  try {
    const action = input.action === 'update-logistics' ? 'update-tracking' : input.action === 'confirm-delivery' ? 'deliver' : 'ship'
    const extra: Record<string, unknown> = {}
    if (input.action === 'ship' || input.action === 'update-logistics') extra.logistics = input.logistics
    if (input.action === 'confirm-delivery') extra.evidence = input.evidence
    const body = mutationBody({ action, reason: input.reason, idempotencyKey: input.idempotencyKey, version: (input as any).version, orderId: input.orderId, ...extra })
    await unwrapData(await api.postDeliveryShipmentsByShipmentIdMutate({ shipmentId: input.orderId }, body as never))
    return realOrderDetail(input.orderId)
  } catch (error) {
    return mapHqError(error, OrderError)
  }
}

function refundBody(input: OrderRefundOfflineInput | OrderRefundOnlineInput, extra: Record<string, unknown> = {}) {
  return {
    body: {
      refundAmount: input.refundAmount,
      reason: input.reason,
      version: input.version,
      ...extra,
    },
    headers: {
      ...(input.reason ? { 'X-Reason': String(input.reason) } : {}),
      ...(input.idempotencyKey ? { 'Idempotency-Key': String(input.idempotencyKey) } : {}),
    },
  }
}

export async function realOrderRefundOffline(input: OrderRefundOfflineInput): Promise<OrderDetail> {
  try {
    const body = refundBody(input, {
      ...(input.voucherNo ? { voucherNo: input.voucherNo } : {}),
      ...(input.voucherAssetId ? { voucherAssetId: input.voucherAssetId } : {}),
    })
    await unwrapData(await api.postOrdersByOrderIdRefundOffline({ orderId: input.orderId }, body as never))
    return realOrderDetail(input.orderId)
  } catch (error) {
    return mapHqError(error, OrderError)
  }
}

export async function realOrderRefundOnline(input: OrderRefundOnlineInput): Promise<OrderDetail> {
  try {
    const body = refundBody(input)
    await unwrapData(await api.postOrdersByOrderIdRefundOnline({ orderId: input.orderId }, body as never))
    return realOrderDetail(input.orderId)
  } catch (error) {
    if (error instanceof ApiError) {
      const code = error.code
      if (code === 'CHANNEL_REFUND_NOT_CONNECTED' || String(error.message || '').includes('尚未接通')) {
        throw new OrderError('CHANNEL_REFUND_NOT_CONNECTED', error.message || '线上退款尚未接通，请使用线下退款')
      }
    }
    return mapHqError(error, OrderError)
  }
}

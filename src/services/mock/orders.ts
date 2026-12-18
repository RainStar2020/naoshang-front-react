import { OrderError, type OrderDetail, type OrderList, type OrderMutation, type OrderOptions, type OrderQuery, type OrderRefundOfflineInput, type OrderRefundOnlineInput, type SalesOrder } from '../../types/orders'
import type { HqAccount } from '../../types/auth'
import { mockDeliveryCatalog, mockDeliveryMutate, mockConfirmOrderDelivery } from './delivery'
import { mockMembers } from './members'

const fail = (code: OrderError['code'], message: string): never => { throw new OrderError(code, message) }

const refundState = new Map<string, NonNullable<OrderDetail['refund']>>()

function allOrders(): SalesOrder[] {
  return mockDeliveryCatalog().orders.map(row => {
    const baseActions = [...row.allowedActions.filter((action): action is 'ship' | 'update-logistics' => action === 'ship' || action === 'update-logistics'), ...(row.transaction && row.paymentStatus === 'PAID' && row.fulfillmentType !== 'PHYSICAL' && row.fulfillmentStatus === 'WAIT_DELIVERY' && !row.deliveredAt ? ['confirm-delivery' as const] : [])]
    const isMallOrder = row.transaction?.source.kind === 'MALL'
    const refund = refundState.get(row.orderId)
    const refunded = refund?.refundStatus === 'REFUNDED'
    const refundActions = isMallOrder && !refunded && (row.paymentStatus === 'PAID' || row.deliveredAt)
      ? (['refund-offline', 'refund-online'] as const)
      : []
    return {
      ...row,
      status: row.paymentStatus === 'CANCELLED' ? 'CANCELLED' : row.paymentStatus === 'PENDING_PAYMENT' ? 'PENDING_PAYMENT' : row.deliveredAt ? 'COMPLETED' : 'PAID',
      isMallOrder,
      orderType: isMallOrder ? 'product' : null,
      business: isMallOrder ? 'MALL' : null,
      allowedActions: [...baseActions, ...refundActions],
    }
  })
}

function paidYuan(order: SalesOrder): number {
  const fen = order.transaction?.payments.filter(payment => payment.status === 'SUCCESS').reduce((sum, payment) => sum + payment.amount, 0) ?? 0
  return Math.round(fen) / 100
}

function buildDetail(orderId: string): OrderDetail {
  const order = allOrders().find(row => row.orderId === orderId) ?? fail('NOT_FOUND', '订单不存在')
  const refund = refundState.get(orderId) ?? { refundStatus: 'NONE', refundMode: null, refundAmount: null, refundedAt: null, refundedBy: null, reason: null, voucherNo: null, voucherAssetId: null, voucherUrl: null, commissionReversed: null, stockRestored: null, accessRevoked: null }
  const paidAmount = paidYuan(order)
  const commissions = order.isMallOrder
    ? [
        { commissionId: `po-${order.orderId}-partner`, ownerId: 'U-1001', ownerName: '演示合伙人', identity: 'partner', subtype: 'direct', amount: Number((paidAmount * 0.1).toFixed(2)), status: refund.refundStatus === 'REFUNDED' ? 'reversed' : 'settled', reversedAt: refund.refundStatus === 'REFUNDED' ? refund.refundedAt : null, reversalReason: refund.refundStatus === 'REFUNDED' ? refund.reason : null },
        { commissionId: `po-${order.orderId}-HQ`, ownerId: 'HQ', ownerName: '总部', identity: 'hq', subtype: 'fallback', amount: Number((paidAmount * 0.05).toFixed(2)), status: refund.refundStatus === 'REFUNDED' ? 'reversed' : 'settled', reversedAt: refund.refundStatus === 'REFUNDED' ? refund.refundedAt : null, reversalReason: refund.refundStatus === 'REFUNDED' ? refund.reason : null },
      ]
    : []
  const reversedTotal = commissions.filter(item => item.status === 'reversed').reduce((sum, item) => sum + item.amount, 0)
  return {
    order,
    audit: mockDeliveryCatalog().audit.filter(row => row.targetId === orderId),
    isMallOrder: !!order.isMallOrder,
    commissions,
    commissionSummary: { total: commissions.reduce((sum, item) => sum + item.amount, 0), reversedTotal },
    paidAmount,
    refundableAmount: refund.refundStatus === 'REFUNDED' ? 0 : paidAmount,
    refund,
  }
}

export function mockOrderOptions(): OrderOptions {
  const catalog = mockDeliveryCatalog()
  return {
    accounts: catalog.accounts,
    members: mockMembers({ page: 1, pageSize: 50 }).items.map(row => ({ memberId: row.memberId, name: row.name, accountId: row.accountId })),
    products: catalog.products.map(row => ({ productId: row.productId, title: row.title })),
    stores: catalog.stores.map(row => ({ storeId: row.storeId, name: row.name })),
  }
}

export function mockListOrders(query: OrderQuery): OrderList {
  if (!Number.isInteger(query.page) || query.page < 1 || ![10, 20, 50].includes(query.pageSize)) fail('INVALID_INPUT', '分页参数无效')
  if (query.status && !['PENDING_PAYMENT', 'PAID', 'COMPLETED', 'CANCELLED'].includes(query.status) || query.channel && !['WECHAT', 'ALIPAY'].includes(query.channel) || query.deliveryMode && !['STORE', 'HEADQUARTERS'].includes(query.deliveryMode) || query.fulfillmentStatus && !['WAIT_DELIVERY', 'DELIVERED', 'WAIT_SHIP', 'SHIPPED'].includes(query.fulfillmentStatus)) fail('INVALID_INPUT', '筛选状态无效')
  for (const value of [query.createdFrom, query.createdTo]) if (value && (!Number.isFinite(Date.parse(value)) || !/(Z|[+-]\d{2}:\d{2})$/.test(value))) fail('INVALID_INPUT', '时间范围须包含时区')
  if (query.createdFrom && query.createdTo && Date.parse(query.createdFrom) > Date.parse(query.createdTo)) fail('INVALID_INPUT', '开始时间不能晚于结束时间')
  const keyword = query.keyword?.trim().toLowerCase() ?? ''
  const rows = allOrders().filter(row => (!keyword || [row.orderNo, row.accountId, row.productTitle, row.transaction?.buyerName ?? '', row.transaction?.buyerPhone ?? ''].some(value => value.toLowerCase().includes(keyword))) && (!query.accountId || row.accountId === query.accountId) && (!query.memberId || row.transaction?.memberId === query.memberId) && (!query.productId || row.productId === query.productId) && (!query.deliveryMode || row.deliveryMode === query.deliveryMode) && (!query.deliveryStoreId || row.deliveryStoreId === query.deliveryStoreId) && (!query.channel || row.transaction?.payments.some(payment => payment.channel === query.channel)) && (!query.status || row.status === query.status) && (!query.fulfillmentStatus || row.fulfillmentStatus === query.fulfillmentStatus) && (!query.createdFrom || Date.parse(row.createdAt) >= Date.parse(query.createdFrom)) && (!query.createdTo || Date.parse(row.createdAt) <= Date.parse(query.createdTo))).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.orderId.localeCompare(b.orderId))
  return { items: rows.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), total: rows.length, page: query.page, pageSize: query.pageSize, summary: { orderCount: rows.length, paidCount: rows.filter(row => row.paymentStatus === 'PAID').length, paidAmount: rows.reduce((sum, row) => sum + (row.transaction?.payments.filter(payment => payment.status === 'SUCCESS').reduce((subtotal, payment) => subtotal + payment.amount, 0) ?? 0), 0) } }
}

export function mockOrderDetail(orderId: string): OrderDetail {
  return buildDetail(orderId)
}

export function mockOrderMutate(input: OrderMutation, operator: HqAccount) {
  if (input.action === 'confirm-delivery') mockConfirmOrderDelivery(input, operator)
  else if (input.action === 'ship' || input.action === 'update-logistics') mockDeliveryMutate(input, operator)
  else fail('INVALID_INPUT', '未知履约操作')
  return mockOrderDetail(input.orderId)
}

export function mockOrderRefundOffline(input: OrderRefundOfflineInput, operator: HqAccount): OrderDetail {
  const detail = buildDetail(input.orderId)
  if (!detail.isMallOrder) fail('INVALID_INPUT', '仅商城商品订单支持退款')
  if (detail.refund?.refundStatus === 'REFUNDED') fail('INVALID_STATE', '该订单已退款')
  if (!(input.refundAmount > 0)) fail('INVALID_INPUT', '退款金额必须大于 0')
  const max = detail.refundableAmount ?? detail.paidAmount ?? 0
  if (input.refundAmount > max + 1e-9) fail('INVALID_INPUT', '退款金额不能超过实付金额')
  if (!(input.voucherNo?.trim() || input.voucherAssetId?.trim())) fail('INVALID_INPUT', '请填写凭证号或上传打款凭证')
  refundState.set(input.orderId, {
    refundStatus: 'REFUNDED',
    refundMode: 'OFFLINE',
    refundAmount: input.refundAmount,
    refundedAt: new Date().toISOString(),
    refundedBy: operator.accountId,
    reason: input.reason || '线下退款',
    voucherNo: input.voucherNo?.trim() || null,
    voucherAssetId: input.voucherAssetId?.trim() || null,
    voucherUrl: input.voucherAssetId ? `https://example.invalid/refund/${input.voucherAssetId}` : null,
    commissionReversed: true,
    stockRestored: true,
    accessRevoked: true,
  })
  return buildDetail(input.orderId)
}

export function mockOrderRefundOnline(_input: OrderRefundOnlineInput): OrderDetail {
  return fail('CHANNEL_REFUND_NOT_CONNECTED', '线上退款尚未接通，请使用线下退款')
}

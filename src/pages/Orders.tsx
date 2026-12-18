import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
  message,
} from "antd";
import { useAuth } from "../auth/AuthProvider";
import { hasPermission } from "../auth/access";
import { ordersService as service } from "../services/orders";
import {
  OrderError,
  type OrderDetail,
  type OrderFilters,
  type OrderList,
  type OrderMutation,
  type OrderOptions,
  type OrderRefundAction,
  type OrderRefundOfflineInput,
  type OrderRefundOnlineInput,
  type SalesOrder,
} from "../types/orders";
import { realUploadAsset } from "../services/real/assets";
import { isMockAuth } from "../services/auth";
import { DeliveryError } from "../types/delivery";
import { formatUserDate } from "../components/UserDetailDrawer";
import HqDataSourceAlert from "../components/HqDataSourceAlert";
import SummaryTable from "../components/SummaryTable";
import { pagePagination } from "../utils/pagination";
const money = (amount: number) => `¥${(amount / 100).toFixed(2)}`;
const yuanMoney = (amount: number | null | undefined) =>
  amount == null || Number.isNaN(Number(amount))
    ? "—"
    : `¥${Number(amount).toFixed(2)}`;
const refundStatusLabels: Record<string, string> = {
  NONE: "未退款",
  REFUNDED: "已退款",
  REFUNDING: "退款处理中",
  FAILED: "退款失败",
};
const commissionStatusLabels: Record<string, string> = {
  settled: "已结算",
  accrued: "已入账",
  pending: "待结算",
  pending_allocation: "待分配",
  reversed: "已冲回",
};
const resolveIsMallOrder = (detail: OrderDetail | null, order?: SalesOrder | null) => {
  if (typeof detail?.isMallOrder === "boolean") return detail.isMallOrder;
  if (typeof order?.isMallOrder === "boolean") return order.isMallOrder;
  if (order?.orderType) return order.orderType === "product";
  if (order?.business) return order.business === "MALL";
  if (order?.transaction?.source?.kind) return order.transaction.source.kind === "MALL";
  return false;
};
const canShowRefundAction = (
  detail: OrderDetail | null,
  order: SalesOrder,
  action: OrderRefundAction,
  canRefund: boolean,
) => {
  if (!canRefund) return false;
  if (!resolveIsMallOrder(detail, order)) return false;
  if (detail?.refund?.refundStatus === "REFUNDED" || detail?.refund?.refundStatus === "REFUNDING") return false;
  const rowRefund = (order as SalesOrder & { refund?: { refundStatus?: string } | null }).refund;
  if (rowRefund?.refundStatus === "REFUNDED" || rowRefund?.refundStatus === "REFUNDING") return false;
  return (order.allowedActions ?? []).includes(action);
};
const statuses = {
  PENDING_PAYMENT: "待付款",
  PAID: "已付款待履约",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};
const fulfillments = {
  WAIT_DELIVERY: "待交付",
  DELIVERED: "已交付",
  WAIT_SHIP: "待发货",
  SHIPPED: "已发货",
};
const actions = {
  ship: "实物发货",
  "update-logistics": "修改物流",
  "confirm-delivery": "确认非实物交付",
};
const auditActions = {
  ...actions,
  "save-policy": "保存策略",
  "change-delivery": "调整交付方",
};
const date = (value: string | null) => (value ? formatUserDate(value) : "—");
export default function Orders() {
  const { session } = useAuth();
  const { token, account } = session!;
  const shipping = hasPermission(account, "orders:shipping"),
    fulfill = hasPermission(account, "orders:fulfill"),
    canRefund = hasPermission(account, "orders:refund");
  const [options, setOptions] = useState<OrderOptions | null>(null),
    [optionsError, setOptionsError] = useState(""),
    [result, setResult] = useState<OrderList | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState<OrderFilters>({}),
    [applied, setApplied] = useState<OrderFilters>({}),
    [fromDay, setFromDay] = useState(""),
    [toDay, setToDay] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(20);
  const [detailId, setDetailId] = useState<string | null>(null),
    [detail, setDetail] = useState<OrderDetail | null>(null),
    [detailError, setDetailError] = useState(""),
    [detailRefresh, setDetailRefresh] = useState(0);
  const [pending, setPending] = useState<OrderMutation | null>(null),
    [busy, setBusy] = useState(false),
    [blocked, setBlocked] = useState(false),
    [submitError, setSubmitError] = useState("");
  const [refundMode, setRefundMode] = useState<"offline" | "online" | null>(null),
    [refundOrder, setRefundOrder] = useState<SalesOrder | null>(null),
    [refundAmount, setRefundAmount] = useState<number | null>(null),
    [refundReason, setRefundReason] = useState(""),
    [voucherNo, setVoucherNo] = useState(""),
    [voucherAssetId, setVoucherAssetId] = useState<string | null>(null),
    [voucherPreviewUrl, setVoucherPreviewUrl] = useState<string | null>(null),
    [voucherUploading, setVoucherUploading] = useState(false),
    [refundBusy, setRefundBusy] = useState(false),
    [refundError, setRefundError] = useState("");
  const [api, holder] = message.useMessage();
  useEffect(() => {
    let alive = true;
    setOptionsError("");
    service
      .options(token)
      .then((value) => {
        if (alive) setOptions(value);
      })
      .catch((err) => {
        if (alive) setOptionsError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [token, refresh]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setResult(null);
    service
      .list(token, { ...applied, page, pageSize })
      .then((value) => {
        if (alive) setResult(value);
      })
      .catch((err) => {
        if (alive) setError(err.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token, applied, page, pageSize, refresh]);
  useEffect(() => {
    let alive = true;
    setDetail(null);
    setDetailError("");
    if (!detailId) return;
    service
      .detail(token, detailId)
      .then((value) => {
        if (alive) setDetail(value);
      })
      .catch((err) => {
        if (alive) setDetailError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [token, detailId, detailRefresh]);
  const change = (value: Partial<OrderFilters>) =>
    setFilters((current) => ({ ...current, ...value }));
  const search = () => {
    setApplied({
      ...filters,
      createdFrom: fromDay ? `${fromDay}T00:00:00+08:00` : undefined,
      createdTo: toDay ? `${toDay}T23:59:59.999+08:00` : undefined,
    });
    setPage(1);
  };
  const start = (
    row: SalesOrder,
    action: "ship" | "update-logistics" | "confirm-delivery",
  ) => {
    setPending(
      action === "confirm-delivery"
        ? {
            action,
            orderId: row.orderId,
            version: row.version,
            evidence: "",
            reason: "",
            idempotencyKey: crypto.randomUUID(),
          }
        : {
            action,
            orderId: row.orderId,
            version: row.version,
            logistics: row.logistics ?? { carrier: "", trackingNo: "" },
            reason: "",
            idempotencyKey: crypto.randomUUID(),
          },
    );
    setSubmitError("");
    setBlocked(false);
  };
  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    setSubmitError("");
    try {
      const updated = await service.mutate(token, pending);
      if (detailId === updated.order.orderId) setDetail(updated);
      setPending(null);
      setRefresh((value) => value + 1);
      api.success("订单履约操作已完成");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "结果未知，请保留请求号重试",
      );
      setBlocked(
        (err instanceof OrderError || err instanceof DeliveryError) &&
          ["VERSION_CONFLICT", "IDEMPOTENCY_CONFLICT"].includes(err.code),
      );
    } finally {
      setBusy(false);
    }
  };
  const closeRefundModal = () => {
    if (refundBusy) return;
    setRefundMode(null);
    setRefundOrder(null);
    setRefundAmount(null);
    setRefundReason("");
    setVoucherNo("");
    setVoucherAssetId(null);
    setVoucherPreviewUrl(null);
    setRefundError("");
  };
  const openRefund = (row: SalesOrder, mode: "offline" | "online") => {
    const max =
      detail && detail.order.orderId === row.orderId
        ? (detail.refundableAmount ?? detail.paidAmount ?? null)
        : null;
    setRefundMode(mode);
    setRefundOrder(row);
    setRefundAmount(max != null && max > 0 ? Number(max) : null);
    setRefundReason("");
    setVoucherNo("");
    setVoucherAssetId(null);
    setVoucherPreviewUrl(null);
    setRefundError("");
  };
  const uploadVoucher = async (file: File) => {
    const mime = file.type === "image/jpg" ? "image/jpeg" : file.type;
    if (!mime || !["image/png", "image/jpeg"].includes(mime)) {
      setRefundError("打款凭证仅支持 PNG 或 JPEG");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setRefundError("打款凭证大小不能超过 10MB");
      return false;
    }
    if (isMockAuth) {
      const mockId = "mock-refund-voucher-" + crypto.randomUUID();
      setVoucherAssetId(mockId);
      setVoucherPreviewUrl(URL.createObjectURL(file));
      setRefundError("");
      return false;
    }
    setVoucherUploading(true);
    setRefundError("");
    try {
      const uploaded = await realUploadAsset(file, "refund-voucher");
      setVoucherAssetId(uploaded.assetId);
      setVoucherPreviewUrl(uploaded.url);
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : "打款凭证上传失败");
    } finally {
      setVoucherUploading(false);
    }
    return false;
  };
  const submitRefund = async () => {
    if (!refundMode || !refundOrder) return;
    if (refundAmount == null || !(refundAmount > 0)) {
      setRefundError("退款金额必须大于 0");
      return;
    }
    if (refundMode === "offline" && !voucherNo.trim() && !voucherAssetId) {
      setRefundError("请填写凭证号或上传打款凭证");
      return;
    }
    setRefundBusy(true);
    setRefundError("");
    try {
      if (refundMode === "offline") {
        const input: OrderRefundOfflineInput = {
          orderId: refundOrder.orderId,
          version: refundOrder.version,
          reason: refundReason.trim() || "线下退款",
          idempotencyKey: crypto.randomUUID(),
          refundAmount,
          ...(voucherNo.trim() ? { voucherNo: voucherNo.trim() } : {}),
          ...(voucherAssetId ? { voucherAssetId } : {}),
        };
        const updated = await service.refundOffline(token, input);
        if (detailId === updated.order.orderId) setDetail(updated);
        setRefundBusy(false);
        setRefundMode(null);
        setRefundOrder(null);
        setRefundAmount(null);
        setRefundReason("");
        setVoucherNo("");
        setVoucherAssetId(null);
        setVoucherPreviewUrl(null);
        setRefundError("");
        setRefresh((value) => value + 1);
        api.success("线下退款已提交");
      } else {
        const input: OrderRefundOnlineInput = {
          orderId: refundOrder.orderId,
          version: refundOrder.version,
          reason: refundReason.trim() || "线上退款",
          idempotencyKey: crypto.randomUUID(),
          refundAmount,
        };
        await service.refundOnline(token, input);
        api.success("线上退款已提交");
        setRefundBusy(false);
        setRefundMode(null);
        setRefundOrder(null);
        setRefundAmount(null);
        setRefundReason("");
        setVoucherNo("");
        setVoucherAssetId(null);
        setVoucherPreviewUrl(null);
        setRefundError("");
        setDetailRefresh((value) => value + 1);
        setRefresh((value) => value + 1);
      }
    } catch (err) {
      if (err instanceof OrderError && err.code === "CHANNEL_REFUND_NOT_CONNECTED") {
        setRefundError(err.message || "线上退款尚未接通，请使用线下退款");
      } else {
        setRefundError(err instanceof Error ? err.message : "退款结果未知，请保留请求号后重试");
      }
      setRefundBusy(false);
    }
  };
  const refundButtons = (row: SalesOrder) => {
    const detailForRow = detail?.order.orderId === row.orderId ? detail : null;
    const showOffline = canShowRefundAction(detailForRow, row, "refund-offline", canRefund);
    const showOnline = canShowRefundAction(detailForRow, row, "refund-online", canRefund);
    if (!showOffline && !showOnline) return null;
    return (
      <Space size={0} wrap>
        {showOffline ? (
          <Button type="link" onClick={() => openRefund(row, "offline")}>
            线下退款
          </Button>
        ) : null}
        {showOnline ? (
          <Button type="link" onClick={() => openRefund(row, "online")}>
            线上退款
          </Button>
        ) : null}
      </Space>
    );
  };
  const buttons = (row: SalesOrder) => (
    <Space size={0} wrap>
      {row.allowedActions
        .filter((action): action is "ship" | "update-logistics" | "confirm-delivery" =>
          action === "ship" || action === "update-logistics" || action === "confirm-delivery",
        )
        .filter((action) =>
          action === "confirm-delivery" ? fulfill : shipping,
        )
        .map((action) => (
          <Button key={action} type="link" onClick={() => start(row, action)}>
            {actions[action]}
          </Button>
        ))}
    </Space>
  );
  const row = detail?.order,
    tx = row?.transaction;
  return (
    <Space direction="vertical" size={20} style={{ width: "100%" }}>
      {holder}
      <div className="user-page-heading">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            订单查询与履约
          </Typography.Title>
          <Typography.Text type="secondary">
            查询交易/券/支付快照并做受控履约；金额按元展示。禁止前端伪造付款或履约终态。
          </Typography.Text>
        </div>
        <Button
          loading={loading}
          onClick={() => {
            setRefresh((value) => value + 1);
            setDetailRefresh((value) => value + 1);
          }}
        >
          刷新
        </Button>
      </div>
      <Alert type="warning" showIcon message="当前模块功能正在开发中" />
      <HqDataSourceAlert mockMessage="内存Mock：整页刷新恢复演示订单。履约仅允许服务端返回的动作（发货/改物流/确认交付），须原因+版本+幂等+确认；交付≠权益激活。真实支付/券/小程序API尚未接通。" />
      <Card title="筛选订单">
        <Space wrap size={12}>
          <Input
            aria-label="订单搜索"
            placeholder="订单号 / 账号 / 商品 / 昵称 / 手机"
            style={{ width: 270 }}
            value={filters.keyword}
            onChange={(event) => change({ keyword: event.target.value })}
            onPressEnter={search}
          />
          <Select
            aria-label="订单购买账号"
            showSearch
            allowClear
            optionFilterProp="label"
            placeholder="全部购买账号"
            style={{ width: 220 }}
            value={filters.accountId}
            onChange={(accountId) => change({ accountId, memberId: undefined })}
            options={options?.accounts.map((item) => ({
              value: item.accountId,
              label: `${item.nickname} 只 ${item.phone}`,
            }))}
          />
          <Select
            aria-label="订单受益学员"
            showSearch
            allowClear
            optionFilterProp="label"
            placeholder="全部受益学员"
            style={{ width: 200 }}
            value={filters.memberId}
            onChange={(memberId) => change({ memberId })}
            options={options?.members
              .filter(
                (item) =>
                  !filters.accountId || item.accountId === filters.accountId,
              )
              .map((item) => ({
                value: item.memberId,
                label: `${item.name} 只 ${item.accountId}`,
              }))}
          />
          <Select
            aria-label="订单商品"
            showSearch
            allowClear
            optionFilterProp="label"
            placeholder="全部商品"
            style={{ width: 180 }}
            value={filters.productId}
            onChange={(productId) => change({ productId })}
            options={options?.products.map((item) => ({
              value: item.productId,
              label: item.title,
            }))}
          />
          <Select
            aria-label="订单交付方式"
            allowClear
            placeholder="全部交付方式"
            style={{ width: 150 }}
            value={filters.deliveryMode}
            onChange={(deliveryMode) =>
              change({ deliveryMode, deliveryStoreId: undefined })
            }
            options={[
              { value: "STORE", label: "门店交付" },
              { value: "HEADQUARTERS", label: "总部交付" },
            ]}
          />
          <Select
            aria-label="订单交付门店"
            allowClear
            placeholder="全部交付门店"
            style={{ width: 210 }}
            disabled={filters.deliveryMode === "HEADQUARTERS"}
            value={filters.deliveryStoreId}
            onChange={(deliveryStoreId) => change({ deliveryStoreId })}
            options={options?.stores.map((item) => ({
              value: item.storeId,
              label: item.name,
            }))}
          />
          <Select
            aria-label="订单支付渠道"
            allowClear
            placeholder="全部支付渠道"
            style={{ width: 150 }}
            value={filters.channel}
            onChange={(channel) => change({ channel })}
            options={[
              { value: "WECHAT", label: "微信支付" },
              { value: "ALIPAY", label: "支付宝" },
            ]}
          />
          <Select
            aria-label="订单状态"
            allowClear
            placeholder="全部订单状态"
            style={{ width: 160 }}
            value={filters.status}
            onChange={(status) => change({ status })}
            options={Object.entries(statuses).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <Select
            aria-label="订单履约状态"
            allowClear
            placeholder="全部履约状态"
            style={{ width: 160 }}
            value={filters.fulfillmentStatus}
            onChange={(fulfillmentStatus) => change({ fulfillmentStatus })}
            options={Object.entries(fulfillments).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <label>
            下单开始日（北京时间）
            <Input
              aria-label="下单开始日"
              type="date"
              value={fromDay}
              onChange={(event) => setFromDay(event.target.value)}
            />
          </label>
          <label>
            下单结束日（北京时间）
            <Input
              aria-label="下单结束日"
              type="date"
              value={toDay}
              onChange={(event) => setToDay(event.target.value)}
            />
          </label>
          <Button type="primary" loading={loading} onClick={search}>
            查询订单
          </Button>
          <Button
            onClick={() => {
              setFilters({});
              setApplied({});
              setFromDay("");
              setToDay("");
              setPage(1);
            }}
          >
            重置筛选
          </Button>
        </Space>
        {optionsError && (
          <Alert
            type="error"
            message={optionsError}
            action={
              <Button onClick={() => setRefresh((value) => value + 1)}>
                重试选项
              </Button>
            }
          />
        )}
      </Card>
      {error && (
        <Alert
          type="error"
          message={error}
          action={
            <Button onClick={() => setRefresh((value) => value + 1)}>
              重试
            </Button>
          }
        />
      )}
      {result && (
        <Card>
          <SummaryTable
            items={[
              {
                key: "orderCount",
                label: "订单总数",
                value: result.summary.orderCount,
              },
              {
                key: "paidCount",
                label: "已付款订单",
                value: result.summary.paidCount,
              },
              {
                key: "paidAmount",
                label: "已成功支付金额",
                value: money(result.summary.paidAmount),
              },
            ]}
          />
        </Card>
      )}
      <Card title="销售订单">
        <Table<SalesOrder>
          rowKey="orderId"
          loading={loading}
          scroll={{ x: 1800 }}
          dataSource={result?.items ?? []}
          pagination={pagePagination({
            page,
            pageSize,
            total: result?.total ?? 0,
            showTotal: (total) => `共 ${total} 笔订单`,
            onChange: (next, size) => {
              setPage(size !== pageSize ? 1 : next);
              setPageSize(size);
            },
          })}
          columns={[
            {
              title: "订单号",
              key: "order",
              width: 180,
              render: (_, order) => <strong>{order.orderNo}</strong>,
            },
            {
              title: "下单时间",
              key: "createdAt",
              width: 170,
              render: (_, order) => formatUserDate(order.createdAt),
            },
            {
              title: "购买账号",
              key: "buyer",
              width: 140,
              render: (_, order) =>
                order.transaction?.buyerName ?? order.accountId,
            },
            {
              title: "账号ID",
              key: "accountId",
              width: 140,
              render: (_, order) => order.accountId,
            },
            {
              title: "受益学员",
              key: "member",
              width: 140,
              render: (_, order) =>
                order.transaction?.memberName ?? "账号订单，无指定学员",
            },
            {
              title: "商品",
              key: "product",
              width: 180,
              ellipsis: true,
              render: (_, order) => order.productTitle,
            },
            {
              title: "数量",
              key: "qty",
              width: 80,
              render: (_, order) =>
                order.transaction?.items.reduce(
                  (sum, item) => sum + item.quantity,
                  0,
                ) ?? "—",
            },
            {
              title: "应付",
              key: "payable",
              width: 110,
              render: (_, order) =>
                order.transaction
                  ? money(order.transaction.payableAmount)
                  : "—",
            },
            {
              title: "已付",
              key: "paid",
              width: 110,
              render: (_, order) =>
                order.transaction
                  ? order.paymentStatus === "PAID"
                    ? money(
                        order.transaction.payments
                          .filter((item) => item.status === "SUCCESS")
                          .reduce((sum, item) => sum + item.amount, 0),
                      )
                    : "—"
                  : "—",
            },
            {
              title: "订单状态",
              key: "status",
              width: 110,
              render: (_, order) => (
                <Tag color={order.status === "COMPLETED" ? "green" : "default"}>
                  {statuses[order.status]}
                </Tag>
              ),
            },
            {
              title: "履约状态",
              key: "fulfillment",
              width: 110,
              render: (_, order) => fulfillments[order.fulfillmentStatus],
            },
            { title: "交付方快照", dataIndex: "deliveryStoreName", width: 170 },
            {
              title: "操作",
              key: "action",
              width: 300,
              render: (_, order) => (
                <>
                  <Button
                    type="link"
                    onClick={() => setDetailId(order.orderId)}
                  >
                    订单详情
                  </Button>
                  {buttons(order)}
                  {refundButtons(order)}
                </>
              ),
            },
          ]}
        />
      </Card>
      {detailId && (
        <Drawer
          open
          width={1100}
          title={`${row?.orderNo ?? "订单"} 只 交易与履约详情`}
          onClose={() => setDetailId(null)}
        >
          {detailError ? (
            <Alert
              type="error"
              message={detailError}
              action={
                <Button onClick={() => setDetailRefresh((value) => value + 1)}>
                  重试详情
                </Button>
              }
            />
          ) : !row ? (
            <Card loading />
          ) : (
            <Space direction="vertical" size={20} style={{ width: "100%" }}>
              <Space wrap>
                {buttons(row)}
                {refundButtons(row)}
              </Space>
              <Descriptions
                bordered
                size="small"
                column={2}
                items={[
                  {
                    key: "status",
                    label: "订单 / 履约",
                    children: `${statuses[row.status]} / ${fulfillments[row.fulfillmentStatus]}`,
                  },
                  {
                    key: "buyer",
                    label: "购买账号",
                    children: `${tx?.buyerName ?? ""} ${row.accountId} ${tx?.buyerPhone ?? ""}`,
                  },
                  {
                    key: "member",
                    label: "受益学员",
                    children: tx?.memberId
                      ? `${tx.memberName} (${tx.memberId})`
                      : "无指定学员（账号订单）",
                  },
                  {
                    key: "delivery",
                    label: "交付方快照",
                    children: `${row.deliveryStoreName} (${row.deliveryStoreId ?? "headquarters"})`,
                  },
                  {
                    key: "type",
                    label: "履约类型",
                    children: row.fulfillmentType,
                  },
                  {
                    key: "create",
                    label: "下单时间",
                    children: date(row.createdAt),
                  },
                  {
                    key: "paid",
                    label: "付款时间",
                    children: date(row.paidAt),
                  },
                  {
                    key: "ship",
                    label: "发货时间",
                    children: date(row.shippedAt),
                  },
                  {
                    key: "delivered",
                    label: "交付时间",
                    children: date(row.deliveredAt),
                  },
                  {
                    key: "cancel",
                    label: "取消时间 / 原因",
                    span: 2,
                    children: `${date(tx?.cancelledAt ?? null)} ${tx?.cancelReason ?? ""}`,
                  },
                  {
                    key: "address",
                    label: "收货地址快照",
                    span: 2,
                    children: row.address
                      ? `${row.address.recipient} ${row.address.phone} ${row.address.regionNames.join(" ")} ${row.address.detail}`
                      : "非实物，无收货地址",
                  },
                  {
                    key: "logistics",
                    label: "物流资料",
                    span: 2,
                    children: row.logistics
                      ? `${row.logistics.carrier} ${row.logistics.trackingNo}`
                      : "—",
                  },
                ]}
              />
              {!tx ? null : (
                <Tabs
                  items={[
                    {
                      key: "transaction",
                      label: "购买明细与金额",
                      children: (
                        <Space direction="vertical" style={{ width: "100%" }}>
                          <Table
                            rowKey="id"
                            size="small"
                            pagination={false}
                            scroll={{ x: 800 }}
                            dataSource={tx.items}
                            columns={[
                              { title: "商品", dataIndex: "title" },
                              { title: "规格", dataIndex: "specLabel" },
                              { title: "SKU", dataIndex: "skuId" },
                              {
                                title: "原价单价",
                                dataIndex: "originalUnitAmount",
                                render: money,
                              },
                              {
                                title: "成交单价",
                                dataIndex: "unitAmount",
                                render: money,
                              },
                              { title: "数量", dataIndex: "quantity" },
                              {
                                title: "成交小计",
                                dataIndex: "subtotalAmount",
                                render: money,
                              },
                            ]}
                          />
                          <Descriptions
                            bordered
                            size="small"
                            column={2}
                            items={[
                              {
                                key: "original",
                                label: "原价合计",
                                children: money(tx.originalTotalAmount),
                              },
                              {
                                key: "reduction",
                                label: "原价至成交价差额",
                                children: money(tx.priceReductionAmount),
                              },
                              {
                                key: "goods",
                                label: "商品成交金额",
                                children: money(tx.goodsAmount),
                              },
                              {
                                key: "tier",
                                label: "身份优惠",
                                children: `${money(tx.tierDiscountAmount)} 只 ${tx.tierDiscountLabel || "无"}`,
                              },
                              {
                                key: "coupon",
                                label: "优惠券快照",
                                span: 2,
                                children: tx.coupon
                                  ? `${tx.coupon.title} (${tx.coupon.couponId}) 只 优惠 ${money(tx.coupon.discountAmount)}`
                                  : "未使用优惠券",
                              },
                              {
                                key: "discount",
                                label: "订单优惠合计（身份+券）",
                                children: money(tx.discountAmount),
                              },
                              {
                                key: "pay",
                                label: "订单应付",
                                children: (
                                  <strong>{money(tx.payableAmount)}</strong>
                                ),
                              },
                              {
                                key: "remark",
                                label: "订单备注",
                                span: 2,
                                children: tx.remark || "—",
                              },
                            ]}
                          />
                        </Space>
                      ),
                    },
                    {
                      key: "payments",
                      label: "关联支付与业务来源",
                      children: (
                        <Space direction="vertical" style={{ width: "100%" }}>
                          <Descriptions
                            bordered
                            column={1}
                            size="small"
                            items={[
                              {
                                key: "source",
                                label: "来源",
                                children: `${tx.source.label} (${tx.source.kind})`,
                              },
                              {
                                key: "ref",
                                label: "关联来源ID",
                                children: tx.source.referenceId ?? "—",
                              },
                              {
                                key: "ctx",
                                label: "业务身份ID",
                                children: tx.source.contextId ?? "—",
                              },
                            ]}
                          />
                          <Table
                            rowKey="paymentId"
                            size="small"
                            dataSource={tx.payments}
                            pagination={false}
                            scroll={{ x: 850 }}
                            columns={[
                              { title: "支付ID", dataIndex: "paymentId" },
                              { title: "渠道", dataIndex: "channelLabel" },
                              {
                                title: "状态",
                                dataIndex: "status",
                                render: (value) =>
                                  ({
                                    SUCCESS: "演示成功",
                                    WAITING: "待支付",
                                    CLOSED: "已关闭",
                                  })[value as string],
                              },
                              {
                                title: "支付金额",
                                dataIndex: "amount",
                                render: money,
                              },
                              {
                                title: "渠道交易号",
                                dataIndex: "thirdPartyTradeNo",
                                render: (value) => value ?? "—",
                              },
                              {
                                title: "付款时间",
                                key: "time",
                                render: (_, item) => date(item.paidAt),
                              },
                            ]}
                          />
                        </Space>
                      ),
                    },
                  ]}
                />
              )}
              <Card size="small" title="退款与实付">
                <Descriptions
                  bordered
                  size="small"
                  column={2}
                  items={[
                    { key: "mall", label: "商城商品订单", children: resolveIsMallOrder(detail, row) ? "是" : "否" },
                    { key: "paidAmount", label: "实付金额", children: yuanMoney(detail?.paidAmount) },
                    { key: "refundable", label: "可退金额", children: yuanMoney(detail?.refundableAmount) },
                    { key: "refundStatus", label: "退款状态", children: refundStatusLabels[detail?.refund?.refundStatus ?? "NONE"] ?? detail?.refund?.refundStatus ?? "—" },
                    { key: "refundMode", label: "退款方式", children: detail?.refund?.refundMode === "OFFLINE" ? "线下退款" : detail?.refund?.refundMode === "ONLINE" ? "线上退款" : "—" },
                    { key: "refundAmount", label: "退款金额", children: yuanMoney(detail?.refund?.refundAmount) },
                    { key: "refundAt", label: "退款时间", children: date(detail?.refund?.refundedAt ?? null) },
                    { key: "refundBy", label: "退款操作人", children: detail?.refund?.refundedBy ?? "—" },
                    { key: "voucherNo", label: "凭证号", children: detail?.refund?.voucherNo ?? "—" },
                    { key: "voucher", label: "打款凭证", children: detail?.refund?.voucherUrl ? (<a href={detail.refund.voucherUrl} target="_blank" rel="noreferrer">查看凭证</a>) : "—" },
                    { key: "refundReason", label: "退款原因", span: 2, children: detail?.refund?.reason ?? "—" },
                    { key: "flags", label: "回退标记", span: 2, children: ["分佣", detail?.refund?.commissionReversed ? "已回退" : "未回退", " / 库存", detail?.refund?.stockRestored ? "已回补" : "未回补", " / 权限", detail?.refund?.accessRevoked ? "已作废" : "未作废"].join("") },
                  ]}
                />
              </Card>
              <Card size="small" title={"分佣明细（" + String(detail?.commissions?.length ?? 0) + "）"}>
                {detail?.commissionSummary ? (
                  <p>
                    合计 {yuanMoney(detail.commissionSummary.total)} 积分，已冲回
                    {yuanMoney(detail.commissionSummary.reversedTotal)} 积分
                  </p>
                ) : null}
                <Table
                  rowKey={(item) => item.commissionId || [item.ownerId, item.identity, item.subtype].join("-")}
                  size="small"
                  pagination={false}
                  locale={{ emptyText: "暂无分佣明细" }}
                  dataSource={detail?.commissions ?? []}
                  columns={[
                    { title: "分佣ID", dataIndex: "commissionId", width: 180, ellipsis: true },
                    { title: "受益人", dataIndex: "ownerName", width: 120 },
                    { title: "受益人ID", dataIndex: "ownerId", width: 120 },
                    { title: "身份", dataIndex: "identity", width: 100 },
                    { title: "类型", dataIndex: "subtype", width: 100 },
                    { title: "积分/金额", dataIndex: "amount", width: 110, render: (value: number) => yuanMoney(value) },
                    { title: "状态", dataIndex: "status", width: 110, render: (value: string) => commissionStatusLabels[value] ?? value ?? "—" },
                    { title: "冲回时间", dataIndex: "reversedAt", width: 170, render: (value: string | null) => date(value) },
                    { title: "冲回原因", dataIndex: "reversalReason", ellipsis: true, render: (value: string | null) => value ?? "—" },
                  ]}
                />
              </Card>
              <Typography.Title level={5}>
                履约操作记录（{detail?.audit.length ?? 0}）
              </Typography.Title>
              {detail?.audit.map((item) => (
                <Card
                  key={item.operationId}
                  size="small"
                  title={`${auditActions[item.action]} 只 ${item.operatorName}`}
                >
                  <p>{item.reason}</p>
                  <p>
                    V{item.beforeVersion} → V{item.afterVersion} 只{" "}
                    {formatUserDate(item.occurredAt)}
                  </p>
                  <Typography.Text type="secondary">
                    请求号：{item.requestId}
                  </Typography.Text>
                </Card>
              ))}
            </Space>
          )}
        </Drawer>
      )}
      {refundMode && refundOrder && (
        <Modal
          open
          title={refundMode === "offline" ? "线下退款" : "线上退款"}
          maskClosable={false}
          onCancel={closeRefundModal}
          onOk={() => void submitRefund()}
          okText={refundMode === "offline" ? "确认线下退款" : "确认线上退款"}
          cancelText="返回"
          confirmLoading={refundBusy}
          okButtonProps={{ disabled: voucherUploading }}
          cancelButtonProps={{ disabled: refundBusy || voucherUploading }}
        >
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <p>订单：{refundOrder.orderNo || refundOrder.orderId}</p>
            {refundMode === "online" ? (
              <Alert type="info" showIcon message="线上退款渠道尚未接通。现在只会调用接口并提示未接通，不会回退分佣，也不会把订单标成已退款。" />
            ) : (
              <Alert type="info" showIcon message="线下退款将记录金额与凭证，并由后端回退该订单全部分佣、整单回补库存并作废相关权限。" />
            )}
            <label>
              退款金额（元）
              <InputNumber aria-label="退款金额" style={{ width: "100%" }} min={0.01} step={0.01} precision={2} value={refundAmount ?? undefined} disabled={refundBusy} onChange={(value) => setRefundAmount(typeof value === "number" ? value : null)} />
            </label>
            {refundMode === "offline" ? (
              <>
                <Input aria-label="线下退款凭证号" placeholder="凭证号（与打款凭证二选一）" maxLength={64} value={voucherNo} disabled={refundBusy || voucherUploading} onChange={(event) => setVoucherNo(event.target.value)} />
                <Upload accept="image/png,image/jpeg" showUploadList={false} beforeUpload={(file) => { void uploadVoucher(file); return false; }}>
                  <Button loading={voucherUploading} disabled={refundBusy}>{voucherAssetId ? "重新上传打款凭证" : "上传打款凭证"}</Button>
                </Upload>
                {voucherAssetId ? <Typography.Text type="secondary">已选凭证资产：{voucherAssetId}</Typography.Text> : null}
                {voucherPreviewUrl ? <img src={voucherPreviewUrl} alt="打款凭证预览" style={{ maxWidth: "100%", maxHeight: 180, objectFit: "contain" }} /> : null}
              </>
            ) : null}
            <Input.TextArea aria-label="退款原因" rows={3} maxLength={200} showCount placeholder="选填退款原因" disabled={refundBusy} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} />
            {refundError ? <Alert type="error" message={refundError} /> : null}
          </Space>
        </Modal>
      )}
      {pending && (
        <Modal
          open
          title={actions[pending.action]}
          maskClosable={false}
          onCancel={() => {
            if (!busy) setPending(null);
          }}
          onOk={() => void confirm()}
          okText="确认履约操作"
          cancelText="返回"
          confirmLoading={busy}
          okButtonProps={{ disabled: blocked }}
          cancelButtonProps={{ disabled: busy }}
        >
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <p>订单：{pending.orderId}</p>
            {pending.action === "confirm-delivery" ? (
              <Input.TextArea
                aria-label="交付凭据说明"
                rows={3}
                maxLength={300}
                placeholder="填写交付凭据/记录编号（勿填写完整激活码）"
                value={pending.evidence}
                disabled={busy || blocked}
                onChange={(event) =>
                  setPending({ ...pending, evidence: event.target.value })
                }
              />
            ) : (
              <>
                <Input
                  aria-label="订单物流公司"
                  placeholder="物流公司"
                  maxLength={40}
                  value={pending.logistics.carrier}
                  disabled={busy || blocked}
                  onChange={(event) =>
                    setPending({
                      ...pending,
                      logistics: {
                        ...pending.logistics,
                        carrier: event.target.value,
                      },
                    })
                  }
                />
                <Input
                  aria-label="订单物流单号"
                  placeholder="物流单号"
                  maxLength={64}
                  value={pending.logistics.trackingNo}
                  disabled={busy || blocked}
                  onChange={(event) =>
                    setPending({
                      ...pending,
                      logistics: {
                        ...pending.logistics,
                        trackingNo: event.target.value,
                      },
                    })
                  }
                />
              </>
            )}
            <Input.TextArea
              aria-label="订单操作原因"
              rows={3}
              maxLength={200}
              showCount
              placeholder="选填，可留空"
              disabled={busy || blocked}
              value={pending.reason}
              onChange={(event) =>
                setPending({ ...pending, reason: event.target.value })
              }
            />
            {submitError && <Alert type="error" message={submitError} />}
            {blocked && (
              <Button
                onClick={() => {
                  setPending(null);
                  setRefresh((value) => value + 1);
                  setDetailRefresh((value) => value + 1);
                }}
              >
                关闭并刷新订单
              </Button>
            )}
          </Space>
        </Modal>
      )}
    </Space>
  );
}

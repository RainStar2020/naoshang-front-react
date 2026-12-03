import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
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
import { paymentsService as service } from "../services/payments";
import {
  PaymentError,
  type PaymentCatalog,
  type PaymentChannel,
  type PaymentDownload,
  type PaymentMutation,
  type PaymentRecord,
} from "../types/payments";
import { formatUserDate } from "../components/UserDetailDrawer";
import HqDataSourceAlert from "../components/HqDataSourceAlert";
import {
  pagePaginationDefaults,
  modalPaginationDefaults,
} from "../utils/pagination";
const channels = { WECHAT: "微信支付", ALIPAY: "支付宝" },
  platforms = { MINI_PROGRAM: "小程序", H5: "H5" },
  businesses = { MALL: "商城", MEMBERSHIP: "学习会员", BUSINESS: "经营业务" };
const kinds = {
    query: "主动查单",
    compensate: "异常补单",
    reconcile: "账单对账",
  },
  jobLabels = { PROCESSING: "处理中", SUCCEEDED: "成功", FAILED: "失败" };
const localLabels = {
  SUCCESS: "本地成功",
  WAITING: "本地待付",
  CLOSED: "本地关闭",
};
const differences = {
  CHANNEL_ONLY: "仅渠道存在",
  LOCAL_ONLY: "仅本地存在",
  AMOUNT_MISMATCH: "金额不一致",
  STATUS_MISMATCH: "状态不一致",
  TRADE_NO_MISMATCH: "渠道交易号不一致",
};
const money = (amount: number | null) =>
  amount === null ? "—" : `¥${(amount / 100).toFixed(2)}`;
function download(value: PaymentDownload) {
  const url = URL.createObjectURL(
    new Blob([value.csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = value.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function Payments() {
  const { session } = useAuth();
  const { token, account } = session!;
  const can = (permission: Parameters<typeof hasPermission>[1]) =>
    hasPermission(account, permission);
  const [catalog, setCatalog] = useState<PaymentCatalog | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(false),
    [activeTab, setActiveTab] = useState("payments");
  const [keyword, setKeyword] = useState(""),
    [channelFilter, setChannelFilter] = useState<PaymentChannel>(),
    [statusFilter, setStatusFilter] = useState<string>(),
    [paymentId, setPaymentId] = useState<string | null>(null),
    [jobId, setJobId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false),
    [channel, setChannel] = useState<PaymentChannel>("ALIPAY"),
    [statementDate, setStatementDate] = useState("2026-10-01"),
    [fileName, setFileName] = useState(""),
    [csv, setCsv] = useState("");
  const [pending, setPending] = useState<PaymentMutation | null>(null),
    [exporting, setExporting] = useState<{
      jobId: string;
      kind: "source" | "differences";
      key: string;
    } | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [submitError, setSubmitError] = useState(""),
    [blocked, setBlocked] = useState(false);
  const [api, holder] = message.useMessage();
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    service
      .catalog(token)
      .then((value) => {
        if (alive) setCatalog(value);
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
  }, [token, refresh]);
  const processing = !!(catalog?.jobs ?? []).some(
    (job) => job.status === "PROCESSING",
  );
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => setRefresh((value) => value + 1), 1500);
    return () => clearInterval(timer);
  }, [processing]);
  const request = (value: PaymentMutation) => {
    setPending({ ...value, idempotencyKey: crypto.randomUUID() });
    setExporting(null);
    setReason("");
    setSubmitError("");
    setBlocked(false);
  };
  const confirm = async () => {
    if (!reason.trim()) {
      setSubmitError("请填写操作原因");
      return;
    }
    setBusy(true);
    setSubmitError("");
    try {
      if (exporting)
        download(
          await service.download(
            token,
            exporting.jobId,
            exporting.kind,
            reason.trim(),
            exporting.key,
          ),
        );
      else if (pending) {
        const result = await service.mutate(token, {
          ...pending,
          reason: reason.trim(),
        });
        if (result.jobId) {
          setJobId(result.jobId);
          setActiveTab("jobs");
        }
      }
      setCatalog(await service.catalog(token));
      setPending(null);
      setExporting(null);
      api.success("Mock请求已提交；任务结果以服务回执为准");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "结果未知，请保留请求号重试",
      );
      setBlocked(
        err instanceof PaymentError &&
          ["VERSION_CONFLICT", "IDEMPOTENCY_CONFLICT"].includes(err.code),
      );
    } finally {
      setBusy(false);
    }
  };
  const startExport = (id: string, kind: "source" | "differences") => {
    setExporting({ jobId: id, kind, key: crypto.randomUUID() });
    setPending(null);
    setReason("");
    setSubmitError("");
    setBlocked(false);
  };
  const payment = (catalog?.payments ?? []).find(
      (row) => row.paymentId === paymentId,
    ),
    job = (catalog?.jobs ?? []).find((row) => row.jobId === jobId);
  const buttons = (row: PaymentRecord) => (
    <Space size={0} wrap>
      {can("payments:query") && (
        <Button
          type="link"
          onClick={() =>
            request({
              action: "query",
              paymentId: row.paymentId,
              reason: "",
              idempotencyKey: "",
            })
          }
        >
          主动查单
        </Button>
      )}
      {can("payments:compensate") && row.status === "WAITING" && (
        <Button
          type="link"
          danger
          onClick={() =>
            request({
              action: "compensate",
              paymentId: row.paymentId,
              reason: "",
              idempotencyKey: "",
            })
          }
        >
          提交补单任务
        </Button>
      )}
    </Space>
  );
  return (
    <Space direction="vertical" size={20} style={{ width: "100%" }}>
      {holder}
      <div className="user-page-heading">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            支付渠道、查单与对账
          </Typography.Title>
          <Typography.Text type="secondary">
            查单/对账/补单受控写；金额按元展示。禁止前端伪造渠道付款结果；结果未知须保留原幂等键查询。
          </Typography.Text>
        </div>
        <Button
          loading={loading}
          onClick={() => setRefresh((value) => value + 1)}
        >
          刷新
        </Button>
      </div>
      <Alert type="warning" showIcon message="当前模块功能正在开发中" />
      <HqDataSourceAlert mockMessage="内存Mock：未连接真实支付渠道。查单不改本地付款状态；补单仅演示回执一次，不入账、不改HQ-11、不发权益。禁止客户端上报渠道终态；结果未知请保留原请求号重试。刷新整页恢复演示数据。" />
      {error && <Alert type="error" message={error} />}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: "payments",
            label: "支付单与尝试",
            children: (
              <Card title="支付单">
                <Space wrap style={{ marginBottom: 16 }}>
                  <Input
                    aria-label="支付单搜索"
                    placeholder="支付单ID / 订单号 / 账号"
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                  />
                  <Select
                    aria-label="筛选支付渠道"
                    allowClear
                    placeholder="全部渠道"
                    style={{ width: 150 }}
                    value={channelFilter}
                    onChange={setChannelFilter}
                    options={Object.entries(channels).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                  <Select
                    aria-label="筛选支付状态"
                    allowClear
                    placeholder="全部本地状态"
                    style={{ width: 160 }}
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={Object.entries(localLabels).map(
                      ([value, label]) => ({ value, label }),
                    )}
                  />
                </Space>
                <Table<PaymentRecord>
                  rowKey="paymentId"
                  scroll={{ x: 1700 }}
                  dataSource={(catalog?.payments ?? []).filter(
                    (row) =>
                      `${row.paymentId} ${row.orderNo} ${row.accountId}`.includes(
                        keyword,
                      ) &&
                      (!channelFilter || row.channel === channelFilter) &&
                      (!statusFilter || row.status === statusFilter),
                  )}
                  pagination={pagePaginationDefaults}
                  columns={[
                    { title: "支付单", dataIndex: "paymentId", width: 160 },
                    { title: "订单号", dataIndex: "orderNo", width: 150 },
                    { title: "账号ID", dataIndex: "accountId", width: 140 },
                    {
                      title: "渠道",
                      key: "channel",
                      width: 100,
                      render: (_, row) => channels[row.channel],
                    },
                    {
                      title: "平台",
                      key: "platform",
                      width: 90,
                      render: (_, row) => platforms[row.platform],
                    },
                    {
                      title: "业务",
                      key: "business",
                      width: 100,
                      render: (_, row) => businesses[row.business],
                    },
                    {
                      title: "本地状态",
                      key: "status",
                      width: 110,
                      render: (_, row) => localLabels[row.status],
                    },
                    {
                      title: "金额",
                      key: "amount",
                      width: 110,
                      render: (_, row) => money(row.amount),
                    },
                    {
                      title: "核验状态",
                      key: "verifiedStatus",
                      width: 120,
                      render: (_, row) => row.verification?.status ?? "未查询",
                    },
                    {
                      title: "核验详情",
                      key: "verifiedDetail",
                      width: 180,
                      ellipsis: true,
                      render: (_, row) => row.verification?.detail ?? "—",
                    },
                    {
                      title: "操作",
                      key: "action",
                      width: 350,
                      render: (_, row) => (
                        <>
                          <Button
                            type="link"
                            onClick={() => setPaymentId(row.paymentId)}
                          >
                            支付详情
                          </Button>
                          {buttons(row)}
                        </>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: "channels",
            label: "平台渠道配置",
            children: (
              <Card title="小程序与H5渠道开关">
                <Table
                  rowKey="configId"
                  dataSource={catalog?.configs ?? []}
                  pagination={pagePaginationDefaults}
                  columns={[
                    {
                      title: "平台",
                      dataIndex: "platform",
                      render: (value) =>
                        platforms[value as keyof typeof platforms],
                    },
                    {
                      title: "业务",
                      dataIndex: "business",
                      render: (value) =>
                        businesses[value as keyof typeof businesses],
                    },
                    {
                      title: "渠道",
                      dataIndex: "channel",
                      render: (value) => channels[value as PaymentChannel],
                    },
                    {
                      title: "状态",
                      key: "enabled",
                      render: (_, row) => (
                        <Tag color={row.enabled ? "green" : "default"}>
                          {row.enabled ? "启用" : "停用"} · V{row.version}
                        </Tag>
                      ),
                    },
                    {
                      title: "操作",
                      key: "action",
                      render: (_, row) =>
                        can("payments:channels") && (
                          <Button
                            type="link"
                            onClick={() =>
                              request({
                                action: "save-channel",
                                configId: row.configId,
                                version: row.version,
                                enabled: !row.enabled,
                                reason: "",
                                idempotencyKey: "",
                              })
                            }
                          >
                            {row.enabled ? "停用渠道" : "启用渠道"}
                          </Button>
                        ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: "reconcile",
            label: "账单文件与差异",
            children: (
              <Card title="上传演示对账文件">
                <Space direction="vertical" size={16} style={{ width: "100%" }}>
                  <Space wrap>
                    <Select
                      aria-label="对账渠道"
                      value={channel}
                      onChange={setChannel}
                      style={{ width: 150 }}
                      options={Object.entries(channels).map(
                        ([value, label]) => ({ value, label }),
                      )}
                    />
                    <Input
                      aria-label="对账账单日"
                      type="date"
                      value={statementDate}
                      onChange={(event) => setStatementDate(event.target.value)}
                    />
                    {can("payments:export") && (
                      <Button
                        onClick={async () => {
                          try {
                            download(
                              await service.sample(
                                token,
                                channel,
                                statementDate,
                              ),
                            );
                          } catch (err) {
                            api.error(
                              err instanceof Error
                                ? err.message
                                : "示例下载失败",
                            );
                          }
                        }}
                      >
                        下载演示账单
                      </Button>
                    )}
                    {can("payments:reconcile") && (
                      <Upload
                        accept=".csv"
                        showUploadList={false}
                        beforeUpload={async (file) => {
                          setUploading(true);
                          try {
                            if (
                              !/\.csv$/i.test(file.name) ||
                              file.size > 1024 * 1024 ||
                              !file.size
                            )
                              throw new Error("请选择非空且不超过1MB的CSV文件");
                            setCsv(await file.text());
                            setFileName(file.name);
                          } catch (err) {
                            setCsv("");
                            setFileName("");
                            api.error(
                              err instanceof Error ? err.message : "读取失败",
                            );
                          } finally {
                            setUploading(false);
                          }
                          return false;
                        }}
                      >
                        <Button loading={uploading}>选择演示CSV</Button>
                      </Upload>
                    )}
                  </Space>
                  <Typography.Text>
                    已选文件：{fileName || "未选择"}
                  </Typography.Text>
                  {can("payments:reconcile") && (
                    <Button
                      type="primary"
                      disabled={!csv || uploading}
                      onClick={() =>
                        request({
                          action: "reconcile",
                          channel,
                          statementDate,
                          fileName,
                          csv,
                          reason: "",
                          idempotencyKey: "",
                        })
                      }
                    >
                      提交对账任务
                    </Button>
                  )}
                  <Table
                    rowKey="jobId"
                    dataSource={(catalog?.jobs ?? []).filter(
                      (row) => row.kind === "reconcile",
                    )}
                    scroll={{ x: 950 }}
                    pagination={pagePaginationDefaults}
                    columns={[
                      { title: "对账任务", dataIndex: "reconciliationJobId" },
                      { title: "文件", dataIndex: "fileName" },
                      {
                        title: "渠道",
                        key: "channel",
                        render: (_, row) =>
                          row.channel ? channels[row.channel] : "—",
                      },
                      { title: "账单日", dataIndex: "statementDate" },
                      {
                        title: "状态",
                        key: "status",
                        render: (_, row) => jobLabels[row.status],
                      },
                      {
                        title: "差异项数",
                        key: "diffCount",
                        render: (_, row) => (row.differences ?? []).length,
                      },
                      {
                        title: "操作",
                        key: "action",
                        render: (_, row) => (
                          <Space size={0} wrap>
                            <Button
                              type="link"
                              onClick={() => setJobId(row.jobId)}
                            >
                              查看差异
                            </Button>
                            {can("payments:export") && (
                              <>
                                <Button
                                  type="link"
                                  onClick={() =>
                                    startExport(row.jobId, "source")
                                  }
                                >
                                  下载原文件
                                </Button>
                                <Button
                                  type="link"
                                  disabled={row.status !== "SUCCEEDED"}
                                  onClick={() =>
                                    startExport(row.jobId, "differences")
                                  }
                                >
                                  下载差异
                                </Button>
                              </>
                            )}
                          </Space>
                        ),
                      },
                    ]}
                  />
                </Space>
              </Card>
            ),
          },
          {
            key: "jobs",
            label: `处理任务（${(catalog?.jobs ?? []).length}）`,
            children: (
              <Card title="请求与服务处理回执">
                <Table
                  rowKey="jobId"
                  dataSource={catalog?.jobs ?? []}
                  scroll={{ x: 1100 }}
                  pagination={pagePaginationDefaults}
                  columns={[
                    {
                      title: "任务类型",
                      key: "kind",
                      width: 120,
                      render: (_, row) => kinds[row.kind],
                    },
                    { title: "任务ID", dataIndex: "jobId", width: 160 },
                    { title: "请求号", dataIndex: "requestId", width: 160 },
                    {
                      title: "状态",
                      key: "status",
                      width: 110,
                      render: (_, row) => (
                        <Tag
                          color={
                            row.status === "SUCCEEDED"
                              ? "green"
                              : row.status === "FAILED"
                                ? "red"
                                : "blue"
                          }
                        >
                          {jobLabels[row.status]}
                        </Tag>
                      ),
                    },
                    { title: "结果", dataIndex: "result" },
                    { title: "处理人", dataIndex: "operatorName", width: 110 },
                    {
                      title: "时间",
                      key: "time",
                      width: 170,
                      render: (_, row) => formatUserDate(row.createdAt),
                    },
                    {
                      title: "操作",
                      key: "action",
                      width: 100,
                      render: (_, row) => (
                        <Button type="link" onClick={() => setJobId(row.jobId)}>
                          任务详情
                        </Button>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: "audit",
            label: `操作记录（${(catalog?.audit ?? []).length}）`,
            children: (
              <Table
                rowKey="operationId"
                dataSource={catalog?.audit ?? []}
                scroll={{ x: 950 }}
                pagination={pagePaginationDefaults}
                columns={[
                  { title: "操作", dataIndex: "action" },
                  { title: "对象", dataIndex: "targetId" },
                  { title: "结果", dataIndex: "detail" },
                  { title: "原因", dataIndex: "reason" },
                  { title: "请求号", dataIndex: "requestId" },
                  { title: "操作人", dataIndex: "operatorName" },
                  {
                    title: "时间",
                    key: "time",
                    render: (_, row) => formatUserDate(row.occurredAt),
                  },
                ]}
              />
            ),
          },
        ]}
      />
      {paymentId && payment && (
        <Drawer
          open
          width={1000}
          title="支付单与支付尝试"
          onClose={() => setPaymentId(null)}
        >
          <Space direction="vertical" size={20} style={{ width: "100%" }}>
            {buttons(payment)}
            <Descriptions
              bordered
              size="small"
              column={2}
              items={[
                {
                  key: "id",
                  label: "支付单ID",
                  span: 2,
                  children: payment.paymentId,
                },
                { key: "order", label: "订单", children: payment.orderNo },
                { key: "account", label: "账号", children: payment.accountId },
                {
                  key: "status",
                  label: "本地状态",
                  children: localLabels[payment.status],
                },
                {
                  key: "amount",
                  label: "金额",
                  children: money(payment.amount),
                },
                {
                  key: "trade",
                  label: "渠道交易号快照",
                  span: 2,
                  children: payment.channelTradeNo ?? "—",
                },
                {
                  key: "verified",
                  label: "最近核验",
                  span: 2,
                  children: payment.verification
                    ? `${payment.verification.status} · ${payment.verification.detail} · ${formatUserDate(payment.verification.checkedAt)}`
                    : "未核验",
                },
              ]}
            />
            <Table
              rowKey="attemptId"
              dataSource={(catalog?.attempts ?? []).filter(
                (row) => row.paymentId === paymentId,
              )}
              pagination={false}
              scroll={{ x: 800 }}
              columns={[
                { title: "尝试ID", dataIndex: "attemptId" },
                {
                  title: "平台",
                  key: "platform",
                  render: (_, row) => platforms[row.platform],
                },
                {
                  title: "渠道",
                  key: "channel",
                  render: (_, row) => channels[row.channel],
                },
                { title: "状态", dataIndex: "status" },
                { title: "请求号", dataIndex: "requestId" },
              ]}
            />
          </Space>
        </Drawer>
      )}
      {jobId && job && (
        <Drawer
          open
          width={1050}
          title={`${kinds[job.kind]} · 任务详情`}
          onClose={() => setJobId(null)}
        >
          <Space direction="vertical" size={20} style={{ width: "100%" }}>
            <Alert
              type={
                job.status === "FAILED"
                  ? "error"
                  : job.status === "PROCESSING"
                    ? "info"
                    : "success"
              }
              message={`${jobLabels[job.status]}：${job.result}`}
            />
            <Descriptions
              bordered
              column={1}
              size="small"
              items={[
                { key: "id", label: "任务ID", children: job.jobId },
                { key: "request", label: "请求号", children: job.requestId },
                {
                  key: "payment",
                  label: "支付单ID",
                  children: job.paymentId ?? "账单文件任务",
                },
                {
                  key: "operator",
                  label: "处理人 / 原因",
                  children: `${job.operatorName} · ${job.reason}`,
                },
                {
                  key: "time",
                  label: "提交 / 完成",
                  children: `${formatUserDate(job.createdAt)} / ${job.completedAt ? formatUserDate(job.completedAt) : "处理中"}`,
                },
                {
                  key: "receipt",
                  label: "Mock补偿回执",
                  children: job.receiptId ?? "—",
                },
              ]}
            />
            {job.kind === "reconcile" && (
              <>
                <Typography.Title level={5}>
                  差异明细（{(job.differences ?? []).length}）
                </Typography.Title>
                <Table
                  rowKey="id"
                  dataSource={job.differences ?? []}
                  scroll={{ x: 850 }}
                  pagination={modalPaginationDefaults}
                  columns={[
                    { title: "支付单ID", dataIndex: "paymentId" },
                    {
                      title: "原因",
                      dataIndex: "reason",
                      render: (value) =>
                        differences[value as keyof typeof differences],
                    },
                    {
                      title: "本地金额",
                      dataIndex: "localAmount",
                      render: money,
                    },
                    {
                      title: "渠道金额",
                      dataIndex: "channelAmount",
                      render: money,
                    },
                    { title: "说明", dataIndex: "detail" },
                  ]}
                />
                {can("payments:export") && (
                  <Space>
                    <Button onClick={() => startExport(job.jobId, "source")}>
                      下载原文件
                    </Button>
                    <Button
                      disabled={job.status !== "SUCCEEDED"}
                      onClick={() => startExport(job.jobId, "differences")}
                    >
                      下载差异
                    </Button>
                  </Space>
                )}
              </>
            )}
          </Space>
        </Drawer>
      )}
      {(pending || exporting) && (
        <Modal
          open
          title={
            exporting
              ? "下载演示对账文件"
              : pending?.action === "save-channel"
                ? "核对渠道开关"
                : pending?.action === "reconcile"
                  ? "提交对账任务"
                  : pending?.action === "query"
                    ? "提交主动查单"
                    : "提交异常补单任务"
          }
          maskClosable={false}
          onCancel={() => {
            if (!busy) {
              setPending(null);
              setExporting(null);
            }
          }}
          onOk={() => void confirm()}
          okText="确认操作"
          cancelText="返回修改"
          confirmLoading={busy}
          cancelButtonProps={{ disabled: busy }}
          okButtonProps={{ disabled: blocked }}
        >
          <Space direction="vertical" size={16} style={{ width: "100%" }}>
            <p>
              {exporting
                ? `任务 ${exporting.jobId} · ${exporting.kind}`
                : pending && "paymentId" in pending
                  ? pending.paymentId
                  : pending?.action === "reconcile"
                    ? `${pending.fileName} · ${channels[pending.channel]} · ${pending.statementDate}`
                    : pending?.action === "save-channel"
                      ? `${pending.configId} → ${pending.enabled ? "启用" : "停用"}`
                      : ""}
            </p>
            <Input.TextArea
              aria-label="备注"
              rows={3}
              maxLength={200}
              showCount
              placeholder="请填写操作原因"
              value={reason}
              disabled={busy || blocked}
              onChange={(event) => setReason(event.target.value)}
            />
            {submitError && <Alert type="error" message={submitError} />}
            {blocked && (
              <Button
                onClick={() => {
                  setPending(null);
                  setExporting(null);
                  setRefresh((value) => value + 1);
                }}
              >
                关闭并刷新
              </Button>
            )}
          </Space>
        </Modal>
      )}
    </Space>
  );
}

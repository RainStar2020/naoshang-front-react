import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Cascader,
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
  message,
} from "antd";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { hasPermission } from "../auth/access";
import { formatUserDate } from "../components/UserDetailDrawer";
import { storeService as service } from "../services/stores";
import {
  StoreError,
  storeStatusLabels,
  type StoreCatalog,
  type StoreCoach,
  type StoreDetail,
  type StoreList,
  type StoreMutation,
  type StoreOwner,
  type StoreProfile,
  type StoreQuery,
  type StoreStaffBrief,
  type StoreStatus,
} from "../types/stores";
import HqDataSourceAlert from "../components/HqDataSourceAlert";
import { DebouncedSearchInput } from "../components/DebouncedSearchInput";
import SummaryTable from "../components/SummaryTable";
import { pagePagination } from "../utils/pagination";

const money = (n: number) => `￥${Number(n || 0).toFixed(2)}`;

// 确认弹窗只展示用户可理解的操作说明，不暴露 action、请求号、版本等内部字段
function storePendingConfirmText(p: StoreMutation): string {
  switch (p.action) {
    case "create":
      return `创建门店「${p.name}」`;
    case "save-profile":
      return `保存门店「${p.name}」的资料`;
    case "change-owner":
      return `更换门店「${p.storeId}」的店主`;
    case "set-status":
      return `更新门店「${p.storeId}」的营业状态`;
    case "set-coach-status":
      return `更新门店「${p.storeId}」健脑官的状态`;
    case "mark-coach-credential-reset":
      return `重置门店「${p.storeId}」健脑官的登录密码，并当场展示一次性口令`;
    default:
      return "确认提交该操作";
  }
}
const statusColor: Record<StoreStatus, string> = {
  ACTIVE: "green",
  FROZEN: "orange",
  CLOSED: "default",
};

type ProfileForm = {
  name: string;
  managerName: string;
  managerPhone: string;
  address: string;
  regionCodes: string[];
  regionNames: string[];
  feeAmount: number;
  minimumFeeAmount: number;
  storefrontAssetId: string;
  storefrontUrl: string;
  agentId: string | undefined;
};

export default function Stores() {
  const { session } = useAuth();
  const { token, account } = session!;
  const canManage = hasPermission(account, "stores:manage");
  const [query, setQuery] = useState<StoreQuery>({ page: 1, pageSize: 20 });
  const [list, setList] = useState<StoreList | null>(null);
  const [catalog, setCatalog] = useState<StoreCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StoreDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [editing, setEditing] = useState<StoreProfile | null>(null);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    row: StoreProfile;
    status: StoreStatus;
  } | null>(null);
  const [coachStatus, setCoachStatus] = useState<{
    coach: StoreCoach;
    status: "ACTIVE" | "FROZEN";
  } | null>(null);
  const [coachReset, setCoachReset] = useState<StoreCoach | null>(null);
  const [issuedPassword, setIssuedPassword] = useState<{ name: string; password: string; mustChangePassword: boolean } | null>(null);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    storeId: "",
    code: "",
    address: "",
    managerName: "",
    managerPhone: "",
    ownerAccountId: "",
  });
  const [ownerTarget, setOwnerTarget] = useState<StoreProfile | null>(null);
  const [ownerAccountId, setOwnerAccountId] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<StoreMutation | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [api, holder] = message.useMessage();

  useEffect(() => {
    let alive = true;
    setCatalog(null);
    setCatalogError("");
    service
      .catalog(token)
      .then((value) => {
        if (alive) setCatalog(value);
      })
      .catch((err) => {
        if (alive) setCatalogError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [token, refresh]);

  useEffect(() => {
    let alive = true;
    setList(null);
    setError("");
    setLoading(true);
    service
      .list(token, query)
      .then((value) => {
        if (alive) setList(value);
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
  }, [token, query, refresh]);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setDetailError("");
    if (detailId)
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
  }, [token, detailId, refresh]);

  const regionOptions = useMemo(() => catalog?.regionOptions ?? [], [catalog]);

  function codesToNames(codes: string[]): string[] {
    const names: string[] = [];
    let level = regionOptions;
    for (const code of codes) {
      const hit = level.find((item) => item.value === code);
      if (!hit) return [];
      names.push(hit.label);
      level = hit.children ?? [];
    }
    return names;
  }

  function openEdit(row: StoreProfile) {
    setEditing(row);
    setForm({
      name: row.name,
      managerName: row.managerName,
      managerPhone: row.managerPhone || row.contact.replace(/^[^0-9]*/, "").slice(-11),
      address: row.address,
      regionCodes: [...row.regionCodes],
      regionNames: [...row.regionNames],
      feeAmount: row.feeAmount,
      minimumFeeAmount: row.minimumFeeAmount,
      storefrontAssetId: row.storefrontAssetId ?? "",
      storefrontUrl: row.storefrontUrl ?? "",
      agentId: row.agentId ?? undefined,
    });
    setReason("");
    setPending(null);
    setSubmitError("");
    setBlocked(false);
  }

  function openCreate() {
    setCreating(true);
    setCreateForm({
      name: "",
      storeId: "",
      code: "",
      address: "",
      managerName: "",
      managerPhone: "",
      ownerAccountId: "",
    });
    setReason("");
    setPending(null);
    setSubmitError("");
    setBlocked(false);
  }

  function openChangeOwner(row: StoreProfile) {
    setOwnerTarget(row);
    setOwnerAccountId(row.ownerAccountId ?? "");
    setReason("");
    setPending(null);
    setSubmitError("");
    setBlocked(false);
  }

  function prepareCreate() {
    if (!createForm.name.trim()) {
      setSubmitError("请填写门店名称");
      return;
    }
    setSubmitError("");
    setPending({
      action: "create",
      name: createForm.name.trim(),
      ...(createForm.storeId.trim()
        ? { storeId: createForm.storeId.trim() }
        : {}),
      ...(createForm.code.trim() ? { code: createForm.code.trim() } : {}),
      ...(createForm.address.trim()
        ? { address: createForm.address.trim() }
        : {}),
      ...(createForm.managerName.trim()
        ? { managerName: createForm.managerName.trim() }
        : {}),
      ...(createForm.managerPhone.trim()
        ? { managerPhone: createForm.managerPhone.trim() }
        : {}),
      ...(createForm.ownerAccountId.trim()
        ? { ownerAccountId: createForm.ownerAccountId.trim() }
        : {}),
      version: 0,
      reason: reason.trim() || "（无备注）",
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function prepareChangeOwner() {
    if (!ownerTarget || !ownerAccountId.trim()) {
      setSubmitError("请填写店主账号 ID");
      return;
    }
    setSubmitError("");
    setPending({
      action: "change-owner",
      storeId: ownerTarget.storeId,
      ownerAccountId: ownerAccountId.trim(),
      version: ownerTarget.version,
      reason: reason.trim() || "（无备注）",
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function prepareProfile() {
    if (!editing || !form) {
      setSubmitError("请完善资料");
      return;
    }
    const names =
      (form.regionNames ?? []).length === 3
        ? form.regionNames
        : codesToNames(form.regionCodes);
    if (form.regionCodes.length !== 3 || names.length !== 3) {
      setSubmitError("请选择完整省市区");
      return;
    }
    const asset = form.storefrontAssetId.trim() || null;
    const url = form.storefrontUrl.trim() || null;
    setSubmitError("");
    setPending({
      action: "save-profile",
      storeId: editing.storeId,
      name: form.name.trim(),
      managerName: form.managerName.trim(),
      managerPhone: form.managerPhone.trim(),
      address: form.address.trim(),
      regionCodes: form.regionCodes as [string, string, string],
      regionNames: names as [string, string, string],
      feeAmount: form.feeAmount,
      minimumFeeAmount: form.minimumFeeAmount,
      storefrontAssetId: asset,
      storefrontUrl: url,
      agentId: form.agentId ?? null,
      version: editing.version,
      reason: reason.trim() || "（无备注）",
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function prepareStatus() {
    if (!statusTarget) {
      setSubmitError("无可提交操作");
      return;
    }
    setSubmitError("");
    setPending({
      action: "set-status",
      storeId: statusTarget.row.storeId,
      status: statusTarget.status,
      version: statusTarget.row.version,
      reason: reason.trim() || "（无备注）",
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function prepareCoachStatus() {
    if (!coachStatus) {
      setSubmitError("无可提交操作");
      return;
    }
    setSubmitError("");
    setPending({
      action: "set-coach-status",
      storeId: coachStatus.coach.storeId,
      coachId: coachStatus.coach.coachId,
      status: coachStatus.status,
      version: coachStatus.coach.version,
      reason: reason.trim() || "（无备注）",
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function prepareCoachReset() {
    if (!coachReset) {
      setSubmitError("无可提交操作");
      return;
    }
    if (!reason.trim()) {
      setSubmitError("请填写重置原因");
      return;
    }
    setSubmitError("");
    setPending({
      action: "mark-coach-credential-reset",
      storeId: coachReset.storeId,
      coachId: coachReset.coachId,
      version: coachReset.version,
      reason: reason.trim(),
      idempotencyKey: crypto.randomUUID(),
    });
  }

  async function submit() {
    if (!pending || busy || blocked) return;
    setBusy(true);
    setSubmitError("");
    try {
      const result = (await service.mutate(token, pending)) as {
        detail?: StoreDetail;
        store?: StoreProfile;
        oneTimePassword?: string;
        mustChangePassword?: boolean;
      };
      const createdId = result.detail?.store?.storeId ?? result.store?.storeId;
      if (createdId) setDetailId(createdId);
      const resetName = coachReset?.displayName || "健脑官";
      setEditing(null);
      setCreating(false);
      setOwnerTarget(null);
      setStatusTarget(null);
      setCoachStatus(null);
      setCoachReset(null);
      setPending(null);
      setRefresh((n) => n + 1);
      if (pending.action === "mark-coach-credential-reset" && result.oneTimePassword) {
        setIssuedPassword({
          name: resetName,
          password: result.oneTimePassword,
          mustChangePassword: result.mustChangePassword !== false,
        });
      }
      api.success(
        pending.action === "create"
          ? "门店已创建"
          : pending.action === "change-owner"
            ? "店主已更换"
            : pending.action === "mark-coach-credential-reset"
              ? "已重置密码，请当场复制一次性口令"
              : "操作已完成",
      );
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "结果未知，请沿用原请求重试",
      );
      if (err instanceof StoreError) setBlocked(true);
    } finally {
      setBusy(false);
    }
  }

  function closeEditors() {
    if (busy) return;
    setEditing(null);
    setCreating(false);
    setOwnerTarget(null);
    setStatusTarget(null);
    setCoachStatus(null);
    setCoachReset(null);
    setPending(null);
    setSubmitError("");
    setBlocked(false);
  }

  return (
    <Space direction="vertical" size={20} style={{ width: "100%" }}>
      {holder}
      <Space style={{ width: "100%", justifyContent: "space-between" }}>
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            门店信息
          </Typography.Title>
          <Typography.Text type="secondary">
            HQ-19：监管门店主档与健脑官异常干预；任职/角色字典见「门店员工」（非
            HQ-18 区域代理）。
          </Typography.Text>
        </div>
        <Space>
          {/* 暂时隐藏新增门店按钮，恢复时去掉 false && */}
          {false && canManage && (
            <Button type="primary" onClick={openCreate}>
              新增门店
            </Button>
          )}
          <Button onClick={() => setRefresh((n) => n + 1)}>刷新</Button>
        </Space>
      </Space>
      <HqDataSourceAlert
        mockMessage="内存 Mock，整页刷新恢复种子。金额按元展示与存储；密码永不回显。监管写须原因/版本/幂等/确认；不替代小程序/门店日常开店流。"
        mockDescription={
          <span>
            完整员工角色与任职 CRUD 见{" "}
            <Link to="/staff-roles">门店员工</Link>
            。本页任职列表只读。健脑官重置密码会当场给出一次性口令，列表和详情不回显密码。
          </span>
        }
      />
      {catalogError && <Alert type="error" message={catalogError} />}
      <Card>
        <Space wrap>
          <DebouncedSearchInput
            aria-label="门店搜索"
            placeholder="名称 / 编号 / 负责人 / 电话 / 地址"
            allowClear
            value={query.keyword}
            onChange={(keyword) =>
              setQuery((v) => ({ ...v, keyword, page: 1 }))
            }
            style={{ width: 280 }}
          />
          <Select
            aria-label="筛选营业状态"
            allowClear
            placeholder="全部状态"
            style={{ width: 140 }}
            value={query.status}
            onChange={(status) => setQuery((v) => ({ ...v, status, page: 1 }))}
            options={Object.entries(storeStatusLabels).map(
              ([value, label]) => ({ value, label }),
            )}
          />
          <Select
            aria-label="筛选归属代理"
            allowClear
            placeholder="全部代理"
            style={{ width: 220 }}
            value={query.agentId}
            onChange={(agentId) =>
              setQuery((v) => ({ ...v, agentId, page: 1 }))
            }
            options={(catalog?.agents ?? []).map((row) => ({
              value: row.agentId,
              label: row.name,
            }))}
          />
          <Button onClick={() => setQuery({ page: 1, pageSize: 20 })}>
            重置筛选
          </Button>
        </Space>
      </Card>
      {error && <Alert type="error" message={error} />}
      {list && (
        <SummaryTable
          items={[
            { key: "stores", label: "门店总数", value: list.summary.stores },
            { key: "active", label: "营业中", value: list.summary.active },
            { key: "frozen", label: "已冻结", value: list.summary.frozen },
            { key: "closed", label: "已停业", value: list.summary.closed },
            {
              key: "coachesActive",
              label: "在职健脑官",
              value: list.summary.coachesActive,
            },
          ]}
        />
      )}
      <Card title="门店主档">
        <Table<StoreProfile>
          rowKey="storeId"
          loading={loading}
          dataSource={list?.items ?? []}
          scroll={{ x: 1600 }}
          pagination={pagePagination({
            page: query.page,
            pageSize: query.pageSize,
            total: list?.total ?? 0,
            showTotal: (total) => `共${total}家门店`,
            onChange: (page, pageSize) =>
              setQuery((v) => ({ ...v, page, pageSize })),
          })}
          columns={[
            {
              title: "门店",
              key: "s",
              width: 180,
              ellipsis: true,
              render: (_, row) => <strong>{row.name}</strong>,
            },
            {
              title: "编号",
              key: "number",
              width: 120,
              render: (_, row) => row.number || "—",
            },
            {
              title: "状态",
              key: "status",
              width: 100,
              render: (_, row) => (
                <Tag color={statusColor[row.status]}>
                  {storeStatusLabels[row.status]}
                </Tag>
              ),
            },
            {
              title: "地区",
              key: "region",
              width: 160,
              ellipsis: true,
              render: (_, row) =>
                (row.regionNames ?? []).filter(Boolean).join(" / ") || "未设置",
            },
            {
              title: "地址",
              key: "address",
              width: 200,
              ellipsis: true,
              render: (_, row) => row.address || "—",
            },
            {
              title: "店长 / 联系方式",
              key: "m",
              width: 160,
              render: (_, row) => (
                <span>
                  {row.managerName} / {row.contact}
                </span>
              ),
            },
            {
              title: "门店月费（元）",
              key: "f",
              width: 120,
              render: (_, row) => money(row.feeAmount),
            },
            {
              title: "最低月费（元）",
              key: "minFee",
              width: 120,
              render: (_, row) => money(row.minimumFeeAmount),
            },
            {
              title: "归属代理",
              key: "ag",
              width: 160,
              render: (_, row) => row.agentName ?? "未绑定",
            },
            {
              title: "操作",
              key: "op",
              fixed: "right",
              width: 320,
              render: (_, row) => (
                <Space wrap size={0}>
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setDetailId(row.storeId)}
                  >
                    详情
                  </Button>
                  {canManage && row.status !== "CLOSED" && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => openEdit(row)}
                    >
                      编辑主档
                    </Button>
                  )}
                  {canManage && row.status !== "CLOSED" && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => openChangeOwner(row)}
                    >
                      更换店主
                    </Button>
                  )}
                  {canManage && row.status === "ACTIVE" && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        setStatusTarget({ row, status: "FROZEN" });
                        setReason("");
                        setPending(null);
                        setSubmitError("");
                        setBlocked(false);
                      }}
                    >
                      冻结
                    </Button>
                  )}
                  {canManage && row.status === "FROZEN" && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        setStatusTarget({ row, status: "ACTIVE" });
                        setReason("");
                        setPending(null);
                        setSubmitError("");
                        setBlocked(false);
                      }}
                    >
                      解冻
                    </Button>
                  )}
                  {canManage && row.status !== "CLOSED" && (
                    <Button
                      type="link"
                      size="small"
                      danger
                      onClick={() => {
                        setStatusTarget({ row, status: "CLOSED" });
                        setReason("");
                        setPending(null);
                        setSubmitError("");
                        setBlocked(false);
                      }}
                    >
                      停业
                    </Button>
                  )}
                  {canManage && row.status === "CLOSED" && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        setStatusTarget({ row, status: "ACTIVE" });
                        setReason("");
                        setPending(null);
                        setSubmitError("");
                        setBlocked(false);
                      }}
                    >
                      复业
                    </Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Drawer
        title="门店详情"
        width={920}
        open={!!detailId}
        onClose={() => setDetailId(null)}
      >
        {detailError && <Alert type="error" message={detailError} />}
        {!detail && !detailError && (
          <Typography.Text>正在加载…</Typography.Text>
        )}
        {detail && (
          <Tabs
            items={[
              {
                key: "profile",
                label: "主档",
                children: (
                  <Space
                    direction="vertical"
                    style={{ width: "100%" }}
                    size={16}
                  >
                    <Descriptions
                      bordered
                      size="small"
                      column={1}
                      items={[
                        {
                          key: "n",
                          label: "名称",
                          children: detail.store.name,
                        },
                        {
                          key: "num",
                          label: "编号",
                          children: detail.store.number,
                        },
                        {
                          key: "st",
                          label: "状态",
                          children: storeStatusLabels[detail.store.status],
                        },
                        {
                          key: "m",
                          label: "负责人",
                          children: detail.store.managerName,
                        },
                        {
                          key: "contact",
                          label: "电话",
                          children: detail.store.contact,
                        },
                        {
                          key: "r",
                          label: "地区",
                          children: (detail.store.regionNames ?? []).filter(Boolean).join(" / ") || "未设置",
                        },
                        {
                          key: "addr",
                          label: "地址",
                          children: detail.store.address,
                        },
                        {
                          key: "f",
                          label: "合店费用",
                          children: money(detail.store.feeAmount),
                        },
                        {
                          key: "minf",
                          label: "费用下限",
                          children: money(detail.store.minimumFeeAmount),
                        },
                        {
                          key: "sf",
                          label: "门头照",
                          children: detail.store.storefrontUrl ? (
                            <a
                              href={detail.store.storefrontUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {detail.store.storefrontAssetId}
                            </a>
                          ) : (
                            "未上传"
                          ),
                        },
                        {
                          key: "ag",
                          label: "归属代理",
                          children: detail.store.agentName ?? "未绑定",
                        },
                        {
                          key: "oc",
                          label: "合店老板人数",
                          children: detail.store.ownerCount,
                        },
                        {
                          key: "o",
                          label: "开业时间",
                          children: formatUserDate(detail.store.openedAt),
                        },
                        // {
                        //   key: "oa",
                        //   label: "店主账号",
                        //   children: detail.store.ownerAccountId ?? "未设置",
                        // },
                      ]}
                    />
                    {canManage && detail.store.status !== "CLOSED" && (
                      <Space>
                        <Button
                          type="primary"
                          onClick={() => openEdit(detail.store)}
                        >
                          编辑主档
                        </Button>
                        <Button onClick={() => openChangeOwner(detail.store)}>
                          更换店主
                        </Button>
                      </Space>
                    )}
                  </Space>
                ),
              },
              {
                key: "owners",
                label: `合店老板详情（${(detail.owners ?? []).length}）`,
                children: (
                  <Table<StoreOwner>
                    rowKey={(row) => row.ownerId || row.accountId || row.displayId || row.name}
                    dataSource={detail.owners ?? []}
                    pagination={false}
                    scroll={{ x: 1150 }}
                    locale={{ emptyText: "暂无合店老板" }}
                    columns={[
                      {
                        title: "姓名",
                        dataIndex: "name",
                        key: "name",
                        width: 100,
                      },
                      {
                        title: "手机号",
                        dataIndex: "phone",
                        key: "phone",
                        width: 130,
                        render: (value: string) => value || "—",
                      },
                      {
                        title: "身份",
                        dataIndex: "roleLabel",
                        key: "role",
                        width: 120,
                      },
                      {
                        title: "经营状态",
                        key: "operatingStatus",
                        width: 110,
                        render: (_: unknown, row: StoreOwner) =>
                          row.operatingStatus ? (
                            <Tag color="success">{row.operatingStatus}</Tag>
                          ) : (
                            "—"
                          ),
                      },
                      {
                        title: "合同期",
                        key: "contractMonths",
                        width: 90,
                        render: (_: unknown, row: StoreOwner) =>
                          row.contractMonths != null
                            ? `${row.contractMonths} 个月`
                            : "—",
                      },
                      {
                        title: "申请时间",
                        key: "applyTime",
                        width: 170,
                        render: (_: unknown, row: StoreOwner) =>
                          formatUserDate(row.applyTime ?? null),
                      },
                      {
                        title: "合作结束时间",
                        key: "endTime",
                        width: 170,
                        render: (_: unknown, row: StoreOwner) =>
                          formatUserDate(row.endTime ?? null),
                      },
                      {
                        title: "年度权益",
                        key: "annualEntitlement",
                        width: 170,
                        render: (_: unknown, row: StoreOwner) => {
                          const entitlement = row.annualEntitlement
                          if (!entitlement) return "—"
                          return (
                            <span>
                              <Tag
                                color={
                                  String(entitlement.status).toLowerCase() ===
                                  "active"
                                    ? "processing"
                                    : "default"
                                }
                              >
                                {String(entitlement.status).toLowerCase() ===
                                "active"
                                  ? "生效中"
                                  : entitlement.status}
                              </Tag>
                              <br />
                              <Typography.Text
                                type="secondary"
                                style={{ fontSize: 12 }}
                              >
                                {formatUserDate(entitlement.expiresAt)}
                              </Typography.Text>
                            </span>
                          )
                        },
                      },
                      {
                        title: "账号ID",
                        key: "accountId",
                        width: 180,
                        render: (_: unknown, row: StoreOwner) =>
                          row.accountId || row.ownerId || "—",
                      },
                    ]}
                  />
                ),
              },
              {
                key: "coaches",
                label: `健脑官监管（${detail.coaches.length}）`,
                children: (
                  <Table<StoreCoach>
                    rowKey="coachId"
                    dataSource={detail.coaches}
                    pagination={false}
                    columns={[
                      {
                        title: "姓名",
                        dataIndex: "displayName",
                        key: "displayName",
                      },
                      {
                        title: "手机号",
                        dataIndex: "loginAccount",
                        key: "loginAccount",
                      },
                      {
                        title: "状态",
                        key: "s",
                        render: (_, row) => <Tag>{row.status}</Tag>,
                      },
                      {
                        title: "操作",
                        key: "op",
                        render: (_, row) =>
                          canManage &&
                          detail.store.status !== "CLOSED" &&
                          row.status === "ACTIVE" ? (
                            <Button
                              type="link"
                              size="small"
                              onClick={() => {
                                setCoachStatus({
                                  coach: row,
                                  status: "FROZEN",
                                });
                                setReason("");
                                setPending(null);
                                setSubmitError("");
                                setBlocked(false);
                              }}
                            >
                              停用
                            </Button>
                          ) : null,
                      },
                    ]}
                  />
                ),
              },
              // {
              //   key: 'staff', label: `任职摘要（${detail.staff.length}）`,
              //   children: <Space direction="vertical" style={{ width: '100%' }}>
              //     <Alert type="info" showIcon message="只读摘要" description={<span>新建/改角色/离职等请前往 <Link to="/staff-roles">门店员工</Link>。</span>} />
              //     <Table<StoreStaffBrief> rowKey="assignmentId" dataSource={detail.staff} pagination={false}
              //       columns={[
              //         { title: '姓名', dataIndex: 'displayName' },
              //         { title: '登录账号', dataIndex: 'loginAccount' },
              //         { title: '角色', dataIndex: 'roleTitle' },
              //         { title: '状态', dataIndex: 'status' },
              //         { title: '凭证', key: 'c', render: (_, row) => row.credentialSet ? '已设' : '未设' },

              //       ]}
              //     />
              //   </Space>,
              // },
              // {
              //   key: "audit",
              //   label: `本店审计（${detail.audit.length}）`,
              //   children: (
              //     <Table
              //       rowKey="operationId"
              //       dataSource={detail.audit}
              //       pagination={{ pageSize: 8 }}
              //       columns={[
              //         { title: "操作", dataIndex: "action" },
              //         {
              //           title: "变更",
              //           key: "c",
              //           render: (_, row) => `${row.before} → ${row.after}`,
              //         },
              //         { title: "原因", dataIndex: "reason" },
              //         {
              //           title: "时间",
              //           key: "t",
              //           render: (_, row) => formatUserDate(row.occurredAt),
              //         },
              //       ]}
              //     />
              //   ),
              // },
            ]}
          />
        )}
      </Drawer>

      <Modal
        title="编辑门店主档"
        open={!!editing}
        onCancel={closeEditors}
        width={720}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareProfile}>
              核对变更
            </Button>
          </Space>
        }
      >
        {editing && form && (
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            <Typography.Text>门店编号：{editing.storeId}</Typography.Text>
            <Typography.Text strong>门店名称</Typography.Text>
            <Input
              aria-label="门店名称"
              value={form.name}
              maxLength={60}
              onChange={(e) =>
                setForm((v) => v && { ...v, name: e.target.value })
              }
              placeholder="门店名称"
            />
            <Typography.Text strong>负责人姓名</Typography.Text>
            <Input
              aria-label="负责人"
              value={form.managerName}
              maxLength={30}
              onChange={(e) =>
                setForm((v) => v && { ...v, managerName: e.target.value })
              }
              placeholder="负责人姓名"
            />
            <Typography.Text strong>负责人联系电话</Typography.Text>
            <Input
              aria-label="联系手机"
              value={form.managerPhone}
              maxLength={11}
              onChange={(e) =>
                setForm((v) => v && { ...v, managerPhone: e.target.value })
              }
              placeholder="11 位手机号"
            />
            <Typography.Text strong>所在地区</Typography.Text>
            <Cascader
              aria-label="门店地区"
              style={{ width: "100%" }}
              options={regionOptions}
              value={form.regionCodes}
              fieldNames={{
                label: "label",
                value: "value",
                children: "children",
              }}
              onChange={(codes, selected) =>
                setForm(
                  (v) =>
                    v && {
                      ...v,
                      regionCodes: (codes as string[]) ?? [],
                      regionNames: (selected ?? []).map((item) =>
                        String(item.label),
                      ),
                    },
                )
              }
              placeholder="省 / 市 / 区"
            />
            <Typography.Text strong>详细地址</Typography.Text>
            <Input.TextArea
              aria-label="门店地址"
              value={form.address}
              maxLength={200}
              showCount
              onChange={(e) =>
                setForm((v) => v && { ...v, address: e.target.value })
              }
            />
            <Typography.Text strong>合店费用（元）</Typography.Text>
            <Space wrap>
              <InputNumber
                aria-label="合店费用元"
                min={0}
                value={form.feeAmount}
                onChange={(feeAmount) =>
                  setForm(
                    (v) => v && { ...v, feeAmount: Number(feeAmount || 0) },
                  )
                }
              />
              <Typography.Text type="secondary">{money(form.feeAmount)}</Typography.Text>
            </Space>
            <Typography.Text strong>门头照</Typography.Text>
            {form.storefrontUrl ? (
              <Space align="start">
                <img src={form.storefrontUrl} alt="门头照" style={{ width: 180, height: 110, objectFit: "cover", borderRadius: 6 }} />
                <Button danger onClick={() => setForm((v) => v && { ...v, storefrontAssetId: "", storefrontUrl: "" })}>删除照片</Button>
              </Space>
            ) : (
              <>
              <Input
                aria-label="上传门头照"
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploading(true);
                  try {
                    const uploaded = await service.upload(token, file);
                    setForm(
                      (v) =>
                        v && {
                          ...v,
                          storefrontAssetId: uploaded.assetId,
                          storefrontUrl: uploaded.url,
                        }
                    );
                  } catch (err) {
                    setSubmitError(err instanceof Error ? err.message : "图片上传失败，请重试");
                  } finally {
                    setUploading(false);
                    e.target.value = "";
                  }
                }}
                disabled={uploading}
              />
              {uploading && (
                <Typography.Text type="secondary">图片上传中…</Typography.Text>
              )}
              </>
            )}
            <Typography.Text strong>备注</Typography.Text>
            <Input.TextArea
              aria-label="备注"
              value={reason}
              maxLength={200}
              showCount
              onChange={(e) => setReason(e.target.value)}
              placeholder="选填，可留空"
            />
            {submitError && !pending && (
              <Alert type="error" message={submitError} />
            )}
          </Space>
        )}
      </Modal>

      <Modal
        title={
          statusTarget
            ? `确认${storeStatusLabels[statusTarget.status]}`
            : "状态变更"
        }
        open={!!statusTarget && !pending}
        onCancel={closeEditors}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareStatus}>
              核对状态变更
            </Button>
          </Space>
        }
      >
        {statusTarget && (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Typography.Paragraph>
              门店：{statusTarget.row.name}
              <br />
              {storeStatusLabels[statusTarget.row.status]} →{" "}
              {storeStatusLabels[statusTarget.status]}
            </Typography.Paragraph>
            <Input.TextArea
              aria-label="备注"
              value={reason}
              maxLength={200}
              showCount
              onChange={(e) => setReason(e.target.value)}
            />
            {submitError && <Alert type="error" message={submitError} />}
          </Space>
        )}
      </Modal>

      <Modal
        title={
          coachStatus
            ? `健脑官${coachStatus.status === "FROZEN" ? "停用" : "解冻"}`
            : "健脑官状态"
        }
        open={!!coachStatus && !pending}
        onCancel={closeEditors}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareCoachStatus}>
              核对变更
            </Button>
          </Space>
        }
      >
        {coachStatus && (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Typography.Paragraph>
              {coachStatus.coach.displayName} / {coachStatus.coach.loginAccount}
              <br />
              将同步更新员工模块中的同一任职记录。
            </Typography.Paragraph>
            <Input.TextArea
              aria-label="备注"
              value={reason}
              maxLength={200}
              showCount
              onChange={(e) => setReason(e.target.value)}
            />
            {submitError && <Alert type="error" message={submitError} />}
          </Space>
        )}
      </Modal>

      <Modal
        title="重置健脑官登录密码"
        open={!!coachReset && !pending}
        onCancel={closeEditors}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareCoachReset}>
              核对并重置
            </Button>
          </Space>
        }
      >
        {coachReset && (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Typography.Paragraph>
              将为 {coachReset.displayName}{" "}
              生成一次性登录口令，请当场复制交给运营。列表和详情不会再显示密码。登录侧目前不会强制改密。
            </Typography.Paragraph>
            <Input.TextArea
              aria-label="备注"
              value={reason}
              maxLength={200}
              showCount
              onChange={(e) => setReason(e.target.value)}
            />
            {submitError && <Alert type="error" message={submitError} />}
          </Space>
        )}
      </Modal>

      <Modal
        title="一次性登录口令"
        open={!!issuedPassword}
        maskClosable={false}
        onCancel={() => setIssuedPassword(null)}
        footer={<Button type="primary" onClick={() => setIssuedPassword(null)}>已复制并关闭</Button>}
      >
        {issuedPassword && (
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            <Typography.Paragraph>
              请立即将 {issuedPassword.name} 的一次性口令交给运营。关闭后无法再查看，请勿写入长期存档或日志。
            </Typography.Paragraph>
            <Typography.Paragraph copyable={{ text: issuedPassword.password, tooltips: ["复制口令", "已复制"] }}>
              {issuedPassword.password}
            </Typography.Paragraph>
            {issuedPassword.mustChangePassword && (
              <Typography.Text type="secondary">回包标记 mustChangePassword，登录侧目前不会强制改密。</Typography.Text>
            )}
          </Space>
        )}
      </Modal>

      <Modal
        title="新增门店"
        open={creating && !pending}
        onCancel={closeEditors}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareCreate}>
              核对新建
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <Input
            aria-label="新门店名称"
            placeholder="门店名称（必填）"
            maxLength={60}
            value={createForm.name}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, name: e.target.value }))
            }
          />
          <Input
            aria-label="新门店编号"
            placeholder="门店编号 code（可选）"
            value={createForm.code}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, code: e.target.value }))
            }
          />
          <Input
            aria-label="新门店ID"
            placeholder="门店 ID storeId（可选，留空由后端生成）"
            value={createForm.storeId}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, storeId: e.target.value }))
            }
          />
          <Input
            aria-label="新门店负责人"
            placeholder="负责人姓名（可选）"
            maxLength={30}
            value={createForm.managerName}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, managerName: e.target.value }))
            }
          />
          <Input
            aria-label="新门店手机"
            placeholder="负责人手机（可选）"
            maxLength={11}
            value={createForm.managerPhone}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, managerPhone: e.target.value }))
            }
          />
          <Input.TextArea
            aria-label="新门店地址"
            placeholder="地址（可选）"
            maxLength={200}
            showCount
            value={createForm.address}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, address: e.target.value }))
            }
          />
          <Input
            aria-label="新门店店主账号"
            placeholder="店主账号 ID ownerAccountId（可选）"
            value={createForm.ownerAccountId}
            onChange={(e) =>
              setCreateForm((v) => ({ ...v, ownerAccountId: e.target.value }))
            }
          />
          <Input.TextArea
            aria-label="备注"
            value={reason}
            maxLength={200}
            showCount
            onChange={(e) => setReason(e.target.value)}
            placeholder="选填，可留空"
          />
          {submitError && !pending && (
            <Alert type="error" message={submitError} />
          )}
        </Space>
      </Modal>

      <Modal
        title="更换店主"
        open={!!ownerTarget && !pending}
        onCancel={closeEditors}
        footer={
          <Space>
            <Button onClick={closeEditors}>取消</Button>
            <Button type="primary" onClick={prepareChangeOwner}>
              核对更换
            </Button>
          </Space>
        }
      >
        {ownerTarget && (
          <Space direction="vertical" style={{ width: "100%" }} size={12}>
            <Typography.Paragraph>
              门店：{ownerTarget.name}（{ownerTarget.storeId}）只 当前 V
              {ownerTarget.version}
              <br />
              当前店主：{ownerTarget.ownerAccountId ?? "未设置"}
            </Typography.Paragraph>
            <Input
              aria-label="店主账号ID"
              placeholder="新店主账号 ID"
              value={ownerAccountId}
              onChange={(e) => setOwnerAccountId(e.target.value)}
            />
            <Input.TextArea
              aria-label="备注"
              value={reason}
              maxLength={200}
              showCount
              onChange={(e) => setReason(e.target.value)}
              placeholder="选填，可留空"
            />
            {submitError && <Alert type="error" message={submitError} />}
          </Space>
        )}
      </Modal>

      <Modal
        title="确认提交"
        open={!!pending}
        okText={
          blocked ? "请关闭并刷新" : submitError ? "沿用原请求重试" : "确认提交"
        }
        confirmLoading={busy}
        okButtonProps={{ disabled: blocked }}
        cancelButtonProps={{ disabled: busy || (!!submitError && !blocked) }}
        cancelText={blocked ? "关闭并刷新" : "返回修改"}
        closable={!busy && (!submitError || blocked)}
        maskClosable={false}
        onCancel={() => {
          if (!busy && (!submitError || blocked)) {
            if (blocked) {
              closeEditors();
              setRefresh((n) => n + 1);
            }
            setPending(null);
            setSubmitError("");
          }
        }}
        onOk={submit}
      >
        {pending && (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Typography.Paragraph>
              请确认是否{storePendingConfirmText(pending)}。
            </Typography.Paragraph>
            {submitError && <Alert type="error" message={submitError} />}
          </Space>
        )}
      </Modal>
    </Space>
  );
}

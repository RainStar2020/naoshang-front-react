<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Button, Space, Tag, Typography, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import dayjs, { type Dayjs } from 'dayjs'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { incomeService } from '../../services/income'
import {
  IncomeError,
  type AllocationStatus,
  type IncomeCatalog,
  type IncomeChannel,
  type IncomeDetail,
  type IncomeEntry,
  type IncomeModule,
  type IncomeMutation,
  type SettlementStatus,
} from '../../types/income'
import { downloadCsv } from '../../utils/csv'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { buildRevenueListQuery, revenueDimensionFromPath, revenuePageMeta } from './revenueQuery'
import { pagePagination } from '../../utils/pagination'

function fen(n: number) {
  const sign = n < 0 ? '-' : ''
  return `${sign}${(Math.abs(n) / 100).toFixed(2)} 元`
}

const settleLabel: Record<SettlementStatus, string> = {
  PENDING_ALLOCATION: '待分配',
  PENDING_SETTLEMENT: '待结算',
  SETTLED: '已结算',
  RECALC_PENDING: '重算待审',
  REVERSED: '已冲正',
}
const settleColor: Record<SettlementStatus, string> = {
  PENDING_ALLOCATION: 'warning',
  PENDING_SETTLEMENT: 'processing',
  SETTLED: 'success',
  RECALC_PENDING: 'orange',
  REVERSED: 'error',
}
const allocLabel: Record<AllocationStatus, string> = {
  PENDING: '待分配',
  ALLOCATED: '已分配',
}
const kindLabel = {
  ORIGINAL: '原流水',
  RECALC: '重算申请',
  REVERSAL: '冲正流水',
} as const
const moduleLabel: Record<IncomeModule, string> = {
  wholesale: '合伙人',
  costore: '合店',
  agency: '代理',
}
const channelLabel: Record<IncomeChannel, string> = {
  B: 'B端',
  C: 'C端',
  SUPPLY: '供应链',
  GLOBAL_AWARD: '全球奖励',
  FOUNDER_AWARD: '创始人奖励',
}

const route = useRoute()
const auth = useAuthStore()
const token = computed(() => auth.session?.token ?? '')
const canManage = computed(() => hasPermission(auth.session?.account ?? null, 'revenue:manage'))

const dimension = computed(() => revenueDimensionFromPath(route.path))
const pageMeta = computed(() => revenuePageMeta[dimension.value])

const catalog = ref<IncomeCatalog | null>(null)
const keyword = ref('')
const module = ref<IncomeModule | undefined>(pageMeta.value.module)
const channel = ref<IncomeChannel | undefined>(pageMeta.value.channel)
const period = ref<string>()
const beneficiaryKeyword = ref('')
const tierLabel = ref('')
const regionKeyword = ref('')
const agencyLabel = ref('')
const sourceAgentId = ref('')
const headquartersOnly = ref(false)
const amountRange = ref<[number | undefined, number | undefined]>([undefined, undefined])
const allocationStatus = ref<AllocationStatus>()
const settlementStatus = ref<SettlementStatus>()
const storeId = ref<string>()
const page = ref(1)
const pageSize = ref(20)
const rows = ref<IncomeEntry[]>([])
const total = ref(0)
const summary = ref({
  entries: 0,
  pendingAllocation: 0,
  pendingSettlement: 0,
  settled: 0,
  recalcPending: 0,
  reversed: 0,
  settledAmount: 0,
  pendingAmount: 0,
})
const detailId = ref<string | null>(null)
const detail = ref<IncomeDetail | null>(null)
const loading = ref(false)

const pending = ref<IncomeMutation | null>(null)
const reason = ref('')
const targetId = ref('self')
const agentId = ref('')
const busy = ref(false)
const submitError = ref('')

watch(dimension, () => {
  module.value = pageMeta.value.module
  channel.value = pageMeta.value.channel
  page.value = 1
})

// 输入类筛选（partners 专属字段）变化后回到第一页。
// ant-design-vue 4 不允许 v-model:value 与 @update:value 叠加，所以用 watch 而非事件里改 page。
watch([beneficiaryKeyword, tierLabel, regionKeyword, agencyLabel, sourceAgentId], () => {
  page.value = 1
})

async function loadCatalog() {
  try {
    catalog.value = await incomeService.catalog(token.value)
  } catch (error) {
    message.error(error instanceof IncomeError ? error.message : '加载目录失败')
  }
}

async function loadList() {
  loading.value = true
  try {
    const list = await incomeService.list(
      token.value,
      buildRevenueListQuery({
        dimension: dimension.value,
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value || undefined,
        module: module.value,
        channel: channel.value,
        allocationStatus: allocationStatus.value,
        settlementStatus: settlementStatus.value,
        storeId: storeId.value,
        period: period.value,
        beneficiaryKeyword: beneficiaryKeyword.value || undefined,
        tierLabel: tierLabel.value || undefined,
        regionKeyword: regionKeyword.value || undefined,
        agencyLabel: agencyLabel.value || undefined,
        sourceAgentId: sourceAgentId.value || undefined,
        headquartersOnly: headquartersOnly.value || undefined,
        minAmount:
          amountRange.value[0] === undefined ? undefined : amountRange.value[0] * 100,
        maxAmount:
          amountRange.value[1] === undefined ? undefined : amountRange.value[1] * 100,
        bizTypeKeyword: dimension.value === 'partners' ? keyword.value || undefined : undefined,
      }),
    )
    rows.value = list.items
    total.value = list.total
    summary.value = list.summary
  } catch (error) {
    message.error(error instanceof IncomeError ? error.message : '加载列表失败')
  } finally {
    loading.value = false
  }
}

async function loadDetail(id: string) {
  try {
    detail.value = await incomeService.detail(token.value, id)
  } catch (error) {
    message.error(error instanceof IncomeError ? error.message : '加载详情失败')
  }
}

watch(
  () => token.value,
  () => {
    void loadCatalog()
  },
  { immediate: true },
)

watch(
  () => [
    token.value,
    page.value,
    pageSize.value,
    keyword.value,
    module.value,
    channel.value,
    allocationStatus.value,
    settlementStatus.value,
    storeId.value,
    period.value,
    dimension.value,
    beneficiaryKeyword.value,
    tierLabel.value,
    regionKeyword.value,
    agencyLabel.value,
    sourceAgentId.value,
    headquartersOnly.value,
    amountRange.value[0],
    amountRange.value[1],
  ],
  () => {
    void loadList()
  },
  { immediate: true },
)

watch(detailId, (id) => {
  if (id) void loadDetail(id)
  else detail.value = null
})

function openMutate(entry: IncomeEntry, action: IncomeMutation['action']) {
  submitError.value = ''
  reason.value = ''
  agentId.value = ''
  targetId.value = 'self'
  const base = {
    entryId: entry.entryId,
    version: entry.version,
    reason: '',
    idempotencyKey: crypto.randomUUID(),
  }
  pending.value = (
    action === 'reassign-allocation' ? { ...base, action, targetId: 'self' } : { ...base, action }
  ) as IncomeMutation
}

async function submit() {
  if (!pending.value) return
  busy.value = true
  submitError.value = ''
  try {
    const input = (
      pending.value.action === 'reassign-allocation'
        ? {
            ...pending.value,
            targetId: targetId.value,
            agentId: targetId.value === 'other' ? agentId.value : undefined,
            reason: reason.value.trim() || '（无备注）',
          }
        : { ...pending.value, reason: reason.value.trim() || '（无备注）' }
    ) as IncomeMutation
    const result = await incomeService.mutate(token.value, input)
    message.success(
      result.action === 'reassign-allocation'
        ? '已改分配（仍待后台结算，不增加可提现）'
        : result.action === 'request-recalc'
          ? '已登记重算申请并关联原流水'
          : '已登记冲正流水并关联原单',
    )
    pending.value = null
    await loadList()
    if (detailId.value) await loadDetail(detailId.value)
    await loadCatalog()
  } catch (error) {
    const msg = error instanceof IncomeError ? error.message : '提交失败'
    submitError.value = msg
    message.error(msg)
  } finally {
    busy.value = false
  }
}

function exportIncomeRows(fileName: string, entries: IncomeEntry[]) {
  downloadCsv(fileName, [
    [
      '流水号',
      '类型',
      '关联原流水',
      '来源单号',
      '标题',
      '类目',
      '业务线',
      '渠道',
      '账户 ID',
      '账户名称',
      '手机号',
      '身份',
      '门店',
      '区域',
      '金额（元）',
      '分配状态',
      '分配类型',
      '受益人',
      '结算状态',
      '待处理备注',
      '创建时间',
      '结算时间',
    ],
    ...entries.map((entry) => [
      entry.entryId,
      kindLabel[entry.kind],
      entry.relatedEntryId || '',
      entry.sourceOrder,
      entry.title,
      entry.category,
      moduleLabel[entry.module],
      channelLabel[entry.channel],
      entry.accountId,
      entry.accountName,
      entry.phone,
      entry.identityLabel,
      entry.storeName || '',
      entry.regionLabel || '',
      (entry.amount / 100).toFixed(2),
      allocLabel[entry.allocationStatus],
      entry.allocationKind === 'inspection' ? '巡查' : '销售',
      entry.beneficiaryName,
      settleLabel[entry.settlementStatus],
      entry.pendingNote || '',
      entry.createdAt,
      entry.settledAt || '',
    ]),
  ])
}

function exportAudit() {
  downloadCsv('收益最近操作审计', [
    ['时间', '操作', '目标', '关联流水', '操作人', '原因'],
    ...(catalog.value?.audit ?? []).slice(0, 8).map((item) => [
      item.occurredAt,
      item.action,
      item.targetId,
      item.relatedEntryId || '',
      item.operatorName,
      item.reason,
    ]),
  ])
}

function exportRelated() {
  exportIncomeRows('收益关联流水', detail.value?.related ?? [])
}

function exportDetailAudit() {
  downloadCsv('收益流水审计', [
    ['时间', '动作', '变更前', '变更后', '操作人', '原因'],
    ...(detail.value?.audit ?? []).map((item) => [
      item.occurredAt,
      item.action,
      item.before,
      item.after,
      item.operatorName,
      item.reason,
    ]),
  ])
}

const amountText = (value: number) =>
  h(Typography.Text, { type: value < 0 ? 'danger' : undefined }, () => fen(value))

const linkText = (text: string, onClick: () => void) =>
  h('a', { style: 'color:#1677ff;cursor:pointer', onClick }, text)

const summaryItems = computed(() => [
  { key: 'entries', label: '原流水数', value: summary.value.entries },
  { key: 'pendingAllocation', label: '待分配', value: summary.value.pendingAllocation },
  { key: 'pendingSettlement', label: '待结算', value: summary.value.pendingSettlement },
  { key: 'settled', label: '已结算', value: summary.value.settled },
  { key: 'recalcPending', label: '重算待审', value: summary.value.recalcPending },
  { key: 'reversed', label: '已冲正', value: summary.value.reversed },
  { key: 'settledAmount', label: '已结算金额', value: fen(summary.value.settledAmount) },
  { key: 'pendingAmount', label: '待处理金额', value: fen(summary.value.pendingAmount) },
])

const ledgerColumns: TableColumnsType = [
  {
    title: '流水号',
    dataIndex: 'entryId',
    width: 150,
    customRender: ({ record }: { record: IncomeEntry }) =>
      linkText(record.entryId, () => (detailId.value = record.entryId)),
  },
  {
    title: '类型',
    dataIndex: 'kind',
    width: 90,
    customRender: ({ record }: { record: IncomeEntry }) => kindLabel[record.kind],
  },
  {
    title: '来源订单',
    dataIndex: 'sourceOrder',
    width: 150,
    customRender: ({ record }: { record: IncomeEntry }) => record.sourceOrder || '—',
  },
  { title: '标题', dataIndex: 'title', width: 160, ellipsis: true },
  { title: '类目', dataIndex: 'category', width: 120, ellipsis: true },
  {
    title: '渠道',
    dataIndex: 'channel',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) => channelLabel[record.channel],
  },
  {
    title: '模块',
    dataIndex: 'module',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) => moduleLabel[record.module],
  },
  {
    title: '账户',
    width: 150,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h('span', null, `${record.accountName} / ${record.phone}`),
  },
  {
    title: '门店',
    width: 160,
    ellipsis: true,
    customRender: ({ record }: { record: IncomeEntry }) => record.storeName || '无门店',
  },
  {
    title: '地区',
    width: 120,
    ellipsis: true,
    customRender: ({ record }: { record: IncomeEntry }) => record.regionLabel || '—',
  },
  {
    title: '金额',
    dataIndex: 'amount',
    width: 110,
    customRender: ({ record }: { record: IncomeEntry }) => amountText(record.amount),
  },
  {
    title: '分配状态',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h(Tag, () => allocLabel[record.allocationStatus]),
  },
  {
    title: '分配类型',
    width: 90,
    customRender: ({ record }: { record: IncomeEntry }) =>
      record.allocationKind === 'inspection' ? '巡查' : '销售',
  },
  { title: '受益人', width: 110, ellipsis: true, dataIndex: 'beneficiaryName' },
  {
    title: '结算',
    dataIndex: 'settlementStatus',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h(Tag, { color: settleColor[record.settlementStatus] }, () => settleLabel[record.settlementStatus]),
  },
  {
    title: '操作',
    width: 220,
    customRender: ({ record }: { record: IncomeEntry }) => {
      const allowed = record.allowedActions ?? []
      const buttons = [
        h(Button, { size: 'small', onClick: () => (detailId.value = record.entryId) }, () => '详情'),
      ]
      if (canManage.value && allowed.includes('reassign-allocation')) {
        buttons.push(
          h(
            Button,
            { size: 'small', type: 'primary', onClick: () => openMutate(record, 'reassign-allocation') },
            () => '改分配',
          ),
        )
      }
      if (canManage.value && allowed.includes('request-recalc')) {
        buttons.push(
          h(Button, { size: 'small', onClick: () => openMutate(record, 'request-recalc') }, () => '重算'),
        )
      }
      if (canManage.value && allowed.includes('request-reverse')) {
        buttons.push(
          h(
            Button,
            { size: 'small', danger: true, onClick: () => openMutate(record, 'request-reverse') },
            () => '冲正',
          ),
        )
      }
      return h(Space, { wrap: true }, () => buttons)
    },
  },
]

const partnerColumns: TableColumnsType = [
  {
    title: '收益归属人',
    width: 190,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h('span', null, [
        h('div', null, record.beneficiaryName || record.accountName),
        h(Typography.Text, { type: 'secondary' }, () =>
          `${record.phone} · ${record.displayId || record.accountId}`,
        ),
      ]),
  },
  {
    title: '身份层级',
    width: 130,
    customRender: ({ record }: { record: IncomeEntry }) =>
      record.wholesaleIdentity?.tierLabel || record.identityLabel || '—',
  },
  {
    title: '收益类型',
    width: 140,
    customRender: ({ record }: { record: IncomeEntry }) =>
      record.typeLabel || record.bizTypeLabel || record.title || '—',
  },
  {
    title: '区域代理',
    width: 150,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h('span', null, [
        h('div', null, record.regionLabel || '—'),
        h(Typography.Text, { type: 'secondary' }, () =>
          record.agencyIdentity?.label || record.agencyIdentity?.agentId || '—',
        ),
      ]),
  },
  {
    title: '收益金额',
    dataIndex: 'amount',
    width: 120,
    customRender: ({ record }: { record: IncomeEntry }) => amountText(record.amount),
  },
  {
    title: '分成比例',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) => `${(record.rateBps / 100).toFixed(2)}%`,
  },
  {
    title: '状态',
    width: 110,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h(Tag, { color: settleColor[record.settlementStatus] }, () => settleLabel[record.settlementStatus]),
  },
  {
    title: '账期',
    width: 100,
    customRender: ({ record }: { record: IncomeEntry }) => record.createdAt?.slice(0, 7) || '—',
  },
  {
    title: '备注摘要',
    width: 220,
    ellipsis: true,
    customRender: ({ record }: { record: IncomeEntry }) =>
      record.pendingNote || record.note || record.title || '—',
  },
  {
    title: '操作',
    width: 180,
    customRender: ({ record }: { record: IncomeEntry }) =>
      h(Space, null, () => {
        const buttons = [
          h(Button, { size: 'small', onClick: () => (detailId.value = record.entryId) }, () => '详情'),
        ]
        if (canManage.value && (record.allowedActions || []).includes('reassign-allocation')) {
          buttons.push(
            h(
              Button,
              { size: 'small', type: 'primary', onClick: () => openMutate(record, 'reassign-allocation') },
              () => '改分配',
            ),
          )
        }
        return buttons
      }),
  },
]

const auditColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt', width: 190 },
  { title: '操作', dataIndex: 'action', width: 140 },
  { title: '目标', dataIndex: 'targetId', width: 140 },
  {
    title: '关联',
    dataIndex: 'relatedEntryId',
    width: 160,
    customRender: ({ record }: { record: { relatedEntryId?: string | null } }) =>
      record.relatedEntryId || '-',
  },
  { title: '操作人', dataIndex: 'operatorName', width: 120 },
  { title: '原因', dataIndex: 'reason' },
]

const relatedColumns: TableColumnsType = [
  {
    title: '流水',
    dataIndex: 'entryId',
    customRender: ({ record }: { record: IncomeEntry }) =>
      linkText(record.entryId, () => (detailId.value = record.entryId)),
  },
  {
    title: '类型',
    dataIndex: 'kind',
    customRender: ({ record }: { record: IncomeEntry }) => kindLabel[record.kind],
  },
  {
    title: '金额',
    dataIndex: 'amount',
    customRender: ({ record }: { record: IncomeEntry }) => fen(record.amount),
  },
  {
    title: '结算',
    dataIndex: 'settlementStatus',
    customRender: ({ record }: { record: IncomeEntry }) => settleLabel[record.settlementStatus],
  },
]

const detailAuditColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt' },
  { title: '动作', dataIndex: 'action' },
  { title: '变更前', dataIndex: 'before', ellipsis: true },
  { title: '变更后', dataIndex: 'after', ellipsis: true },
  { title: '操作人', dataIndex: 'operatorName' },
  { title: '原因', dataIndex: 'reason' },
]

const tableColumns = computed(() =>
  dimension.value === 'partners' ? partnerColumns : ledgerColumns,
)

const pagination = computed(() =>
  pagePagination({
    page: page.value,
    pageSize: pageSize.value,
    total: total.value,
    showTotal: (t: number) => `共 ${t} 条`,
    onChange: (next: number, size: number) => {
      page.value = next
      pageSize.value = size
    },
  }),
)

const periodDate = computed<Dayjs | null>(() =>
  period.value ? dayjs(period.value, 'YYYY-MM') : null,
)

function onPeriodChange(value: Dayjs | null) {
  page.value = 1
  period.value = value ? value.format('YYYY-MM') : undefined
}

function onKeyword(value: string) {
  page.value = 1
  keyword.value = value
}

const channelOptions = computed(() => catalog.value?.channels ?? [])
const settlementStatusOptions = computed(() => catalog.value?.settlementStatuses ?? [])
const storeOptions = computed(() =>
  (catalog.value?.stores ?? []).map((s) => ({ value: s.storeId, label: s.name })),
)
const targetOptions = computed(() =>
  (catalog.value?.allocationTargets ?? [])
    .filter((t) => t.kind === 'both' || t.kind === 'sales' || t.kind === 'inspection')
    .map((t) => ({ value: t.value, label: t.label })),
)
const auditRows = computed(() => (catalog.value?.audit ?? []).slice(0, 8))

const mutateTitle = computed(() =>
  pending.value?.action === 'reassign-allocation'
    ? '改分配（不直接计入可提现）'
    : pending.value?.action === 'request-recalc'
      ? '申请重算（关联原流水，不覆盖历史金额）'
      : pending.value?.action === 'request-reverse'
        ? '冲正（新增反向流水，原单只读保留）'
        : '',
)
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">{{ pageMeta.title }}</a-typography-title>
    <a-typography-paragraph v-if="pageMeta.hint" type="secondary" style="margin-bottom: 0">
      {{ pageMeta.hint }}
    </a-typography-paragraph>

    <a-card>
      <SummaryTable :items="summaryItems" />
    </a-card>

    <a-card>
      <a-space wrap style="margin-bottom: 12px">
        <a-input-search
          allow-clear
          :placeholder="dimension === 'partners' ? 'entryId / 备注 / 收益类型关键词' : '流水号 / 单号 / 标题 / 账户 / 手机 / 门店'"
          style="width: 320px"
          @search="onKeyword"
        />
        <template v-if="dimension === 'partners'">
          <a-input
            v-model:value="beneficiaryKeyword"
            placeholder="归属人姓名/手机号/displayId/accountId"
            style="width: 230px"
          />
          <a-input v-model:value="tierLabel" placeholder="身份层级" style="width: 130px" />
          <a-input v-model:value="regionKeyword" placeholder="代理区域/区域编码" style="width: 160px" />
          <a-input v-model:value="agencyLabel" placeholder="代理身份" style="width: 130px" />
          <a-input v-model:value="sourceAgentId" placeholder="来源代理 ID" style="width: 140px" />
          <a-input-number
            :value="amountRange[0]"
            placeholder="金额下限"
            style="width: 110px"
            @update:value="(value: number | null) => { amountRange = [value ?? undefined, amountRange[1]]; page = 1 }"
          />
          <a-input-number
            :value="amountRange[1]"
            placeholder="金额上限"
            style="width: 110px"
            @update:value="(value: number | null) => { amountRange = [amountRange[0], value ?? undefined]; page = 1 }"
          />
          <a-select
            allow-clear
            placeholder="总部归属"
            style="width: 120px"
            :value="headquartersOnly ? 'HQ' : undefined"
            :options="[{ value: 'HQ', label: '仅总部' }]"
            @change="(v: string) => { headquartersOnly = v === 'HQ'; page = 1 }"
          />
        </template>
        <a-select
          v-if="!pageMeta.lockChannel"
          allow-clear
          placeholder="渠道"
          style="width: 130px"
          :value="channel"
          :options="channelOptions"
          @change="(v: IncomeChannel) => { channel = v; page = 1 }"
        />
        <a-date-picker
          picker="month"
          allow-clear
          placeholder="结算月份"
          style="width: 140px"
          :value="periodDate"
          @change="onPeriodChange"
        />
        <a-select
          allow-clear
          placeholder="分配状态"
          style="width: 120px"
          :value="allocationStatus"
          :options="[
            { value: 'PENDING', label: '待分配' },
            { value: 'ALLOCATED', label: '已分配' },
          ]"
          @change="(v: AllocationStatus) => { allocationStatus = v; page = 1 }"
        />
        <a-select
          allow-clear
          placeholder="结算状态"
          style="width: 130px"
          :value="settlementStatus"
          :options="settlementStatusOptions"
          @change="(v: SettlementStatus) => { settlementStatus = v; page = 1 }"
        />
        <a-select
          allow-clear
          placeholder="门店"
          style="width: 200px"
          :value="storeId"
          :options="storeOptions"
          @change="(v: string) => { storeId = v; page = 1 }"
        />
        <a-button @click="loadList()">刷新</a-button>
        <a-button :disabled="!rows.length" @click="exportIncomeRows(`${pageMeta.title}列表`, rows)">
          导出当前表格
        </a-button>
      </a-space>
      <a-table
        row-key="entryId"
        :loading="loading"
        :columns="tableColumns"
        :data-source="rows"
        :scroll="{ x: 1800 }"
        :pagination="pagination"
      />
    </a-card>

    <a-card v-if="auditRows.length" title="最近操作审计" size="small">
      <template #extra>
        <a-button size="small" @click="exportAudit()">导出当前表格</a-button>
      </template>
      <a-table
        size="small"
        row-key="operationId"
        :pagination="false"
        :data-source="auditRows"
        :columns="auditColumns"
      />
    </a-card>

    <a-drawer
      :width="720"
      :open="!!detailId"
      :title="detail ? `收益详情 ${detail.entry.entryId}` : '收益详情'"
      @close="detailId = null"
    >
      <template #extra>
        <a-space v-if="detail && canManage">
          <a-button
            v-if="(detail.entry.allowedActions ?? []).includes('reassign-allocation')"
            type="primary"
            @click="openMutate(detail.entry, 'reassign-allocation')"
          >
            改分配
          </a-button>
          <a-button
            v-if="(detail.entry.allowedActions ?? []).includes('request-recalc')"
            @click="openMutate(detail.entry, 'request-recalc')"
          >
            重算
          </a-button>
          <a-button
            v-if="(detail.entry.allowedActions ?? []).includes('request-reverse')"
            danger
            @click="openMutate(detail.entry, 'request-reverse')"
          >
            冲正
          </a-button>
        </a-space>
      </template>

      <a-space v-if="detail" direction="vertical" :size="16" style="width: 100%">
        <a-descriptions :column="2" bordered size="small">
          <a-descriptions-item label="流水号">{{ detail.entry.entryId }}</a-descriptions-item>
          <a-descriptions-item label="类型">{{ kindLabel[detail.entry.kind] }}</a-descriptions-item>
          <a-descriptions-item label="来源单号">{{ detail.entry.sourceOrder }}</a-descriptions-item>
          <a-descriptions-item label="标题">{{ detail.entry.title }}</a-descriptions-item>
          <a-descriptions-item label="业务线">{{ moduleLabel[detail.entry.module] }}</a-descriptions-item>
          <a-descriptions-item label="渠道">{{ channelLabel[detail.entry.channel] }}</a-descriptions-item>
          <a-descriptions-item label="账户">
            {{ detail.entry.accountName }} / {{ detail.entry.phone }}
          </a-descriptions-item>
          <a-descriptions-item label="身份">{{ detail.entry.identityLabel }}</a-descriptions-item>
          <a-descriptions-item label="门店">{{ detail.entry.storeName || '-' }}</a-descriptions-item>
          <a-descriptions-item label="区域">{{ detail.entry.regionLabel || '-' }}</a-descriptions-item>
          <a-descriptions-item label="金额">{{ fen(detail.entry.amount) }}</a-descriptions-item>
          <a-descriptions-item label="基数 / 基点">
            {{ fen(detail.entry.baseAmount) }} / {{ detail.entry.rateBps }} bps（只读展示）
          </a-descriptions-item>
          <a-descriptions-item label="分配">
            {{ allocLabel[detail.entry.allocationStatus] }} 只
            {{ detail.entry.allocationKind === 'inspection' ? '巡查' : '销售' }} 只
            {{ detail.entry.beneficiaryName }}
          </a-descriptions-item>
          <a-descriptions-item label="结算">
            <a-tag :color="settleColor[detail.entry.settlementStatus]">
              {{ settleLabel[detail.entry.settlementStatus] }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="关联原流水" :span="2">
            <template v-if="detail.entry.relatedEntryId">
              <a style="color: #1677ff; cursor: pointer" @click="detailId = detail.entry.relatedEntryId">
                {{ detail.entry.relatedEntryId }}
              </a>
            </template>
            <template v-else>-</template>
          </a-descriptions-item>
          <a-descriptions-item label="备注" :span="2">
            {{ detail.entry.pendingNote || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="版本">{{ detail.entry.version }}</a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ detail.entry.createdAt }}</a-descriptions-item>
        </a-descriptions>

        <a-space style="width: 100%; justify-content: space-between">
          <a-typography-title :level="5" style="margin: 0">关联流水</a-typography-title>
          <a-button size="small" :disabled="!(detail.related ?? []).length" @click="exportRelated()">
            导出当前表格
          </a-button>
        </a-space>
        <a-typography-text v-if="(detail.related ?? []).length === 0" type="secondary">
          无关联冲正/重算流水
        </a-typography-text>
        <a-table
          v-else
          size="small"
          row-key="entryId"
          :pagination="false"
          :data-source="detail.related ?? []"
          :columns="relatedColumns"
        />

        <a-space style="width: 100%; justify-content: space-between">
          <a-typography-title :level="5" style="margin: 0">本流水审计</a-typography-title>
          <a-button size="small" :disabled="!(detail.audit ?? []).length" @click="exportDetailAudit()">
            导出当前表格
          </a-button>
        </a-space>
        <a-typography-text v-if="(detail.audit ?? []).length === 0" type="secondary">
          暂无操作记录
        </a-typography-text>
        <a-table
          v-else
          size="small"
          row-key="operationId"
          :pagination="false"
          :data-source="detail.audit ?? []"
          :columns="detailAuditColumns"
        />
      </a-space>
    </a-drawer>

    <a-modal
      :title="mutateTitle"
      :open="!!pending"
      ok-text="确认提交"
      :confirm-loading="busy"
      destroy-on-close
      @cancel="!busy && (pending = null)"
      @ok="submit()"
    >
      <a-space direction="vertical" style="width: 100%" :size="12">
        <a-alert
          type="info"
          show-icon
          message="写操作铁律：原因必填、带版本号与幂等键；冲正/重算只新增关联流水，不改写原单金额；不前端计算提点，不增加可提现。"
        />
        <template v-if="pending?.action === 'reassign-allocation'">
          <a-select
            v-model:value="targetId"
            style="width: 100%"
            :options="targetOptions"
          />
          <a-input
            v-if="targetId === 'other'"
            v-model:value="agentId"
            placeholder="外部销售方/巡查方 ID（2-32 位字母数字_-）"
          />
        </template>
        <a-textarea
          :rows="3"
          placeholder="选填，可留空"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
        <a-alert v-if="submitError" type="error" :message="submitError" />
      </a-space>
    </a-modal>

    <a-typography-paragraph type="secondary">
      返回 <router-link to="/">首页</router-link> · 出金见
      <router-link to="/withdrawals">提现审核与打款</router-link>。金额界面按元展示（存分）；写操作须原因/版本/幂等/确认。
    </a-typography-paragraph>
  </a-space>
</template>

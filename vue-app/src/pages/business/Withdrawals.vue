<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Button, Space, Tag, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { useAccountsStore } from '../../stores/accounts'
import { hasPermission } from '../../auth/access'
import { withdrawalService } from '../../services/withdrawals'
import {
  WithdrawalError,
  type WithdrawAccountType,
  type WithdrawModule,
  type WithdrawStatus,
  type WithdrawalApplication,
  type WithdrawalCatalog,
  type WithdrawalDetail,
  type WithdrawalMutation,
} from '../../types/withdrawals'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'

/** 提现金额单位为元（非分），原样展示。 */
function yuan(n: number) {
  return `${Number(n || 0).toFixed(2)} 元`
}

/** 申请时间：YYYY-MM-DD HH:mm（Asia/Shanghai） */
function formatApplyTime(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const s = d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false })
  return s.slice(0, 16)
}

const statusLabel: Record<WithdrawStatus, string> = {
  PENDING_REVIEW: '待审核',
  PROCESSING: '处理中',
  SUCCEEDED: '已完成',
  REJECTED: '未通过',
}
const statusColor: Record<WithdrawStatus, string> = {
  PENDING_REVIEW: 'processing',
  PROCESSING: 'warning',
  SUCCEEDED: 'success',
  REJECTED: 'error',
}
const moduleLabel: Record<WithdrawModule, string> = {
  wholesale: '合伙人',
  costore: '合店',
  agency: '代理',
}

const auth = useAuthStore()
const accounts = useAccountsStore()
const token = computed(() => auth.session?.token ?? '')
const canReview = computed(() => hasPermission(auth.session?.account ?? null, 'withdrawals:review'))
const getAccount = (id: string | null | undefined) => accounts.getAccount(id)

function applicantText(row: Pick<WithdrawalApplication, 'accountId' | 'accountName' | 'phone'>) {
  const acc = getAccount(row.accountId)
  const name = (acc?.nickname || row.accountName || '').trim()
  const phone = (acc?.phone || row.phone || '').trim()
  if (name && phone) return `${name} / ${phone}`
  if (name || phone) return name || phone
  return row.accountId || '—'
}

const catalog = ref<WithdrawalCatalog | null>(null)
const keyword = ref('')
const status = ref<WithdrawStatus>()
const module = ref<WithdrawModule>()
const accountType = ref<WithdrawAccountType>()
const page = ref(1)
const pageSize = ref(20)
const rows = ref<WithdrawalApplication[]>([])
const total = ref(0)
const summary = ref({
  applications: 0,
  pendingReview: 0,
  processing: 0,
  succeeded: 0,
  rejected: 0,
  receiptFailed: 0,
  pendingAmount: 0,
  succeededAmount: 0,
})
const detailId = ref<string | null>(null)
const detail = ref<WithdrawalDetail | null>(null)
const loading = ref(false)

const pending = ref<WithdrawalMutation | null>(null)
const reason = ref('')
const receipt = ref<'SUCCESS' | 'FAILED'>('SUCCESS')
const voucherUrl = ref('')
const busy = ref(false)
const submitError = ref('')

async function loadCatalog() {
  try {
    catalog.value = await withdrawalService.catalog(token.value)
  } catch (error) {
    message.error(error instanceof WithdrawalError ? error.message : '加载目录失败')
  }
}

async function loadList() {
  loading.value = true
  try {
    const list = await withdrawalService.list(token.value, {
      page: page.value,
      pageSize: pageSize.value,
      keyword: keyword.value || undefined,
      status: status.value,
      module: module.value,
      accountType: accountType.value,
    })
    rows.value = list.items
    total.value = list.total
    summary.value = list.summary
  } catch (error) {
    message.error(error instanceof WithdrawalError ? error.message : '加载列表失败')
  } finally {
    loading.value = false
  }
}

async function loadDetail(id: string) {
  try {
    detail.value = await withdrawalService.detail(token.value, id)
  } catch (error) {
    message.error(error instanceof WithdrawalError ? error.message : '加载详情失败')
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
  () => [token.value, page.value, pageSize.value, keyword.value, status.value, module.value, accountType.value],
  () => {
    void loadList()
  },
  { immediate: true },
)

watch(detailId, (id) => {
  if (id) void loadDetail(id)
  else detail.value = null
})

function openMutate(row: WithdrawalApplication, action: WithdrawalMutation['action']) {
  if (!row.withdrawalId) {
    message.error('缺少兑换申请 ID，无法提交')
    return
  }
  submitError.value = ''
  reason.value = ''
  receipt.value = 'SUCCESS'
  voucherUrl.value = ''
  const base = {
    withdrawalId: row.withdrawalId,
    version: row.version,
    reason: '',
    idempotencyKey: crypto.randomUUID(),
  }
  pending.value = (
    action === 'register-receipt' ? { ...base, action, receipt: 'SUCCESS' } : { ...base, action }
  ) as WithdrawalMutation
}

async function submit() {
  if (!pending.value) return
  if (!reason.value.trim()) {
    submitError.value = '请填写操作原因'
    return
  }
  busy.value = true
  submitError.value = ''
  try {
    const input = (
      pending.value.action === 'register-receipt'
        ? {
            ...pending.value,
            receipt: receipt.value,
            voucherUrl: receipt.value === 'SUCCESS' ? voucherUrl.value.trim() || undefined : undefined,
            reason: reason.value.trim(),
          }
        : { ...pending.value, reason: reason.value.trim() }
    ) as WithdrawalMutation
    const result = await withdrawalService.mutate(token.value, input)
    message.success(
      result.action === 'approve'
        ? '已同意，进入待打款回执（非银行已到账）'
        : result.action === 'reject'
          ? '已拒绝（余额退回由钱包服务处理）'
          : '已确认结算（平台仅记账，非银行到账）',
    )
    pending.value = null
    await loadList()
    if (detailId.value) await loadDetail(detailId.value)
    await loadCatalog()
  } catch (error) {
    const msg = error instanceof WithdrawalError ? error.message : '提交失败'
    submitError.value = msg
    message.error(msg)
  } finally {
    busy.value = false
  }
}

const mutateTitle = computed(() =>
  pending.value?.action === 'approve'
    ? '同意提现（进入待打款回执）'
    : pending.value?.action === 'reject'
      ? '拒绝提现'
      : pending.value?.action === 'register-receipt'
        ? '确认结算（线下已打款到账）'
        : '',
)

const summaryItems = computed(() => [
  { key: 'applications', label: '申请数', value: summary.value.applications },
  { key: 'pendingReview', label: '待审核', value: summary.value.pendingReview },
  { key: 'processing', label: '处理中', value: summary.value.processing },
  { key: 'succeeded', label: '已完成', value: summary.value.succeeded },
  { key: 'rejected', label: '未通过', value: summary.value.rejected },
  { key: 'receiptFailed', label: '回执失败', value: summary.value.receiptFailed },
  { key: 'pendingAmount', label: '在途金额', value: yuan(summary.value.pendingAmount) },
  { key: 'succeededAmount', label: '已完成金额', value: yuan(summary.value.succeededAmount) },
])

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

const columns: TableColumnsType = [
  {
    title: '申请单',
    dataIndex: 'redemptionNo',
    width: 180,
    customRender: ({ record }: { record: WithdrawalApplication }) =>
      h(
        'a',
        {
          style: { color: '#1677ff', cursor: 'pointer' },
          onClick: () => (detailId.value = record.withdrawalId),
        },
        record.redemptionNo || '—',
      ),
  },
  { title: '身份', dataIndex: 'identityLabel', width: 120, ellipsis: true },
  {
    title: '申请人',
    width: 160,
    customRender: ({ record }: { record: WithdrawalApplication }) => applicantText(record),
  },
  {
    title: '账户类型',
    width: 90,
    customRender: ({ record }: { record: WithdrawalApplication }) =>
      record.accountType === 'COMPANY' ? '公司' : '个人',
  },
  { title: '收款人', dataIndex: 'payeeName', width: 110, ellipsis: true },
  { title: '银行', dataIndex: 'bankName', width: 120, ellipsis: true },
  { title: '收款账号', dataIndex: 'maskedBankNumber', width: 140 },
  {
    title: '申请金额',
    width: 110,
    customRender: ({ record }: { record: WithdrawalApplication }) => yuan(record.amount),
  },
  {
    title: '手续费',
    width: 100,
    customRender: ({ record }: { record: WithdrawalApplication }) => yuan(record.fee),
  },
  {
    title: '到账金额',
    width: 110,
    customRender: ({ record }: { record: WithdrawalApplication }) => yuan(record.netAmount),
  },
  {
    title: '状态',
    width: 110,
    customRender: ({ record }: { record: WithdrawalApplication }) =>
      h(Tag, { color: statusColor[record.status] }, () => statusLabel[record.status]),
  },
  {
    title: '回执状态',
    width: 110,
    customRender: ({ record }: { record: WithdrawalApplication }) =>
      record.payoutReceiptStatus === 'FAILED'
        ? h(Tag, { color: 'error' }, () => '回执失败')
        : record.payoutReceiptStatus || '—',
  },
  {
    title: '申请时间',
    dataIndex: 'createdAt',
    width: 180,
    customRender: ({ text }: { text: string }) => formatApplyTime(text),
  },
  {
    title: '操作',
    width: 240,
    customRender: ({ record }: { record: WithdrawalApplication }) => {
      const buttons = [
        h(Button, { size: 'small', onClick: () => (detailId.value = record.withdrawalId) }, () => '详情'),
      ]
      const allowed = record.allowedActions ?? []
      if (canReview.value && allowed.includes('approve')) {
        buttons.push(
          h(
            Button,
            { size: 'small', type: 'primary', onClick: () => openMutate(record, 'approve') },
            () => '同意',
          ),
        )
      }
      if (canReview.value && allowed.includes('reject')) {
        buttons.push(
          h(Button, { size: 'small', danger: true, onClick: () => openMutate(record, 'reject') }, () => '拒绝'),
        )
      }
      if (canReview.value && allowed.includes('register-receipt')) {
        buttons.push(
          h(Button, { size: 'small', onClick: () => openMutate(record, 'register-receipt') }, () => '登记回执'),
        )
      }
      return h(Space, { wrap: true }, () => buttons)
    },
  },
]

const auditColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt', width: 190 },
  { title: '操作', dataIndex: 'action', width: 140 },
  { title: '目标', dataIndex: 'targetId', width: 160 },
  { title: '操作人', dataIndex: 'operatorName', width: 120 },
  { title: '原因', dataIndex: 'reason' },
]

const detailAuditColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt' },
  { title: '动作', dataIndex: 'action' },
  { title: '变更前', dataIndex: 'before' },
  { title: '变更后', dataIndex: 'after' },
  { title: '操作人', dataIndex: 'operatorName' },
  { title: '原因', dataIndex: 'reason' },
]

const catalogStatusOptions = computed(() => catalog.value?.statuses ?? [])
const catalogModuleOptions = computed(() => catalog.value?.modules ?? [])
const auditRows = computed(() => (catalog.value?.audit ?? []).slice(0, 8))

function onKeyword(value: string) {
  page.value = 1
  keyword.value = value
}
function onStatus(value?: WithdrawStatus) {
  page.value = 1
  status.value = value
}
function onModule(value?: WithdrawModule) {
  page.value = 1
  module.value = value
}
function onAccountType(value?: WithdrawAccountType) {
  page.value = 1
  accountType.value = value
}
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">提现审核与打款回执</a-typography-title>

    <a-card>
      <SummaryTable :items="summaryItems" />
    </a-card>

    <a-card>
      <a-space wrap style="margin-bottom: 12px">
        <a-input-search
          allow-clear
          placeholder="单号 / 姓名 / 手机 / 收款户名 / 卡号"
          style="width: 300px"
          @search="onKeyword"
        />
        <a-select
          allow-clear
          placeholder="状态"
          style="width: 160px"
          :value="status"
          :options="catalogStatusOptions"
          @change="onStatus"
        />
        <a-select
          allow-clear
          placeholder="业务线"
          style="width: 120px"
          :value="module"
          :options="catalogModuleOptions"
          @change="onModule"
        />
        <a-select
          allow-clear
          placeholder="账户类型"
          style="width: 120px"
          :value="accountType"
          :options="[
            { value: 'PERSONAL', label: '个人' },
            { value: 'COMPANY', label: '公司' },
          ]"
          @change="onAccountType"
        />
        <a-button @click="loadList()">刷新</a-button>
      </a-space>
      <a-table
        row-key="withdrawalId"
        :loading="loading"
        :columns="columns"
        :data-source="rows"
        :scroll="{ x: 1900 }"
        :pagination="pagination"
      />
    </a-card>

    <a-card v-if="auditRows.length" title="最近操作审计" size="small">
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
      :title="detail ? `提现详情 ${detail.application.redemptionNo || detail.application.withdrawalId}` : '提现详情'"
      @close="detailId = null"
    >
      <template #extra>
        <a-space v-if="detail && canReview">
          <a-button
            v-if="(detail.application.allowedActions ?? []).includes('approve')"
            type="primary"
            @click="openMutate(detail.application, 'approve')"
          >
            同意
          </a-button>
          <a-button
            v-if="(detail.application.allowedActions ?? []).includes('reject')"
            danger
            @click="openMutate(detail.application, 'reject')"
          >
            拒绝
          </a-button>
          <a-button
            v-if="(detail.application.allowedActions ?? []).includes('register-receipt')"
            @click="openMutate(detail.application, 'register-receipt')"
          >
            登记回执
          </a-button>
        </a-space>
      </template>

      <a-space v-if="detail" direction="vertical" :size="16" style="width: 100%">
        <a-descriptions bordered size="small" :column="2">
          <a-descriptions-item label="申请单号">
            {{ detail.application.redemptionNo || '—' }}
          </a-descriptions-item>
          <a-descriptions-item label="状态">
            <a-tag :color="statusColor[detail.application.status]">
              {{ statusLabel[detail.application.status] }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="业务线">
            {{ moduleLabel[detail.application.module] }}
          </a-descriptions-item>
          <a-descriptions-item label="身份">{{ detail.application.identityLabel }}</a-descriptions-item>
          <a-descriptions-item label="申请人">
            {{ applicantText(detail.application) }}
          </a-descriptions-item>
          <a-descriptions-item label="账户类型">
            {{ detail.application.accountType === 'COMPANY' ? '公司' : '个人' }}
          </a-descriptions-item>
          <a-descriptions-item label="收款户名">{{ detail.application.payeeName }}</a-descriptions-item>
          <a-descriptions-item label="银行">
            {{ detail.application.bankName }} / {{ detail.application.maskedBankNumber }}
          </a-descriptions-item>
          <a-descriptions-item label="申请金额">{{ yuan(detail.application.amount) }}</a-descriptions-item>
          <a-descriptions-item label="手续费 / 预计到账">
            {{ yuan(detail.application.fee) }} / {{ yuan(detail.application.netAmount) }}（快照，政策待定）
          </a-descriptions-item>
          <a-descriptions-item label="打款回执">
            {{ detail.application.payoutReceiptStatus
            }}{{ detail.application.payoutFailureReason ? ` · ${detail.application.payoutFailureReason}` : '' }}
          </a-descriptions-item>
          <a-descriptions-item label="凭证">{{ detail.application.voucherUrl || '-' }}</a-descriptions-item>
          <a-descriptions-item label="拒绝原因" :span="2">
            {{ detail.application.rejectionReason || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="关联已结算流水（只读）" :span="2">
            {{
              (detail.application.relatedIncomeEntryIds ?? []).length
                ? (detail.application.relatedIncomeEntryIds ?? []).join('、')
                : '无'
            }}
            ·
            <router-link to="/revenue/settlement">打开收益模块</router-link>
          </a-descriptions-item>
          <a-descriptions-item label="版本">{{ detail.application.version }}</a-descriptions-item>
          <a-descriptions-item label="申请时间">
            {{ formatApplyTime(detail.application.createdAt) }}
          </a-descriptions-item>
          <a-descriptions-item label="审核时间">
            {{ formatApplyTime(detail.application.reviewedAt) }}
          </a-descriptions-item>
          <a-descriptions-item label="回执时间">
            {{ formatApplyTime(detail.application.receiptAt) }}
          </a-descriptions-item>
        </a-descriptions>

        <a-typography-title :level="5">审计</a-typography-title>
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
        <a-typography-paragraph
          v-if="pending?.action === 'register-receipt'"
          type="secondary"
          style="margin-bottom: 0"
        >
          确认后平台只做结算记账，不会发起银行打款。当前接口没有失败回执动作。
        </a-typography-paragraph>
        <a-textarea
          :rows="3"
          placeholder="请填写操作原因"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
        <a-alert v-if="submitError" type="error" :message="submitError" />
      </a-space>
    </a-modal>

    <a-typography-paragraph type="secondary">
      返回 <router-link to="/">首页</router-link> · 收益联查见
      <router-link to="/revenue/settlement">结算重算与冲正</router-link>。
    </a-typography-paragraph>
  </a-space>
</template>

<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Button, Tag, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { transferService } from '../../services/transfers'
import {
  TransferError,
  type MigrationStatus,
  type TransferApplication,
  type TransferCatalog,
  type TransferDetail,
  type TransferMutation,
  type TransferOverallStatus,
} from '../../types/transfers'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'

const statusLabel: Record<TransferOverallStatus, string> = {
  PENDING: '待双边审核',
  APPROVED: '双方已同意',
  REJECTED: '已拒绝',
}
const statusColor: Record<TransferOverallStatus, string> = {
  PENDING: 'processing',
  APPROVED: 'success',
  REJECTED: 'error',
}
const sideLabel: Record<string, string> = { PENDING: '待审', APPROVED: '同意', REJECTED: '拒绝' }
const migrationLabel: Record<MigrationStatus, string> = {
  NOT_STARTED: '未进入迁移',
  AWAITING_SERVER: '待服务端迁移',
  RECEIPTED_SUCCESS: '已登记成功回执',
  RECEIPTED_FAILED: '已登记失败回执',
}
const migrationColor: Record<MigrationStatus, string> = {
  NOT_STARTED: 'default',
  AWAITING_SERVER: 'warning',
  RECEIPTED_SUCCESS: 'success',
  RECEIPTED_FAILED: 'error',
}

const auth = useAuthStore()
const token = computed(() => auth.session!.token)
const canArbitrate = computed(() => hasPermission(auth.session!.account, 'transfers:arbitrate'))

const catalog = ref<TransferCatalog | null>(null)
const keyword = ref('')
const status = ref<TransferOverallStatus>()
const migrationStatus = ref<MigrationStatus>()
const sourceStoreId = ref<string>()
const targetStoreId = ref<string>()
const page = ref(1)
const pageSize = ref(20)
const rows = ref<TransferApplication[]>([])
const total = ref(0)
const summary = ref({
  applications: 0,
  pending: 0,
  bilateralApproved: 0,
  rejected: 0,
  awaitingMigration: 0,
  exceptions: 0,
})
const detailId = ref<string | null>(null)
const detail = ref<TransferDetail | null>(null)
const loading = ref(false)

const pending = ref<TransferMutation | null>(null)
const reason = ref('')
const note = ref('')
const receiptNote = ref('')
const receipt = ref<'SUCCESS' | 'FAILED'>('SUCCESS')
const busy = ref(false)
const blocked = ref(false)
const submitError = ref('')

async function loadCatalog() {
  try {
    catalog.value = await transferService.catalog(token.value)
  } catch (error) {
    message.error(error instanceof TransferError ? error.message : '加载目录失败')
  }
}

async function loadList() {
  loading.value = true
  try {
    const list = await transferService.list(token.value, {
      page: page.value,
      pageSize: pageSize.value,
      keyword: keyword.value || undefined,
      status: status.value,
      migrationStatus: migrationStatus.value,
      sourceStoreId: sourceStoreId.value,
      targetStoreId: targetStoreId.value,
    })
    rows.value = list.items
    total.value = list.total
    summary.value = list.summary
  } catch (error) {
    message.error(error instanceof TransferError ? error.message : '加载转店申请失败')
  } finally {
    loading.value = false
  }
}

async function loadDetail(id: string) {
  try {
    detail.value = await transferService.detail(token.value, id)
  } catch (error) {
    message.error(error instanceof TransferError ? error.message : '加载详情失败')
  }
}

void loadCatalog()

watch(
  [page, pageSize, keyword, status, migrationStatus, sourceStoreId, targetStoreId],
  () => {
    void loadList()
  },
  { immediate: true },
)

watch(detailId, (id) => {
  if (id) void loadDetail(id)
  else detail.value = null
})

function request(mutation: TransferMutation) {
  pending.value = mutation
  reason.value = ''
  note.value = mutation.action === 'add-note' ? '' : note.value
  receiptNote.value = ''
  receipt.value = 'SUCCESS'
  submitError.value = ''
  blocked.value = false
}

async function confirm() {
  if (!pending.value) return
  const text = reason.value.trim() || '（无备注）'
  if (Array.from(reason.value.trim()).length > 200) {
    submitError.value = '备注不能超过 200 字'
    return
  }
  let payload: TransferMutation = { ...pending.value, reason: text }
  if (pending.value.action === 'add-note') {
    const nextNote = note.value.trim()
    if (!nextNote || Array.from(nextNote).length > 200) {
      submitError.value = '监管备注须填写 1—200 字'
      return
    }
    payload = { ...pending.value, note: nextNote, reason: text }
  }
  if (pending.value.action === 'record-migration-receipt') {
    const nextReceipt = receiptNote.value.trim()
    if (!nextReceipt || Array.from(nextReceipt).length > 200) {
      submitError.value = '回执说明须填写 1—200 字'
      return
    }
    payload = { ...pending.value, receipt: receipt.value, receiptNote: nextReceipt, reason: text }
  }
  busy.value = true
  submitError.value = ''
  try {
    await transferService.mutate(token.value, payload)
    message.success('操作已记录')
    pending.value = null
    await loadList()
    if (detailId.value) await loadDetail(detailId.value)
    await loadCatalog()
  } catch (error) {
    const err = error instanceof TransferError ? error : null
    if (err?.code === 'VERSION_CONFLICT') {
      blocked.value = true
      submitError.value = err.message
    } else {
      submitError.value = err?.message || '操作失败'
    }
  } finally {
    busy.value = false
  }
}

const actionTitle = (action: TransferMutation['action']) =>
  ({
    'force-reject': '总部仲裁拒绝',
    'flag-exception': '标记异常',
    'clear-exception': '清除异常标记',
    'add-note': '添加监管备注',
    'record-migration-receipt': '登记服务端迁移回执',
  })[action]

const summaryItems = computed(() => [
  { key: 'applications', label: '申请总数', value: summary.value.applications },
  { key: 'pending', label: '待双边审核', value: summary.value.pending },
  { key: 'bilateralApproved', label: '双方已同意', value: summary.value.bilateralApproved },
  { key: 'awaitingMigration', label: '待服务端迁移', value: summary.value.awaitingMigration },
  { key: 'rejected', label: '已拒绝', value: summary.value.rejected },
  { key: 'exceptions', label: '异常标记', value: summary.value.exceptions },
])

const statusOptions = computed(() =>
  (catalog.value?.statuses || []).map((item) => ({ value: item.value, label: item.label })),
)
const migrationOptions = computed(() =>
  (catalog.value?.migrationStatuses || []).map((item) => ({ value: item.value, label: item.label })),
)
const storeOptions = computed(() =>
  (catalog.value?.stores || []).map((item) => ({ value: item.storeId, label: item.name })),
)

const columns: TableColumnsType = [
  { title: '申请号', dataIndex: 'applicationId', width: 140 },
  { title: '学员', dataIndex: 'memberName' },
  { title: '编号', dataIndex: 'displayId', width: 120 },
  { title: '转出门店', dataIndex: 'sourceStoreName' },
  { title: '转入门店', dataIndex: 'targetStoreName' },
  {
    title: '转出审',
    dataIndex: 'sourceApprovalStatus',
    width: 80,
    customRender: ({ text }: { text: string }) => h(Tag, () => sideLabel[text]),
  },
  {
    title: '转入审',
    dataIndex: 'targetApprovalStatus',
    width: 80,
    customRender: ({ text }: { text: string }) => h(Tag, () => sideLabel[text]),
  },
  {
    title: '综合',
    dataIndex: 'status',
    width: 110,
    customRender: ({ text }: { text: TransferOverallStatus }) =>
      h(Tag, { color: statusColor[text] }, () => statusLabel[text]),
  },
  {
    title: '迁移',
    dataIndex: 'migrationStatus',
    width: 140,
    customRender: ({ text }: { text: MigrationStatus }) =>
      h(Tag, { color: migrationColor[text] }, () => migrationLabel[text]),
  },
  {
    title: '异常',
    width: 70,
    customRender: ({ record }: { record: TransferApplication }) =>
      record.exceptionFlag === 'FLAGGED' ? h(Tag, { color: 'orange' }, () => '异常') : '—',
  },
  {
    title: '操作',
    width: 90,
    customRender: ({ record }: { record: TransferApplication }) =>
      h(Button, { type: 'link', onClick: () => (detailId.value = record.applicationId) }, () => '详情'),
  },
]

const auditColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt', width: 180 },
  { title: '动作', dataIndex: 'action', width: 160 },
  { title: '操作者', dataIndex: 'operatorName', width: 120 },
  { title: '原因', dataIndex: 'reason' },
  { title: '变更前版本', width: 90, customRender: ({ record }: { record: { beforeVersion: number } }) => record.beforeVersion },
  { title: '变更后版本', width: 90, customRender: ({ record }: { record: { afterVersion: number } }) => record.afterVersion },
]

const pagination = computed(() =>
  pagePagination({
    page: page.value,
    pageSize: pageSize.value,
    total: total.value,
    onChange: (next, size) => {
      page.value = next
      pageSize.value = size
    },
  }),
)

const detailApp = computed(() => detail.value?.application ?? null)

const modalTitle = computed(() => (pending.value ? actionTitle(pending.value.action) : '确认'))

function onKeywordSearch(value: string) {
  keyword.value = value
  page.value = 1
}
function onStatusChange(value?: TransferOverallStatus) {
  status.value = value
  page.value = 1
}
function onMigrationChange(value?: MigrationStatus) {
  migrationStatus.value = value
  page.value = 1
}
function onSourceStoreChange(value?: string) {
  sourceStoreId.value = value
  page.value = 1
}
function onTargetStoreChange(value?: string) {
  targetStoreId.value = value
  page.value = 1
}

function closeModal() {
  if (!busy.value) pending.value = null
}
function refreshAfterConflict() {
  pending.value = null
  if (detailId.value) void loadDetail(detailId.value)
  void loadList()
}
function requestAction(action: TransferMutation['action']) {
  const application = detailApp.value
  if (!application) return
  const base = {
    applicationId: application.applicationId,
    version: application.version,
    reason: '',
    idempotencyKey: crypto.randomUUID(),
  }
  if (action === 'add-note') request({ ...base, action, note: '' })
  else if (action === 'record-migration-receipt')
    request({ ...base, action, receipt: 'SUCCESS', receiptNote: '' })
  else request({ ...base, action })
}
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">转店信息</a-typography-title>
    <a-card>
      <SummaryTable :items="summaryItems" />
    </a-card>
    <a-card>
      <a-space wrap style="margin-bottom: 16px">
        <a-input-search
          allow-clear
          placeholder="学员/申请人/门店/原因"
          style="width: 240px"
          @search="onKeywordSearch"
        />
        <a-select
          allow-clear
          placeholder="综合状态"
          style="width: 140px"
          :options="statusOptions"
          :value="status"
          @change="onStatusChange"
        />
        <a-select
          allow-clear
          placeholder="迁移状态"
          style="width: 180px"
          :options="migrationOptions"
          :value="migrationStatus"
          @change="onMigrationChange"
        />
        <a-select
          allow-clear
          placeholder="转出门店"
          style="width: 200px"
          :options="storeOptions"
          :value="sourceStoreId"
          @change="onSourceStoreChange"
        />
        <a-select
          allow-clear
          placeholder="转入门店"
          style="width: 200px"
          :options="storeOptions"
          :value="targetStoreId"
          @change="onTargetStoreChange"
        />
        <a-typography-text type="secondary">
          学员主档见 <router-link to="/members">孩子会员</router-link>；门店主档见
          <router-link to="/stores">门店监管</router-link>；课时/反馈见
          <router-link to="/training">训练核销</router-link>
        </a-typography-text>
      </a-space>
      <a-table
        row-key="applicationId"
        :loading="loading"
        :data-source="rows"
        :pagination="pagination"
        :columns="columns"
      />
    </a-card>

    <a-drawer :width="720" title="转店申请详情" :open="!!detailId" @close="detailId = null">
      <a-space v-if="detail" direction="vertical" :size="16" style="width: 100%">
        <a-alert type="info" show-icon :message="detail.migrationHint" />
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item label="申请号">{{ detail.application.applicationId }}</a-descriptions-item>
          <a-descriptions-item label="版本">v{{ detail.application.version }}</a-descriptions-item>
          <a-descriptions-item label="学员">
            {{ detail.application.memberName }}（{{ detail.application.displayId }}）
          </a-descriptions-item>
          <a-descriptions-item label="申请人">{{ detail.application.applicantName }}</a-descriptions-item>
          <a-descriptions-item label="转出门店">{{ detail.application.sourceStoreName }}</a-descriptions-item>
          <a-descriptions-item label="转入门店">{{ detail.application.targetStoreName }}</a-descriptions-item>
          <a-descriptions-item label="转出审核">
            <a-tag>{{ sideLabel[detail.application.sourceApprovalStatus] }}</a-tag>
            {{ detail.application.sourceReviewedAt || '' }}
          </a-descriptions-item>
          <a-descriptions-item label="转入审核">
            <a-tag>{{ sideLabel[detail.application.targetApprovalStatus] }}</a-tag>
            {{ detail.application.targetReviewedAt || '' }}
          </a-descriptions-item>
          <a-descriptions-item label="综合状态">
            <a-tag :color="statusColor[detail.application.status]">
              {{ statusLabel[detail.application.status] }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="迁移状态">
            <a-tag :color="migrationColor[detail.application.migrationStatus]">
              {{ migrationLabel[detail.application.migrationStatus] }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="申请原因" :span="2">{{ detail.application.reason }}</a-descriptions-item>
          <a-descriptions-item label="拒绝原因" :span="2">
            {{ detail.application.rejectionReason || '—' }}
          </a-descriptions-item>
          <a-descriptions-item label="未用陪练课时（快照）">
            {{ detail.application.unusedTrainingLessons }}
          </a-descriptions-item>
          <a-descriptions-item label="未用专项课时（快照）">
            {{ detail.application.unusedSpecialLessons }}
          </a-descriptions-item>
          <a-descriptions-item label="监管备注" :span="2">
            {{ detail.application.hqNote || '—' }}
          </a-descriptions-item>
          <a-descriptions-item label="迁移回执" :span="2">
            {{ detail.application.migrationReceiptNote || '—'
            }}{{ detail.application.migrationReceiptAt ? `（${detail.application.migrationReceiptAt}）` : '' }}
          </a-descriptions-item>
          <a-descriptions-item label="异常标记">
            {{ detail.application.exceptionFlag === 'FLAGGED' ? '已标记' : '无' }}
          </a-descriptions-item>
          <a-descriptions-item label="申请时间">{{ detail.application.appliedAt }}</a-descriptions-item>
        </a-descriptions>

        <a-space v-if="canArbitrate" wrap>
          <a-button
            v-if="detail.application.allowedActions.includes('force-reject')"
            danger
            @click="requestAction('force-reject')"
          >
            仲裁拒绝
          </a-button>
          <a-button
            v-if="detail.application.allowedActions.includes('flag-exception')"
            @click="requestAction('flag-exception')"
          >
            标记异常
          </a-button>
          <a-button
            v-if="detail.application.allowedActions.includes('clear-exception')"
            @click="requestAction('clear-exception')"
          >
            清除异常
          </a-button>
          <a-button v-if="detail.application.allowedActions.includes('add-note')" @click="requestAction('add-note')">
            监管备注
          </a-button>
          <a-button
            v-if="detail.application.allowedActions.includes('record-migration-receipt')"
            type="primary"
            @click="requestAction('record-migration-receipt')"
          >
            登记迁移回执
          </a-button>
        </a-space>

        <a-typography-title :level="5">操作审计</a-typography-title>
        <a-table
          size="small"
          row-key="operationId"
          :pagination="false"
          :data-source="detail.audit"
          :columns="auditColumns"
        />
      </a-space>
    </a-drawer>

    <a-modal
      :title="modalTitle"
      :open="!!pending"
      :ok-button-props="{ disabled: blocked || busy, loading: busy }"
      :cancel-button-props="{ disabled: busy }"
      @cancel="closeModal"
      @ok="confirm()"
    >
      <a-space direction="vertical" style="width: 100%">
        <a-textarea
          v-if="pending?.action === 'add-note'"
          :rows="3"
          :maxlength="200"
          show-count
          placeholder="监管备注 1—200 字"
          :value="note"
          @update:value="(value: string) => (note = value)"
        />
        <template v-if="pending?.action === 'record-migration-receipt'">
          <a-select
            style="width: 100%"
            :value="receipt"
            :options="[
              { value: 'SUCCESS', label: '登记：服务端迁移成功' },
              { value: 'FAILED', label: '登记：服务端迁移失败' },
            ]"
            @change="(value: string) => (receipt = value as 'SUCCESS' | 'FAILED')"
          />
          <a-textarea
            :rows="3"
            :maxlength="200"
            show-count
            placeholder="回执说明 1—200 字"
            :value="receiptNote"
            @update:value="(value: string) => (receiptNote = value)"
          />
        </template>
        <a-textarea
          :rows="3"
          :maxlength="200"
          show-count
          placeholder="选填，1—200 字"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
        <a-alert v-if="submitError" type="error" :message="submitError" />
        <a-button v-if="blocked" @click="refreshAfterConflict()">刷新后重试</a-button>
      </a-space>
    </a-modal>
  </a-space>
</template>

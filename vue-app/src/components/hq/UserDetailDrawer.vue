<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Tag } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { usersService } from '../../services/users'
import type { UserAuditEntry, UserDetail } from '../../types/users'
import { displayValue } from '../../services/real/users'
import { downloadCsv } from '../../utils/csv'
import { formatUserDate } from '../../utils/format'
import { modalPaginationDefaults } from '../../utils/pagination'
import UserActionModal from './UserActionModal.vue'
import StoreBindingModal from './StoreBindingModal.vue'

const props = defineProps<{
  accountId: string
  token: string
  refresh: number
}>()
const emit = defineEmits<{ close: []; mutated: [] }>()

const auth = useAuthStore()
const canEditNumber = computed(() => hasPermission(auth.session?.account ?? null, 'users:edit-number'))
const canChangeStore = computed(() => hasPermission(auth.session?.account ?? null, 'users:change-store'))

const data = ref<UserDetail | null>(null)
const error = ref<string | null>(null)
const busy = ref(true)
const retry = ref(0)
const action = ref<{ action: any } | null>(null)
const storeBindingOpen = ref(false)

let seq = 0
async function load() {
  const my = ++seq
  busy.value = true
  error.value = null
  data.value = null
  try {
    const result = await usersService.detail(props.token, props.accountId)
    if (my === seq) data.value = result
  } catch (err) {
    if (my === seq) error.value = err instanceof Error ? err.message : '加载失败'
  } finally {
    if (my === seq) busy.value = false
  }
}

watch(() => [props.accountId, props.token, props.refresh, retry.value], () => void load(), {
  immediate: true,
})

const account = computed(() => data.value?.account)
const auditRows = computed(() => data.value?.audit ?? [])

const actionLabels: Record<string, string> = {
  freeze: '冻结状态变更',
  unfreeze: '冻结状态变更',
  'update-note': '备注变更',
  'change-store': '所属门店变更',
  'reset-password': '重置密码',
  'change-display-id': '账号编号变更',
}

const auditRowKey = (item: { operationId?: string; requestId?: string }) =>
  item.operationId || item.requestId || 'audit-unknown'

const auditColumns: TableColumnsType = [
  {
    title: '时间',
    key: 'time',
    width: 170,
    customRender: ({ record }: { record: UserAuditEntry }) => formatUserDate(record.occurredAt),
  },
  {
    title: '操作',
    key: 'action',
    width: 120,
    customRender: ({ record }: { record: UserAuditEntry }) =>
      h(Tag, () => actionLabels[record.action] ?? record.action ?? '总部操作'),
  },
  {
    title: '变更前',
    key: 'before',
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.before),
  },
  {
    title: '变更后',
    key: 'after',
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.after),
  },
  {
    title: '备注',
    key: 'reason',
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.reason),
  },
  {
    title: '请求号',
    key: 'requestId',
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.requestId),
  },
  {
    title: '操作人',
    key: 'operatorName',
    width: 120,
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.operatorName),
  },
  {
    title: '操作人ID',
    key: 'operatorId',
    width: 140,
    customRender: ({ record }: { record: UserAuditEntry }) => displayValue(record.operatorId),
  },
]

function exportCsv() {
  const rows = auditRows.value
  downloadCsv('用户账号操作记录', [
    ['时间', '操作', '变更前', '变更后', '备注', '请求号', '操作人', '操作人 ID'],
    ...rows.map((item) => [
      formatUserDate(item.occurredAt),
      actionLabels[item.action] ?? item.action ?? '总部操作',
      displayValue(item.before),
      displayValue(item.after),
      displayValue(item.reason),
      displayValue(item.requestId),
      displayValue(item.operatorName),
      displayValue(item.operatorId),
    ]),
  ])
}

function refreshAll() {
  action.value = null
  storeBindingOpen.value = false
  retry.value += 1
  emit('mutated')
}
</script>

<template>
  <a-drawer title="用户账号详情" open :width="780" @close="emit('close')">
    <a-spin v-if="busy" tip="加载账号详情">
      <div style="min-height: 180px" />
    </a-spin>

    <a-space v-if="error" direction="vertical">
      <a-alert type="error" :message="error" />
      <a-button @click="retry += 1">重试</a-button>
    </a-space>

    <a-space v-if="account" direction="vertical" :size="24" style="width: 100%">
      <a-space wrap>
        <a-avatar :src="account.avatarUrl">
          {{ (account.nickname || '?').slice(0, 1) }}
        </a-avatar>
        <a-typography-title :level="4" style="margin: 0">{{ account.nickname }}</a-typography-title>
        <a-tag :color="account.frozen ? 'red' : 'green'">{{ account.frozen ? '冻结' : '正常' }}</a-tag>
        <a-button
          v-if="canEditNumber"
          size="small"
          @click="action = { action: 'change-display-id' }"
        >
          修改编号
        </a-button>
        <a-button v-if="canChangeStore" size="small" @click="storeBindingOpen = true">
          修改门店
        </a-button>
      </a-space>

      <a-descriptions bordered size="small" :column="2">
        <a-descriptions-item label="账号 ID">{{ account.accountId }}</a-descriptions-item>
        <a-descriptions-item label="账号编号">{{ account.displayId }}</a-descriptions-item>
        <a-descriptions-item label="手机号" :span="2">{{ account.phone }}</a-descriptions-item>
        <a-descriptions-item label="地区" :span="2">
          {{ (account.regionNames ?? []).join(' / ') || '未设置' }}
        </a-descriptions-item>
        <a-descriptions-item label="所属门店" :span="2">
          {{ account.storeName ?? '未绑定门店' }}
        </a-descriptions-item>
        <a-descriptions-item label="注册时间" :span="2">
          {{ formatUserDate(account.createdAt) }}
        </a-descriptions-item>
      </a-descriptions>

      <div>
        <a-typography-title :level="5">所拥有身份</a-typography-title>
        <a-space v-if="(account.businessContexts ?? []).length" direction="vertical" style="width: 100%">
          <div v-for="context in account.businessContexts ?? []" :key="context.contextId">
            <a-tag color="blue">{{ context.label }}</a-tag>
            <div>身份 ID：{{ context.contextId }}</div>
            <div v-if="context.assignmentId">委任 ID：{{ context.assignmentId }}</div>
            <div v-if="context.contractId">合同 ID：{{ context.contractId }}</div>
          </div>
        </a-space>
        <a-empty v-else description="暂无经营身份，账号仍可作为家长使用" />
      </div>

      <div>
        <a-space style="width: 100%; justify-content: space-between">
          <a-typography-title :level="5" style="margin: 0">总部操作记录</a-typography-title>
          <a-button size="small" :disabled="!auditRows.length" @click="exportCsv()">
            导出当前表格
          </a-button>
        </a-space>
        <a-table
          size="small"
          :row-key="auditRowKey"
          :data-source="auditRows"
          :scroll="{ x: 650 }"
          :pagination="modalPaginationDefaults"
          :columns="auditColumns"
          :locale="{ emptyText: '暂无总部操作记录' }"
        />
      </div>
    </a-space>

    <StoreBindingModal
      v-if="storeBindingOpen && account"
      :account-id="account.accountId"
      :account-label="`${account.nickname} · ${account.phone}`"
      mode="bind"
      :token="token"
      @close="storeBindingOpen = false"
      @done="refreshAll()"
    />

    <UserActionModal
      v-if="action && account"
      :account="account"
      :action="action.action"
      :stores="[]"
      :token="token"
      @close="action = null"
      @refresh="refreshAll()"
      @done="refreshAll()"
    />
  </a-drawer>
</template>

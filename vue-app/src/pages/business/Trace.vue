<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Button, Space, Tag, Typography, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { traceService } from '../../services/trace'
import {
  TraceError,
  type AssetStatus,
  type TraceCatalog,
  type TraceModule,
  type TraceMutation,
  type TraceTask,
  type TraceTaskKind,
  type TraceTaskStatus,
  type UnifiedAuditEntry,
  type UploadResource,
} from '../../types/trace'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'

const assetStatusLabel: Record<AssetStatus, string> = {
  PENDING: '待完成',
  READY: '可用',
  FAILED: '失败',
  QUARANTINED: '已隔离',
}
const assetStatusColor: Record<AssetStatus, string> = {
  PENDING: 'processing',
  READY: 'success',
  FAILED: 'error',
  QUARANTINED: 'warning',
}
const taskStatusLabel: Record<TraceTaskStatus, string> = {
  PROCESSING: '处理中',
  SUCCEEDED: '成功',
  FAILED: '失败',
}
const taskKindLabel: Record<TraceTaskKind, string> = {
  UPLOAD_PROCESS: '上传处理',
  MATERIAL_COMPOSE: '素材合成',
  EXPORT: '导出',
  OTHER: '其他',
}
const moduleLabel: Record<TraceModule, string> = {
  users: '用户',
  members: '学员',
  materials: '素材',
  support: '协议客服',
  withdrawals: '提现',
  payments: '支付',
  orders: '订单',
  training: '训练',
  assets: '资源',
  other: '其他',
}

function formatTime(iso: string | null) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
  } catch {
    return iso
  }
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const auth = useAuthStore()
const token = computed(() => auth.session?.token ?? '')
const canManage = computed(() => hasPermission(auth.session?.account ?? null, 'trace:manage'))

const catalog = ref<TraceCatalog | null>(null)
const loading = ref(false)
const busy = ref(false)
const tab = ref('resources')

const resources = ref<UploadResource[]>([])
const resTotal = ref(0)
const resPage = ref(1)
const resPageSize = ref(20)
const resKeyword = ref('')
const resStatus = ref<AssetStatus>()

const tasks = ref<TraceTask[]>([])
const taskTotal = ref(0)
const taskPage = ref(1)
const taskPageSize = ref(20)
const taskKeyword = ref('')
const taskStatus = ref<TraceTaskStatus>()

const audits = ref<UnifiedAuditEntry[]>([])
const auditTotal = ref(0)
const auditPage = ref(1)
const auditPageSize = ref(20)
const auditKeyword = ref('')
const auditModule = ref<TraceModule>()

const confirmState = ref<{ title: string; content: string; input: TraceMutation } | null>(null)
const confirmReason = ref('')
const confirmBusy = ref(false)

async function reload() {
  if (!token.value) return
  loading.value = true
  try {
    const [cat, res, job, aud] = await Promise.all([
      traceService.catalog(token.value),
      traceService.resources(token.value, {
        page: resPage.value,
        pageSize: resPageSize.value,
        keyword: resKeyword.value || undefined,
        status: resStatus.value,
      }),
      traceService.tasks(token.value, {
        page: taskPage.value,
        pageSize: taskPageSize.value,
        keyword: taskKeyword.value || undefined,
        status: taskStatus.value,
      }),
      traceService.audits(token.value, {
        page: auditPage.value,
        pageSize: auditPageSize.value,
        keyword: auditKeyword.value || undefined,
        module: auditModule.value,
      }),
    ])
    catalog.value = cat
    resources.value = res.items
    resTotal.value = res.total
    tasks.value = job.items
    taskTotal.value = job.total
    audits.value = aud.items
    auditTotal.value = aud.total
  } catch (err) {
    message.error(err instanceof TraceError ? err.message : '加载失败')
  } finally {
    loading.value = false
  }
}

watch(
  [
    token,
    resPage,
    resPageSize,
    resKeyword,
    resStatus,
    taskPage,
    taskPageSize,
    taskKeyword,
    taskStatus,
    auditPage,
    auditPageSize,
    auditKeyword,
    auditModule,
  ],
  () => {
    void reload()
  },
  { immediate: true },
)

function runMutate(input: TraceMutation, title: string, content: string) {
  if (!canManage.value) {
    message.error('没有通用资源与操作追溯管理权限')
    return
  }
  confirmState.value = { title, content, input }
  confirmReason.value = ''
}

async function confirmMutate() {
  const state = confirmState.value
  if (!state) return
  const trimmed = confirmReason.value.trim()
  if (!trimmed) {
    message.error('请填写操作原因')
    return
  }
  confirmBusy.value = true
  busy.value = true
  try {
    const result = await traceService.mutate(token.value, { ...state.input, reason: trimmed })
    message.success(result.message)
    confirmState.value = null
    await reload()
  } catch (err) {
    message.error(err instanceof TraceError ? err.message : '操作失败')
  } finally {
    confirmBusy.value = false
    busy.value = false
  }
}

const summaryItems = computed(() => [
  { key: 'total', label: '上传资源', value: catalog.value?.resourceSummary.total ?? 0 },
  { key: 'ready', label: '可用 READY', value: catalog.value?.resourceSummary.ready ?? 0 },
  { key: 'pending', label: '待完成', value: catalog.value?.resourceSummary.pending ?? 0 },
  { key: 'quarantined', label: '已隔离', value: catalog.value?.resourceSummary.quarantined ?? 0 },
  { key: 'failed', label: '失败任务', value: catalog.value?.taskSummary.failed ?? 0 },
  { key: 'audit', label: '审计条目', value: catalog.value?.auditSummary.total ?? 0 },
])

const assetStatusOptions = (Object.keys(assetStatusLabel) as AssetStatus[]).map((key) => ({
  value: key,
  label: assetStatusLabel[key],
}))
const taskStatusOptions = (Object.keys(taskStatusLabel) as TraceTaskStatus[]).map((key) => ({
  value: key,
  label: taskStatusLabel[key],
}))
const moduleOptions = (Object.keys(moduleLabel) as TraceModule[]).map((key) => ({
  value: key,
  label: moduleLabel[key],
}))

const resourceColumns: TableColumnsType = [
  { title: 'assetId', dataIndex: 'assetId', width: 160 },
  { title: 'fileId', dataIndex: 'fileId', width: 160 },
  { title: '用途', dataIndex: 'purpose', width: 140 },
  { title: '文件', dataIndex: 'fileName' },
  {
    title: '大小',
    dataIndex: 'sizeBytes',
    width: 90,
    customRender: ({ text }: { text: number }) => formatSize(text),
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 100,
    customRender: ({ text }: { text: AssetStatus }) =>
      h(Tag, { color: assetStatusColor[text] }, () => assetStatusLabel[text]),
  },
  { title: '归属', dataIndex: 'ownerName' },
  { title: '归属账号ID', dataIndex: 'ownerAccountId', width: 140 },
  { title: '业务提示', dataIndex: 'boundHint', ellipsis: true },
  {
    title: '更新',
    dataIndex: 'updatedAt',
    width: 170,
    customRender: ({ text }: { text: string }) => formatTime(text),
  },
  {
    title: '操作',
    key: 'ops',
    width: 120,
    customRender: ({ record }: { record: UploadResource }) => {
      const actions = record.allowedActions ?? []
      const children: ReturnType<typeof h>[] = []
      if (canManage.value && actions.includes('quarantine-resource')) {
        children.push(
          h(
            Button,
            {
              size: 'small',
              danger: true,
              onClick: () =>
                runMutate(
                  {
                    action: 'quarantine-resource',
                    assetId: record.assetId,
                    version: record.version,
                    reason: '',
                    idempotencyKey: crypto.randomUUID(),
                  },
                  '隔离资源',
                  '隔离后不可再绑定业务申请；仅 READY 可隔离。',
                ),
            },
            () => '隔离',
          ),
        )
      }
      if (canManage.value && actions.includes('restore-resource')) {
        children.push(
          h(
            Button,
            {
              size: 'small',
              type: 'primary',
              onClick: () =>
                runMutate(
                  {
                    action: 'restore-resource',
                    assetId: record.assetId,
                    version: record.version,
                    reason: '',
                    idempotencyKey: crypto.randomUUID(),
                  },
                  '恢复资源',
                  '将恢复为 READY，可再次被业务引用。',
                ),
            },
            () => '恢复',
          ),
        )
      }
      return h(Space, { wrap: true }, () => children)
    },
  },
]

const taskColumns: TableColumnsType = [
  { title: 'jobId', dataIndex: 'jobId', width: 150 },
  {
    title: '类型',
    dataIndex: 'kind',
    width: 110,
    customRender: ({ text }: { text: TraceTaskKind }) => taskKindLabel[text],
  },
  { title: '标题', dataIndex: 'title' },
  {
    title: '状态',
    dataIndex: 'status',
    width: 100,
    customRender: ({ text }: { text: TraceTaskStatus }) =>
      h(
        Tag,
        { color: text === 'FAILED' ? 'error' : text === 'SUCCEEDED' ? 'success' : 'processing' },
        () => taskStatusLabel[text],
      ),
  },
  {
    title: '关联模块',
    dataIndex: 'relatedModule',
    width: 100,
    customRender: ({ text }: { text: TraceModule }) => moduleLabel[text],
  },
  { title: '结果摘要', dataIndex: 'resultSummary', ellipsis: true },
  {
    title: '创建',
    dataIndex: 'createdAt',
    width: 170,
    customRender: ({ text }: { text: string }) => formatTime(text),
  },
  {
    title: '操作',
    key: 'ops',
    width: 100,
    customRender: ({ record }: { record: TraceTask }) =>
      canManage.value && (record.allowedActions ?? []).includes('retry-task')
        ? h(
            Button,
            {
              size: 'small',
              type: 'primary',
              onClick: () =>
                runMutate(
                  {
                    action: 'retry-task',
                    jobId: record.jobId,
                    version: record.version,
                    reason: '',
                    idempotencyKey: crypto.randomUUID(),
                  },
                  '重试失败任务',
                  '仅将任务重新置为处理中，不保证处理完成。',
                ),
            },
            () => '重试',
          )
        : null,
  },
]

const auditColumns: TableColumnsType = [
  {
    title: '时间',
    dataIndex: 'occurredAt',
    width: 170,
    customRender: ({ text }: { text: string }) => formatTime(text),
  },
  {
    title: '模块',
    dataIndex: 'module',
    width: 100,
    customRender: ({ text }: { text: TraceModule }) => moduleLabel[text],
  },
  { title: '动作', dataIndex: 'action', width: 140 },
  { title: '目标', dataIndex: 'targetId', width: 140 },
  { title: '摘要', dataIndex: 'summary', ellipsis: true },
  {
    title: '前后',
    key: 'ba',
    width: 160,
    customRender: ({ record }: { record: UnifiedAuditEntry }) =>
      h(Typography.Text, { type: 'secondary' }, () => `${record.before || '—'} → ${record.after || '—'}`),
  },
  { title: '操作人', dataIndex: 'operatorName', width: 140 },
  { title: '原因', dataIndex: 'reason', ellipsis: true },
  {
    title: '来源',
    dataIndex: 'source',
    width: 130,
    customRender: () => h(Tag, () => '聚合'),
  },
]

const resPagination = computed(() =>
  pagePagination({
    page: resPage.value,
    pageSize: resPageSize.value,
    total: resTotal.value,
    onChange: (p, ps) => {
      resPage.value = p
      resPageSize.value = ps
    },
  }),
)
const taskPagination = computed(() =>
  pagePagination({
    page: taskPage.value,
    pageSize: taskPageSize.value,
    total: taskTotal.value,
    onChange: (p, ps) => {
      taskPage.value = p
      taskPageSize.value = ps
    },
  }),
)
const auditPagination = computed(() =>
  pagePagination({
    page: auditPage.value,
    pageSize: auditPageSize.value,
    total: auditTotal.value,
    onChange: (p, ps) => {
      auditPage.value = p
      auditPageSize.value = ps
    },
  }),
)

function onResKeyword(value: string) {
  resKeyword.value = value
  resPage.value = 1
}
function onResStatus(value?: AssetStatus) {
  resStatus.value = value
  resPage.value = 1
}
function onTaskKeyword(value: string) {
  taskKeyword.value = value
  taskPage.value = 1
}
function onTaskStatus(value?: TraceTaskStatus) {
  taskStatus.value = value
  taskPage.value = 1
}
function onAuditKeyword(value: string) {
  auditKeyword.value = value
  auditPage.value = 1
}
function onAuditModule(value?: TraceModule) {
  auditModule.value = value
  auditPage.value = 1
}
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">通用资源与操作追溯</a-typography-title>

    <SummaryTable :items="summaryItems" />

    <a-tabs v-model:active-key="tab">
      <a-tab-pane key="resources" tab="上传资源">
        <a-card :loading="loading" title="通用上传资源（assetId = fileId）">
          <a-space wrap style="margin-bottom: 12px">
            <a-input-search
              allow-clear
              placeholder="资源ID / 文件名 / 用途 / 账号"
              style="width: 260px"
              @search="onResKeyword"
            />
            <a-select
              allow-clear
              placeholder="状态"
              style="width: 140px"
              :value="resStatus"
              :options="assetStatusOptions"
              @change="onResStatus"
            />
            <a-button :loading="busy" @click="reload()">刷新</a-button>
          </a-space>
          <a-table
            row-key="assetId"
            size="middle"
            :data-source="resources"
            :pagination="resPagination"
            :columns="resourceColumns"
          />
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="tasks" tab="异步任务">
        <a-card :loading="loading" title="异步任务（对齐 /jobs/{id}）">
          <a-space wrap style="margin-bottom: 12px">
            <a-input-search
              allow-clear
              placeholder="任务ID / 标题 / 关联资源"
              style="width: 260px"
              @search="onTaskKeyword"
            />
            <a-select
              allow-clear
              placeholder="状态"
              style="width: 140px"
              :value="taskStatus"
              :options="taskStatusOptions"
              @change="onTaskStatus"
            />
            <a-button :loading="busy" @click="reload()">刷新</a-button>
          </a-space>
          <a-table
            row-key="jobId"
            size="middle"
            :data-source="tasks"
            :pagination="taskPagination"
            :columns="taskColumns"
          />
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="audits" tab="统一审计">
        <a-card :loading="loading" title="跨模块操作追溯">
          <a-space wrap style="margin-bottom: 12px">
            <a-input-search
              allow-clear
              placeholder="目标 / 摘要 / 操作人 / 请求号"
              style="width: 280px"
              @search="onAuditKeyword"
            />
            <a-select
              allow-clear
              placeholder="模块"
              style="width: 140px"
              :value="auditModule"
              :options="moduleOptions"
              @change="onAuditModule"
            />
            <a-button :loading="busy" @click="reload()">刷新</a-button>
          </a-space>
          <a-table
            row-key="entryId"
            size="middle"
            :data-source="audits"
            :pagination="auditPagination"
            :columns="auditColumns"
          />
        </a-card>
      </a-tab-pane>
    </a-tabs>

    <a-typography-paragraph type="secondary">查看上传任务与操作审计。</a-typography-paragraph>

    <a-modal
      :title="confirmState?.title"
      :open="!!confirmState"
      ok-text="确认"
      cancel-text="取消"
      :confirm-loading="confirmBusy"
      @cancel="confirmState = null"
      @ok="confirmMutate()"
    >
      <a-space direction="vertical" style="width: 100%">
        <span>{{ confirmState?.content }}</span>
        <a-textarea
          :rows="2"
          placeholder="请填写操作原因"
          :value="confirmReason"
          @update:value="(value: string) => (confirmReason = value)"
        />
      </a-space>
    </a-modal>
  </a-space>
</template>

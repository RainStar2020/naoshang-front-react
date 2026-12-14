<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ApiError } from '../../api/client'
import {
  buildMutationRequest,
  dataRows,
  parseObject,
  record as asRecord,
  redactCredentials,
  rowIdentifier,
  runOperation,
  type DataRecord,
  type LiveModule,
  type ModuleInput,
  type ModuleOperation,
} from '../../services/real/modules'
import { actionLabel, displayText, fieldLabel } from '../../i18n/hqLabels'
import { pagePagination } from '../../utils/pagination'
import { useAuthStore } from '../../stores/auth'
import ModuleRecords from './ModuleRecords.vue'
import ModuleDataView from './ModuleDataView.vue'

const props = defineProps<{ definition: LiveModule }>()

const auth = useAuthStore()

const reads = computed(() => props.definition.operations.filter((item) => item.method === 'GET'))
const writes = computed(() => props.definition.operations.filter((item) => item.method === 'POST'))
const primary = computed(
  () =>
    reads.value.find((item) => !item.params.length && !item.path.endsWith('/catalog')) ??
    reads.value[0],
)

const selected = ref(primary.value.key)
const operation = computed(() => reads.value.find((item) => item.key === selected.value)!)

const pathInputs = reactive<Record<string, string>>({})
const queryText = ref('{}')
const query = ref<DataRecord>({})
/** 参数输入仅在点击查询时提交，避免输入半个 ID 就发请求。 */
const submittedPaths = ref<Record<string, string>>({})

const page = ref(1)
const pageSize = ref(20)
const revision = ref(0)
const busy = ref(false)
const data = ref<unknown>(null)
const error = ref('')

const detail = ref<{ title: string; data?: unknown; error?: string; busy?: boolean } | null>(null)
let detailGeneration = 0

const write = ref<ModuleOperation | null>(null)
const writeBusy = ref(false)
const writeError = ref('')
const pending = ref<ModuleInput | null>(null)
const formRef = ref()
const writeForm = reactive<Record<string, unknown>>({})

const authHeaders = computed(() => ({ Authorization: `Bearer ${auth.session!.token}` }))

const object = computed(() => asRecord(data.value))
const rows = computed(() => dataRows(data.value))
const isPage = computed(
  () => Array.isArray(object.value.items) && typeof object.value.total === 'number',
)
const groupedArrays = computed(() =>
  Object.entries(object.value).filter(([key, value]) => key !== 'items' && Array.isArray(value)),
)

const readOptions = computed(() => reads.value.map((item) => ({ value: item.key, label: item.title })))
const actionOptions = computed(() =>
  (write.value?.actions ?? []).map((action) => ({
    value: action,
    label: `${actionLabel(action)}（${action}）`,
  })),
)

/* ------------------------------- 读取 ------------------------------- */

let controller: AbortController | null = null

async function load() {
  // 上一次请求未完成时直接取消，避免快速切换视图时旧响应覆盖新结果。
  controller?.abort()
  const ctrl = new AbortController()
  controller = ctrl
  data.value = null
  error.value = ''
  const current = operation.value
  if (current.params.some((key) => !submittedPaths.value[key])) {
    busy.value = false
    return
  }
  busy.value = true
  try {
    const value = await runOperation(current, {
      path: submittedPaths.value,
      query: { ...query.value, page: page.value, pageSize: pageSize.value },
      options: { signal: ctrl.signal, headers: authHeaders.value },
    })
    if (!ctrl.signal.aborted) data.value = value
  } catch (err) {
    if (!ctrl.signal.aborted) error.value = err instanceof Error ? err.message : '请求失败'
  } finally {
    if (!ctrl.signal.aborted) busy.value = false
  }
}

watch(
  () => [
    operation.value,
    submittedPaths.value,
    query.value,
    page.value,
    pageSize.value,
    revision.value,
    authHeaders.value,
  ],
  () => void load(),
  { immediate: true },
)

onBeforeUnmount(() => controller?.abort())

function onSelectView(key: unknown) {
  selected.value = String(key)
  submittedPaths.value = {}
  page.value = 1
  query.value = {}
  queryText.value = '{}'
}

function submitQuery() {
  try {
    query.value = parseObject(queryText.value)
    submittedPaths.value = { ...pathInputs }
    page.value = 1
    error.value = ''
    revision.value += 1
  } catch (err) {
    error.value = err instanceof Error ? err.message : '查询参数格式错误'
  }
}

function refresh() {
  revision.value += 1
}

const paginationProps = computed(() =>
  pagePagination({
    page: page.value,
    pageSize: pageSize.value,
    total: Number(object.value.total),
    showTotal: (total: number) => `共 ${total} 条`,
    onChange: (next: number, size: number) => {
      page.value = size === pageSize.value ? next : 1
      pageSize.value = size
    },
  }),
)

/* ------------------------------- 详情 ------------------------------- */

async function showRow(row: DataRecord) {
  const generation = ++detailGeneration
  const endpoint = reads.value.find(
    (item) =>
      item.params.length &&
      item.params.every((key) => rowIdentifier(row, key)) &&
      !item.path.endsWith('/records') &&
      !item.path.endsWith('/team'),
  )
  if (!endpoint) {
    detail.value = { title: '记录明细', data: row }
    return
  }
  detail.value = { title: endpoint.title, busy: true }
  const route: Record<string, string> = Object.fromEntries(
    endpoint.params.map((key) => [key, rowIdentifier(row, key)]),
  )
  Object.assign(pathInputs, route)
  try {
    const value = await runOperation(endpoint, { path: route, options: { headers: authHeaders.value } })
    if (generation === detailGeneration) detail.value = { title: endpoint.title, data: value }
  } catch (err) {
    if (generation === detailGeneration) {
      detail.value = {
        title: endpoint.title,
        error: err instanceof Error ? err.message : '详情读取失败',
      }
    }
  }
}

function closeDetail() {
  detailGeneration += 1
  detail.value = null
}

/* ------------------------------- 写入 ------------------------------- */

function resetForm() {
  Object.keys(writeForm).forEach((key) => delete writeForm[key])
  formRef.value?.clearValidate?.()
}

function openWrite(item: ModuleOperation) {
  write.value = item
  writeError.value = ''
  pending.value = null
  resetForm()
  Object.assign(writeForm, {
    ...pathInputs,
    reason: '',
    idempotencyKey: crypto.randomUUID(),
    payload: '{}',
    action: item.actions[0],
    version: undefined,
  })
}

function cancelWrite() {
  if (writeBusy.value) return
  write.value = null
  pending.value = null
  resetForm()
}

function prepareWrite() {
  const target = write.value
  if (!target) return
  try {
    const body = parseObject(String(writeForm.payload ?? '{}'))
    const action = String(writeForm.action ?? '')
    if (writeForm.version !== undefined && writeForm.version !== null) body.version = writeForm.version
    const request =
      props.definition.name === 'auth'
        ? { body: { ...body, reason: String(writeForm.reason ?? '') } }
        : buildMutationRequest(
            target,
            { ...body, action },
            String(writeForm.reason ?? ''),
            String(writeForm.idempotencyKey ?? ''),
          )
    const path: Record<string, string> = Object.fromEntries(
      target.params.map((key) => [key, String(writeForm[key] ?? '').trim()]),
    )
    for (const key of target.params) if (!path[key]) throw new Error(`请填写 ${fieldLabel(key)}`)
    pending.value = { path, request, options: { headers: authHeaders.value } }
    writeError.value = ''
  } catch (err) {
    writeError.value = err instanceof Error ? err.message : '参数无效'
  }
}

async function submitWrite() {
  const target = write.value
  if (!target || !pending.value || writeBusy.value) return
  writeBusy.value = true
  writeError.value = ''
  try {
    const receipt = await runOperation(target, pending.value)
    const passwordChange = target.path === '/auth/password'
    write.value = null
    pending.value = null
    resetForm()
    revision.value += 1
    if (passwordChange) {
      // 改密后服务端撤销旧会话，清理本地 token 并回到登录页。
      sessionStorage.removeItem('naoshang:hq:token:v1')
      window.location.replace(`${window.location.pathname}${window.location.search}#/login`)
      window.location.reload()
      return
    }
    detail.value = { title: '操作完成 · 服务端回执', data: receipt }
  } catch (err) {
    pending.value = null
    writeError.value =
      err instanceof ApiError && err.code === 40901
        ? `${err.message}；服务端当前版本 ${err.currentVersion ?? '未知'}，请重新读取详情后提交。`
        : err instanceof Error
          ? err.message
          : '提交失败'
    // 请求号保持不变，网络故障后重试可命中后端幂等。
  } finally {
    writeBusy.value = false
  }
}

/* ------------------------------- 其他 ------------------------------- */

function shortTitle(title: string) {
  return title.split('：')[0].split('（')[0]
}

function text(value: unknown, field?: string) {
  return displayText(value, field)
}

function emptyHint() {
  if (operation.value.params.length && !Object.keys(submittedPaths.value).length) {
    return '请填写目标 ID 后查询'
  }
  return error.value ? '请求失败，请重试' : '正在读取'
}

function downloadCsv() {
  const csv = String(object.value.csv)
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = String(object.value.fileName || 'payments.csv')
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const confirmPayload = computed(() =>
  redactCredentials({ ...pending.value?.path, ...pending.value?.request?.body }),
)
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-space wrap style="justify-content: space-between; width: 100%">
      <div>
        <a-typography-title :level="3" style="margin: 0">{{ definition.title }}</a-typography-title>
      </div>
      <a-space wrap>
        <a-button :loading="busy" @click="refresh">刷新</a-button>
        <a-button v-for="item in writes" :key="item.key" @click="openWrite(item)">
          {{ shortTitle(item.title) }}
        </a-button>
      </a-space>
    </a-space>

    <a-card size="small">
      <a-space direction="vertical" style="width: 100%">
        <a-space wrap>
          <a-select
            aria-label="业务视图"
            style="min-width: 290px; max-width: 100%"
            :value="selected"
            :options="readOptions"
            @change="onSelectView"
          />
          <a-input
            v-for="key in operation.params"
            :key="key"
            :aria-label="key"
            :placeholder="fieldLabel(key)"
            :value="pathInputs[key] || ''"
            style="width: 210px"
            @change="(event: Event) => (pathInputs[key] = (event.target as HTMLInputElement).value)"
          />
          <a-button type="primary" @click="submitQuery">查询</a-button>
        </a-space>
        <a-collapse size="small">
          <a-collapse-panel key="query" header="查询条件">
            <a-typography-paragraph type="secondary">
              使用后端支持的筛选字段填写 JSON 对象，例如账号列表支持 keyword、frozen、tier；页码由下方分页管理。
            </a-typography-paragraph>
            <a-textarea aria-label="查询参数" :rows="3" v-model:value="queryText" />
          </a-collapse-panel>
        </a-collapse>
      </a-space>
    </a-card>

    <a-alert v-if="error" type="error" show-icon :message="error">
      <template #action>
        <a-button @click="refresh">重试</a-button>
      </template>
    </a-alert>

    <a-spin :spinning="busy">
      <a-card :title="operation.title" size="small">
        <template #extra>
          <a-tag v-if="isPage">共 {{ String(object.total) }} 条</a-tag>
        </template>

        <a-empty
          v-if="data === null"
          :description="emptyHint()"
        />

        <template v-else-if="isPage || Array.isArray(data)">
          <ModuleRecords :rows="rows" :on-select="(row) => void showRow(row)" />
          <a-typography-paragraph v-if="!rows.length" type="secondary">
            后端当前未返回记录；这不代表接口异常。
          </a-typography-paragraph>
          <a-pagination
            v-if="isPage"
            v-bind="paginationProps"
            style="margin-top: 16px"
          />
          <a-collapse v-if="object.summary !== undefined" size="small" style="margin-top: 16px">
            <a-collapse-panel key="summary" header="汇总">
              <ModuleDataView :value="object.summary" />
            </a-collapse-panel>
          </a-collapse>
        </template>

        <a-space v-else-if="groupedArrays.length" direction="vertical" style="width: 100%">
          <a-card v-for="[key, value] in groupedArrays" :key="key" size="small" :title="`${fieldLabel(key)}（${(value as unknown[]).length}）`">
            <ModuleRecords
              v-if="(value as unknown[]).some((item) => typeof item === 'object' && item !== null)"
              :rows="dataRows(value)"
              :on-select="(row) => void showRow(row)"
            />
            <ModuleDataView v-else :value="value" />
          </a-card>
          <ModuleDataView
            :value="Object.fromEntries(Object.entries(object).filter(([, value]) => !Array.isArray(value)))"
          />
        </a-space>

        <ModuleDataView v-else :value="data" />

        <a-button v-if="typeof object.csv === 'string'" style="margin-top: 16px" @click="downloadCsv">
          下载 CSV
        </a-button>
      </a-card>
    </a-spin>

    <a-drawer :title="detail?.title" :width="800" :open="!!detail" @close="closeDetail">
      <a-spin v-if="detail?.busy" />
      <a-alert v-else-if="detail?.error" type="error" :message="detail.error" />
      <ModuleDataView v-else :value="detail?.data" />
    </a-drawer>

    <a-modal
      :title="write?.title"
      :open="!!write"
      :width="720"
      :footer="null"
      :mask-closable="false"
      :closable="!writeBusy"
      @cancel="cancelWrite"
    >
      <a-alert v-if="writeError" type="error" show-icon :message="writeError" style="margin-bottom: 16px" />
      <a-form
        ref="formRef"
        layout="vertical"
        :model="writeForm"
        :disabled="writeBusy"
        @finish="prepareWrite"
      >
        <a-form-item
          v-for="key in write?.params ?? []"
          :key="key"
          :name="key"
          :label="fieldLabel(key)"
          :rules="[{ required: true, whitespace: true }]"
        >
          <a-input v-model:value="writeForm[key]" />
        </a-form-item>

        <template v-if="definition.name !== 'auth'">
          <a-form-item name="action" label="操作类型" :rules="[{ required: true, whitespace: true }]">
            <a-select
              v-if="write?.actions.length"
              v-model:value="writeForm.action"
              :options="actionOptions"
            />
            <a-input
              v-else
              v-model:value="writeForm.action"
              placeholder="文档未单独定义此端点的操作类型，请按后端约定填写"
            />
          </a-form-item>
          <a-form-item name="version" label="当前资源版本（请以详情返回为准）">
            <a-input-number v-model:value="writeForm.version" :min="1" :precision="0" style="width: 100%" />
          </a-form-item>
        </template>

        <a-form-item
          name="payload"
          label="业务参数（JSON 对象）"
          extra="填写该操作所需字段；金额单位为元。操作类型、原因、版本及请求号由表单统一附加，不发送旧演示页面的字段。"
          :rules="[{ required: true }]"
        >
          <a-textarea v-model:value="writeForm.payload" :rows="7" :spellcheck="false" />
        </a-form-item>

        <a-form-item
          name="reason"
          label="操作原因"
          :rules="[
            { required: true, whitespace: true, message: '请填写操作原因' },
            { max: 200, message: '操作原因不能超过200字' },
          ]"
        >
          <a-textarea
            v-model:value="writeForm.reason"
            :rows="2"
            :maxlength="200"
            show-count
            placeholder="请填写操作原因"
          />
        </a-form-item>

        <a-form-item
          v-if="definition.name !== 'auth'"
          name="idempotencyKey"
          label="幂等请求号（失败重试保持原值）"
          :rules="[{ required: true, whitespace: true }]"
        >
          <a-input v-model:value="writeForm.idempotencyKey" />
        </a-form-item>

        <a-button type="primary" html-type="submit" block>核对并提交</a-button>
      </a-form>
    </a-modal>

    <a-modal
      title="确认执行真实后台操作"
      :open="!!pending"
      :confirm-loading="writeBusy"
      ok-text="确认提交"
      cancel-text="取消"
      :closable="!writeBusy"
      :mask-closable="false"
      :cancel-button-props="{ disabled: writeBusy }"
      @cancel="pending = null"
      @ok="submitWrite"
    >
      <a-typography-paragraph>{{ write?.title }}</a-typography-paragraph>
      <ModuleDataView :value="confirmPayload" />
    </a-modal>
  </a-space>
</template>

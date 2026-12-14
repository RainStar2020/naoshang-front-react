<script setup lang="ts">
import { computed, h, reactive, ref, watch } from 'vue'
import { Button, Space, Tag, Typography, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { supportService } from '../../services/support'
import {
  SupportError,
  type AgreementStatus,
  type AgreementType,
  type FeedbackStatus,
  type LegalAgreement,
  type SupportCatalog,
  type SupportFeedbackItem,
  type SupportMutation,
} from '../../types/support'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import ContentPreview from '../../components/hq/ContentPreview.vue'
import { pagePagination } from '../../utils/pagination'

const statusLabel: Record<AgreementStatus, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  OFFLINE: '已下线',
}
const statusColor: Record<AgreementStatus, string> = {
  DRAFT: 'default',
  PUBLISHED: 'success',
  OFFLINE: 'warning',
}
const typeLabel: Record<AgreementType, string> = {
  user: '用户协议',
  privacy: '隐私政策',
}
const feedbackLabel: Record<FeedbackStatus, string> = {
  OPEN: '待处理',
  HANDLED: '已处理',
}

function formatTime(iso: string | null) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
  } catch {
    return iso
  }
}

const auth = useAuthStore()
const token = computed(() => auth.session?.token ?? '')
const canManage = computed(() => hasPermission(auth.session?.account ?? null, 'support:manage'))

const tab = ref('agreements')
const catalog = ref<SupportCatalog | null>(null)
const feedback = ref<SupportFeedbackItem[]>([])
const fbTotal = ref(0)
const fbPage = ref(1)
const fbPageSize = ref(20)
const fbKeyword = ref('')
const fbStatus = ref<FeedbackStatus>('OPEN')
const loading = ref(false)
const busy = ref(false)

const editOpen = ref(false)
const editing = ref<LegalAgreement | null>(null)
const preview = ref<LegalAgreement | null>(null)
const configOpen = ref(false)
const handleOpen = ref(false)
const handleTarget = ref<SupportFeedbackItem | null>(null)

const agreeFormRef = ref()
const configFormRef = ref()
const handleFormRef = ref()

const agreeForm = reactive({ title: '', docVersion: '', bodyText: '', reason: '' })
const configForm = reactive({
  phone: '',
  description: '',
  feedbackMaxImages: 0,
  reason: '',
})
const handleForm = reactive({ handleNote: '', reason: '' })

const agreeRules = {
  title: [{ required: true, message: '请填写标题' }],
  docVersion: [{ required: true, message: '请填写文案版本' }],
  bodyText: [{ required: true, message: '请填写正文' }],
  reason: [
    { required: true, whitespace: true, message: '请填写操作原因' },
    { max: 200, message: '操作原因不能超过200字' },
  ],
}
const configRules = {
  description: [{ required: true, message: '请填写说明' }],
  feedbackMaxImages: [{ required: true, message: '请填写上限' }],
  reason: [
    { required: true, whitespace: true, message: '请填写操作原因' },
    { max: 200, message: '操作原因不能超过200字' },
  ],
}
const handleRules = {
  handleNote: [{ required: true, message: '请填写处理说明' }],
  reason: [
    { required: true, whitespace: true, message: '请填写操作原因' },
    { max: 200, message: '操作原因不能超过200字' },
  ],
}

const confirmState = ref<{ title: string; content: string; okText: string; input: SupportMutation } | null>(null)
const confirmReason = ref('')
const confirmBusy = ref(false)

async function reload() {
  if (!token.value) return
  loading.value = true
  try {
    const [cat, list] = await Promise.all([
      supportService.catalog(token.value),
      supportService.feedbackList(token.value, {
        page: fbPage.value,
        pageSize: fbPageSize.value,
        keyword: fbKeyword.value || undefined,
        status: fbStatus.value,
      }),
    ])
    catalog.value = cat
    feedback.value = list.items
    fbTotal.value = list.total
  } catch (err) {
    message.error(err instanceof SupportError ? err.message : '加载失败')
  } finally {
    loading.value = false
  }
}

watch(
  () => [token.value, fbPage.value, fbPageSize.value, fbKeyword.value, fbStatus.value],
  () => {
    void reload()
  },
  { immediate: true },
)

function runMutate(input: SupportMutation, title: string, content: string, okText = '确认') {
  if (!canManage.value) {
    message.error('没有协议与客服管理权限')
    return
  }
  confirmReason.value = ''
  confirmState.value = { title, content, okText, input }
}

async function confirmOk() {
  const state = confirmState.value
  if (!state) return
  const reason = confirmReason.value.trim()
  if (!reason) {
    message.error('请填写操作原因')
    return
  }
  confirmBusy.value = true
  busy.value = true
  try {
    const result = await supportService.mutate(token.value, { ...state.input, reason } as SupportMutation)
    message.success(result.message)
    editOpen.value = false
    configOpen.value = false
    handleOpen.value = false
    confirmState.value = null
    await reload()
  } catch (err) {
    message.error(err instanceof SupportError ? err.message : '操作失败')
  } finally {
    confirmBusy.value = false
    busy.value = false
  }
}

function openEdit(row: LegalAgreement) {
  editing.value = row
  Object.assign(agreeForm, {
    title: row.title,
    docVersion: row.docVersion,
    bodyText: row.bodyText,
    reason: '',
  })
  editOpen.value = true
}

function openConfig() {
  if (!catalog.value) return
  Object.assign(configForm, {
    phone: catalog.value.supportConfig.phone,
    description: catalog.value.supportConfig.description,
    feedbackMaxImages: catalog.value.supportConfig.feedbackMaxImages,
    reason: '',
  })
  configOpen.value = true
}

function openHandle(row: SupportFeedbackItem) {
  handleTarget.value = row
  Object.assign(handleForm, { handleNote: '', reason: '' })
  handleOpen.value = true
}

async function submitAgreement() {
  try {
    await agreeFormRef.value?.validate()
  } catch {
    return
  }
  const row = editing.value
  if (!row) return
  runMutate(
    {
      action: 'save-agreement',
      agreementId: row.agreementId,
      version: row.version,
      reason: agreeForm.reason,
      idempotencyKey: crypto.randomUUID(),
      title: agreeForm.title,
      docVersion: agreeForm.docVersion,
      bodyText: agreeForm.bodyText,
    },
    '保存协议',
    '将写入标题、文案版本与正文（纯文本转段落节点）。请确认原因已填写。',
    '保存',
  )
}

async function submitConfig() {
  try {
    await configFormRef.value?.validate()
  } catch {
    return
  }
  const cat = catalog.value
  if (!cat) return
  runMutate(
    {
      action: 'save-support-config',
      version: cat.supportConfig.version,
      reason: configForm.reason,
      idempotencyKey: crypto.randomUUID(),
      phone: configForm.phone ?? '',
      description: configForm.description,
      feedbackMaxImages: Number(configForm.feedbackMaxImages),
    },
    '保存客服配置',
    '仅更新入口电话与说明，不会开通在线客服台。',
    '保存',
  )
}

async function submitHandle() {
  try {
    await handleFormRef.value?.validate()
  } catch {
    return
  }
  const row = handleTarget.value
  if (!row) return
  runMutate(
    {
      action: 'mark-feedback-handled',
      feedbackId: row.feedbackId,
      version: row.version,
      reason: handleForm.reason,
      idempotencyKey: crypto.randomUUID(),
      handleNote: handleForm.handleNote,
    },
    '标记反馈已处理',
    '此操作不是客服工单系统结案，仅总部查阅标记。',
    '标记完成',
  )
}

function publishAgreement(row: LegalAgreement) {
  runMutate(
    {
      action: 'publish-agreement',
      agreementId: row.agreementId,
      version: row.version,
      reason: '',
      idempotencyKey: crypto.randomUUID(),
    },
    '发布协议',
    `将发布「${row.title}」，同类型已发布版本会自动下线。`,
    '确认发布',
  )
}

function offlineAgreement(row: LegalAgreement) {
  runMutate(
    {
      action: 'offline-agreement',
      agreementId: row.agreementId,
      version: row.version,
      reason: '',
      idempotencyKey: crypto.randomUUID(),
    },
    '下线协议',
    '下线后小程序应展示「内容暂未发布」。',
    '确认下线',
  )
}

const summaryItems = computed(() => [
  { key: 'agreements', label: '协议条数', value: catalog.value?.agreements.length ?? 0 },
  { key: 'open', label: '待处理反馈', value: catalog.value?.feedbackSummary.open ?? 0 },
  { key: 'handled', label: '已处理反馈', value: catalog.value?.feedbackSummary.handled ?? 0 },
  {
    key: 'feedbackMaxImages',
    label: '反馈图片上限',
    value: catalog.value?.supportConfig.feedbackMaxImages ?? '—',
  },
])

const fbPagination = computed(() =>
  pagePagination({
    page: fbPage.value,
    pageSize: fbPageSize.value,
    total: fbTotal.value,
    onChange: (p: number, ps: number) => {
      fbPage.value = p
      fbPageSize.value = ps
    },
  }),
)

const agreementColumns: TableColumnsType = [
  {
    title: '类型',
    dataIndex: 'type',
    customRender: ({ text }: { text: AgreementType }) => typeLabel[text],
  },
  { title: '标题', dataIndex: 'title' },
  { title: '文案版本', dataIndex: 'docVersion' },
  {
    title: '状态',
    dataIndex: 'status',
    customRender: ({ text }: { text: AgreementStatus }) =>
      h(Tag, { color: statusColor[text] }, () => statusLabel[text]),
  },
  {
    title: '发布时间',
    dataIndex: 'publishedAt',
    customRender: ({ text }: { text: string | null }) => formatTime(text),
  },
  {
    title: '操作',
    key: 'ops',
    customRender: ({ record }: { record: LegalAgreement }) => {
      const allowed = record.allowedActions ?? []
      const buttons = [
        h(Button, { size: 'small', onClick: () => (preview.value = record) }, () => '预览'),
      ]
      if (canManage.value && allowed.includes('save-agreement')) {
        buttons.push(h(Button, { size: 'small', onClick: () => openEdit(record) }, () => '编辑'))
      }
      if (canManage.value && allowed.includes('publish-agreement')) {
        buttons.push(
          h(
            Button,
            { size: 'small', type: 'primary', onClick: () => publishAgreement(record) },
            () => '发布',
          ),
        )
      }
      if (canManage.value && allowed.includes('offline-agreement')) {
        buttons.push(
          h(Button, { size: 'small', danger: true, onClick: () => offlineAgreement(record) }, () => '下线'),
        )
      }
      return h(Space, { wrap: true }, () => buttons)
    },
  },
]

const feedbackColumns: TableColumnsType = [
  { title: '反馈ID', dataIndex: 'feedbackId', width: 140 },
  {
    title: '账号',
    key: 'account',
    customRender: ({ record }: { record: SupportFeedbackItem }) =>
      h('div', null, [
        h('div', null, record.accountName),
        h(Typography.Text, { type: 'secondary' }, () => record.phone),
      ]),
  },
  { title: '内容', dataIndex: 'content', ellipsis: true },
  { title: '图片数', dataIndex: 'imageCount', width: 80 },
  {
    title: '状态',
    dataIndex: 'status',
    width: 100,
    customRender: ({ text }: { text: FeedbackStatus }) =>
      h(Tag, { color: text === 'OPEN' ? 'processing' : 'success' }, () => feedbackLabel[text]),
  },
  {
    title: '提交时间',
    dataIndex: 'createdAt',
    width: 170,
    customRender: ({ text }: { text: string }) => formatTime(text),
  },
  {
    title: '操作',
    key: 'ops',
    width: 120,
    customRender: ({ record }: { record: SupportFeedbackItem }) =>
      canManage.value && (record.allowedActions ?? []).includes('mark-feedback-handled')
        ? h(
            Button,
            { size: 'small', type: 'primary', onClick: () => openHandle(record) },
            () => '标记处理',
          )
        : h(Typography.Text, { type: 'secondary' }, () => record.handleNote || '—'),
  },
]

function onFbKeyword(value: string) {
  fbKeyword.value = value
  fbPage.value = 1
}
function onFbStatus(value?: FeedbackStatus) {
  fbStatus.value = value as FeedbackStatus
  fbPage.value = 1
}
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">协议与客服预留</a-typography-title>

    <SummaryTable :items="summaryItems" />

    <a-tabs v-model:active-key="tab">
      <a-tab-pane key="agreements" tab="协议版本">
        <a-card :loading="loading" title="用户协议 / 隐私政策">
          <template #extra>
            <a-typography-text type="secondary">
              对齐小程序 settings/agreement?type=user|privacy
            </a-typography-text>
          </template>
          <a-table
            row-key="agreementId"
            size="middle"
            :data-source="catalog?.agreements ?? []"
            :pagination="false"
            :columns="agreementColumns"
          />
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="config" tab="客服入口配置">
        <a-card :loading="loading" title="联系客服入口（预留）">
          <template #extra>
            <a-button v-if="canManage" type="primary" @click="openConfig()">编辑配置</a-button>
          </template>
          <a-descriptions v-if="catalog" :column="1" bordered size="small">
            <a-descriptions-item label="客服电话">
              {{ catalog.supportConfig.phone || '（未配置，小程序可能仅引导反馈）' }}
            </a-descriptions-item>
            <a-descriptions-item label="说明文案">
              {{ catalog.supportConfig.description }}
            </a-descriptions-item>
            <a-descriptions-item label="反馈图片上限">
              {{ catalog.supportConfig.feedbackMaxImages }}
            </a-descriptions-item>
            <a-descriptions-item label="完整客服">
              <a-tag color="orange">未实现（fullCustomerServicePending）</a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="更新时间">
              {{ formatTime(catalog.supportConfig.updatedAt) }}
            </a-descriptions-item>
          </a-descriptions>
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="feedback" tab="意见反馈">
        <a-card :loading="loading" title="意见反馈查阅（非工单系统）">
          <a-space wrap style="margin-bottom: 12px">
            <a-input-search
              allow-clear
              placeholder="关键词 / 手机 / 反馈ID"
              style="width: 240px"
              @search="onFbKeyword"
            />
            <a-select
              allow-clear
              placeholder="状态"
              style="width: 140px"
              :value="fbStatus"
              :options="[
                { value: 'OPEN', label: '待处理' },
                { value: 'HANDLED', label: '已处理' },
              ]"
              @change="onFbStatus"
            />
            <a-button @click="reload()">刷新</a-button>
          </a-space>
          <a-table
            row-key="feedbackId"
            size="middle"
            :data-source="feedback"
            :pagination="fbPagination"
            :columns="feedbackColumns"
          />
        </a-card>
      </a-tab-pane>
    </a-tabs>

    <a-modal
      :open="!!preview"
      :title="preview ? `预览 · ${preview.title}` : '预览'"
      :footer="null"
      :width="720"
      @cancel="preview = null"
    >
      <a-space v-if="preview" direction="vertical" style="width: 100%">
        <a-tag :color="statusColor[preview.status]">{{ statusLabel[preview.status] }}</a-tag>
        <a-typography-text type="secondary">文案版本 {{ preview.docVersion }}</a-typography-text>
        <ContentPreview :value="preview.content" />
      </a-space>
    </a-modal>

    <a-modal
      :open="editOpen"
      :title="editing ? `编辑协议 · ${typeLabel[editing.type]}` : '编辑协议'"
      :confirm-loading="busy"
      ok-text="保存"
      :width="720"
      destroy-on-close
      @cancel="editOpen = false"
      @ok="submitAgreement()"
    >
      <a-form ref="agreeFormRef" layout="vertical" :model="agreeForm" :rules="agreeRules">
        <a-form-item name="title" label="标题">
          <a-input v-model:value="agreeForm.title" :maxlength="80" />
        </a-form-item>
        <a-form-item name="docVersion" label="协议文案版本">
          <a-input v-model:value="agreeForm.docVersion" :maxlength="40" placeholder="如 2026.10.28" />
        </a-form-item>
        <a-form-item name="bodyText" label="正文（纯文本，按空行分段）">
          <a-textarea v-model:value="agreeForm.bodyText" :rows="10" />
        </a-form-item>
        <a-form-item name="reason" label="备注">
          <a-textarea v-model:value="agreeForm.reason" :rows="2" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      :open="configOpen"
      title="编辑客服入口配置"
      :confirm-loading="busy"
      ok-text="保存"
      destroy-on-close
      @cancel="configOpen = false"
      @ok="submitConfig()"
    >
      <a-form ref="configFormRef" layout="vertical" :model="configForm" :rules="configRules">
        <a-form-item name="phone" label="客服电话（可留空；填写时用数字）">
          <a-input v-model:value="configForm.phone" :maxlength="20" placeholder="如 4008001234" />
        </a-form-item>
        <a-form-item name="description" label="说明文案">
          <a-textarea v-model:value="configForm.description" :rows="3" />
        </a-form-item>
        <a-form-item name="feedbackMaxImages" label="意见反馈图片上限（0–9）">
          <a-input-number
            v-model:value="configForm.feedbackMaxImages"
            :min="0"
            :max="9"
            style="width: 100%"
          />
        </a-form-item>
        <a-form-item name="reason" label="备注">
          <a-textarea v-model:value="configForm.reason" :rows="2" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      :open="handleOpen"
      :title="handleTarget ? `标记处理 · ${handleTarget.feedbackId}` : '标记处理'"
      :confirm-loading="busy"
      ok-text="标记完成"
      destroy-on-close
      @cancel="handleOpen = false"
      @ok="submitHandle()"
    >
      <a-alert
        v-if="handleTarget"
        style="margin-bottom: 12px"
        type="info"
        :message="`${handleTarget.accountName} ${handleTarget.phone}`"
        :description="handleTarget.content"
      />
      <a-form ref="handleFormRef" layout="vertical" :model="handleForm" :rules="handleRules">
        <a-form-item name="handleNote" label="处理说明">
          <a-textarea v-model:value="handleForm.handleNote" :rows="3" />
        </a-form-item>
        <a-form-item name="reason" label="备注">
          <a-textarea v-model:value="handleForm.reason" :rows="2" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      :title="confirmState?.title"
      :open="!!confirmState"
      :ok-text="confirmState?.okText || '确认'"
      cancel-text="取消"
      :confirm-loading="confirmBusy"
      @cancel="confirmState = null"
      @ok="confirmOk()"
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

    <a-typography-paragraph type="secondary">
      维护用户/隐私协议，配置联系客服入口，并处理意见反馈。
    </a-typography-paragraph>
  </a-space>
</template>

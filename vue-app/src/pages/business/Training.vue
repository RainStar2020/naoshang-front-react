<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Button, Space, Tag, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { trainingService } from '../../services/training'
import {
  TrainingError,
  type FeedbackKind,
  type FeedbackStatus,
  type LessonBucket,
  type LessonConsumeRecord,
  type TrainingFeedback,
  type TrainingMemberBalance,
  type TrainingMemberDetail,
  type TrainingMutation,
} from '../../types/training'
import HqDataSourceAlert from '../../components/hq/HqDataSourceAlert.vue'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'

const kindLabel: Record<FeedbackKind, string> = { training: '陪练', 'self-study': '智习', camp: '集训' }
const bucketLabel: Record<LessonBucket, string> = { training: '陪练课时', special: '专项课时' }

// 确认弹窗只展示用户可理解的操作说明，不暴露 action、请求号等内部字段
function trainingPendingConfirmText(pending: TrainingMutation): string {
  switch (pending.action) {
    case 'proxy-feedback':
      return '提交训练反馈'
    case 'consume-lessons':
      return '登记消课'
    case 'withdraw-feedback':
      return '撤回训练反馈'
    default:
      return '确认提交该操作'
  }
}

const auth = useAuthStore()
const token = computed(() => auth.session!.token)
const canFeedback = computed(() => hasPermission(auth.session!.account, 'training:feedback'))
const canConsume = computed(() => hasPermission(auth.session!.account, 'training:consume'))

const tab = ref('balances')
const stores = ref<{ storeId: string; name: string }[]>([])
const balanceKeyword = ref('')
const balanceStoreId = ref<string>()
const balancePage = ref(1)
const balancePageSize = ref(20)
const balances = ref<TrainingMemberBalance[]>([])
const balanceTotal = ref(0)
const balanceSummary = ref({ members: 0, trainingRemaining: 0, specialRemaining: 0, lowBalance: 0 })

const fbKeyword = ref('')
const fbKind = ref<FeedbackKind>()
const fbStatus = ref<FeedbackStatus>()
const fbPage = ref(1)
const fbPageSize = ref(20)
const feedbackRows = ref<TrainingFeedback[]>([])
const fbTotal = ref(0)
const fbSummary = ref({ feedback: 0, published: 0, withdrawn: 0, hqProxy: 0 })

const detail = ref<TrainingMemberDetail | null>(null)
const fbDetail = ref<TrainingFeedback | null>(null)

const proxyOpen = ref(false)
const proxyMemberId = ref<string>()
const proxyKind = ref<FeedbackKind>('training')
const proxyTitle = ref('')
const proxyBody = ref('')

const consumeTarget = ref<TrainingMemberBalance | null>(null)
const consumeBucket = ref<LessonBucket>('training')
const consumeQty = ref(1)

const withdrawTarget = ref<TrainingFeedback | null>(null)
const reason = ref('')
const pending = ref<TrainingMutation | null>(null)
const busy = ref(false)
const blocked = ref(false)
const submitError = ref('')
const loading = ref(false)

async function loadCatalog() {
  const catalog = await trainingService.catalog(token.value)
  stores.value = catalog.stores
}

async function loadBalances() {
  loading.value = true
  try {
    const list = await trainingService.balances(token.value, {
      page: balancePage.value,
      pageSize: balancePageSize.value,
      keyword: balanceKeyword.value || undefined,
      storeId: balanceStoreId.value,
    })
    balances.value = list.items
    balanceTotal.value = list.total
    balanceSummary.value = list.summary
  } catch (error) {
    message.error(error instanceof TrainingError ? error.message : '加载课时失败')
  } finally {
    loading.value = false
  }
}

async function loadFeedback() {
  loading.value = true
  try {
    const list = await trainingService.feedbackList(token.value, {
      page: fbPage.value,
      pageSize: fbPageSize.value,
      keyword: fbKeyword.value || undefined,
      kind: fbKind.value,
      status: fbStatus.value,
    })
    feedbackRows.value = list.items
    fbTotal.value = list.total
    fbSummary.value = list.summary
  } catch (error) {
    message.error(error instanceof TrainingError ? error.message : '加载反馈失败')
  } finally {
    loading.value = false
  }
}

void loadCatalog()

watch(
  [tab, balancePage, balancePageSize, balanceKeyword, balanceStoreId],
  () => {
    if (tab.value === 'balances') void loadBalances()
  },
  { immediate: true },
)

watch(
  [tab, fbPage, fbPageSize, fbKeyword, fbKind, fbStatus],
  () => {
    if (tab.value === 'feedback') void loadFeedback()
  },
  { immediate: true },
)

async function openMember(memberId: string) {
  try {
    detail.value = await trainingService.memberDetail(token.value, memberId)
  } catch (error) {
    message.error(error instanceof TrainingError ? error.message : '加载学员课时详情失败')
  }
}

async function openFeedback(feedbackId: string) {
  try {
    fbDetail.value = await trainingService.feedbackDetail(token.value, feedbackId)
  } catch (error) {
    message.error(error instanceof TrainingError ? error.message : '加载反馈详情失败')
  }
}

function closeEditors() {
  if (busy.value) return
  proxyOpen.value = false
  consumeTarget.value = null
  withdrawTarget.value = null
  pending.value = null
  reason.value = ''
  submitError.value = ''
  blocked.value = false
}

function prepareProxy() {
  if (!proxyMemberId.value || !proxyTitle.value.trim() || !proxyBody.value.trim()) {
    message.warning('请填写学员、标题与正文')
    return
  }
  if (!reason.value.trim()) {
    submitError.value = '请填写操作原因'
    return
  }
  pending.value = {
    action: 'proxy-feedback',
    memberId: proxyMemberId.value,
    kind: proxyKind.value,
    title: proxyTitle.value.trim(),
    body: proxyBody.value.trim(),
    reason: reason.value.trim(),
    idempotencyKey: crypto.randomUUID(),
  }
  submitError.value = ''
  blocked.value = false
}

function prepareConsume() {
  if (!consumeTarget.value || !Number.isInteger(consumeQty.value) || consumeQty.value < 1) {
    message.warning('请填写核销数量')
    return
  }
  if (!reason.value.trim()) {
    submitError.value = '请填写操作原因'
    return
  }
  pending.value = {
    action: 'consume-lessons',
    memberId: consumeTarget.value.memberId,
    bucket: consumeBucket.value,
    quantity: consumeQty.value,
    version: consumeTarget.value.version,
    reason: reason.value.trim(),
    idempotencyKey: crypto.randomUUID(),
  }
  submitError.value = ''
  blocked.value = false
}

function prepareWithdraw() {
  if (!withdrawTarget.value) {
    message.warning('请选择撤回目标')
    return
  }
  if (!reason.value.trim()) {
    submitError.value = '请填写操作原因'
    return
  }
  pending.value = {
    action: 'withdraw-feedback',
    feedbackId: withdrawTarget.value.feedbackId,
    version: withdrawTarget.value.version,
    reason: reason.value.trim(),
    idempotencyKey: crypto.randomUUID(),
  }
  submitError.value = ''
  blocked.value = false
}

async function submit() {
  if (!pending.value || busy.value || blocked.value) return
  busy.value = true
  submitError.value = ''
  try {
    await trainingService.mutate(token.value, pending.value)
    message.success('操作已记录')
    closeEditors()
    await Promise.all([loadBalances(), loadFeedback()])
    if (detail.value) await openMember(detail.value.balance.memberId)
    if (fbDetail.value && pending.value?.action === 'withdraw-feedback') await openFeedback(fbDetail.value.feedbackId)
  } catch (error) {
    const err = error instanceof TrainingError ? error : null
    submitError.value = err?.message ?? '提交失败'
    if (err && (err.code === 'VERSION_CONFLICT' || err.code === 'IDEMPOTENCY_CONFLICT' || err.code === 'INVALID_STATE')) {
      blocked.value = true
    }
  } finally {
    busy.value = false
  }
}

const memberOptions = computed(() =>
  balances.value.map((row) => ({ value: row.memberId, label: `${row.memberName}（${row.displayId}）` })),
)
const kindOptions = Object.entries(kindLabel).map(([value, label]) => ({ value, label }))
const bucketOptions = Object.entries(bucketLabel).map(([value, label]) => ({ value, label }))
const storeOptions = computed(() => stores.value.map((row) => ({ value: row.storeId, label: row.name })))
const remainingForConsume = computed(() => {
  const target = consumeTarget.value
  if (!target) return 0
  return consumeBucket.value === 'training' ? target.trainingRemaining : target.specialRemaining
})

const balanceItems = computed(() => [
  { key: 'members', label: '学员', value: balanceSummary.value.members },
  { key: 'trainingRemaining', label: '陪练剩余合计', value: balanceSummary.value.trainingRemaining },
  { key: 'specialRemaining', label: '专项剩余合计', value: balanceSummary.value.specialRemaining },
  { key: 'lowBalance', label: '低余额（≤2）', value: balanceSummary.value.lowBalance },
])

const feedbackItems = computed(() => [
  { key: 'feedback', label: '反馈', value: fbSummary.value.feedback },
  { key: 'published', label: '已发布', value: fbSummary.value.published },
  { key: 'withdrawn', label: '已撤回', value: fbSummary.value.withdrawn },
  { key: 'hqProxy', label: '总部代写', value: fbSummary.value.hqProxy },
])

const balanceColumns = computed<TableColumnsType>(() => [
  { title: '学员', dataIndex: 'memberName' },
  { title: '编号', dataIndex: 'displayId', width: 120 },
  { title: '门店', dataIndex: 'storeName', customRender: ({ text }: { text: string | null }) => text || '—' },
  { title: '陪练已用', dataIndex: 'trainingUsed', width: 90 },
  { title: '陪练总量', dataIndex: 'trainingTotal', width: 90 },
  { title: '陪练剩余', dataIndex: 'trainingRemaining', width: 90 },
  { title: '专项已用', dataIndex: 'specialUsed', width: 90 },
  { title: '专项总量', dataIndex: 'specialTotal', width: 90 },
  { title: '专项剩余', dataIndex: 'specialRemaining', width: 90 },
  { title: '版本', dataIndex: 'version', width: 70 },
  {
    title: '操作',
    key: 'op',
    customRender: ({ record }: { record: TrainingMemberBalance }) =>
      h(Space, { wrap: true, size: 0 }, () => [
        h(Button, { type: 'link', size: 'small', onClick: () => void openMember(record.memberId) }, () => '详情'),
        canConsume.value
          ? h(
              Button,
              {
                type: 'link',
                size: 'small',
                onClick: () => {
                  consumeTarget.value = record
                  consumeBucket.value = 'training'
                  consumeQty.value = 1
                  reason.value = ''
                  pending.value = null
                  submitError.value = ''
                  blocked.value = false
                },
              },
              () => '核销',
            )
          : null,
      ]),
  },
])

const feedbackColumns = computed<TableColumnsType>(() => [
  { title: '标题', dataIndex: 'title' },
  {
    title: '学员',
    key: 'm',
    customRender: ({ record }: { record: TrainingFeedback }) => `${record.memberName}（${record.displayId}）`,
  },
  { title: '类型', dataIndex: 'kind', customRender: ({ text }: { text: FeedbackKind }) => kindLabel[text] },
  {
    title: '来源',
    key: 'o',
    customRender: ({ record }: { record: TrainingFeedback }) =>
      h(Tag, { color: record.origin === 'hq-proxy' ? 'blue' : 'default' }, () =>
        record.origin === 'hq-proxy' ? '总部代写' : '门店/健脑官',
      ),
  },
  {
    title: '状态',
    dataIndex: 'status',
    customRender: ({ text }: { text: FeedbackStatus }) =>
      h(Tag, { color: text === 'PUBLISHED' ? 'green' : 'default' }, () => (text === 'PUBLISHED' ? '已发布' : '已撤回')),
  },
  { title: '作者', dataIndex: 'coachName' },
  {
    title: '操作',
    key: 'op',
    customRender: ({ record }: { record: TrainingFeedback }) =>
      h(Space, { wrap: true, size: 0 }, () => [
        h(Button, { type: 'link', size: 'small', onClick: () => void openFeedback(record.feedbackId) }, () => '详情'),
        canFeedback.value && record.status === 'PUBLISHED'
          ? h(
              Button,
              {
                type: 'link',
                size: 'small',
                danger: true,
                onClick: () => {
                  withdrawTarget.value = record
                  reason.value = ''
                  pending.value = null
                  submitError.value = ''
                  blocked.value = false
                },
              },
              () => '撤回',
            )
          : null,
      ]),
  },
])

const consumeColumns: TableColumnsType = [
  { title: '时间', dataIndex: 'occurredAt', width: 180 },
  { title: '类型', dataIndex: 'bucket', customRender: ({ text }: { text: LessonBucket }) => bucketLabel[text] },
  { title: '数量', dataIndex: 'quantity' },
  {
    title: '剩余变化',
    key: 'r',
    customRender: ({ record }: { record: LessonConsumeRecord }) => `${record.beforeRemaining} → ${record.afterRemaining}`,
  },
  { title: '原因', dataIndex: 'reason' },
  { title: '操作人', dataIndex: 'operatorName' },
]

const relatedFeedbackColumns: TableColumnsType = [
  { title: '标题', dataIndex: 'title' },
  { title: '类型', dataIndex: 'kind', customRender: ({ text }: { text: FeedbackKind }) => kindLabel[text] },
  { title: '状态', dataIndex: 'status' },
  {
    title: '操作',
    key: 'op',
    customRender: ({ record }: { record: TrainingFeedback }) =>
      h(Button, { type: 'link', size: 'small', onClick: () => void openFeedback(record.feedbackId) }, () => '查看'),
  },
]

const balancePagination = computed(() =>
  pagePagination({
    page: balancePage.value,
    pageSize: balancePageSize.value,
    total: balanceTotal.value,
    onChange: (p, ps) => {
      balancePage.value = p
      balancePageSize.value = ps
    },
  }),
)

const feedbackPagination = computed(() =>
  pagePagination({
    page: fbPage.value,
    pageSize: fbPageSize.value,
    total: fbTotal.value,
    onChange: (p, ps) => {
      fbPage.value = p
      fbPageSize.value = ps
    },
  }),
)

function onBalanceSearch(value: string) {
  balanceKeyword.value = value
  balancePage.value = 1
}
function onStoreChange(value?: string) {
  balanceStoreId.value = value
  balancePage.value = 1
}
function onFeedbackSearch(value: string) {
  fbKeyword.value = value
  fbPage.value = 1
}
function onKindChange(value?: FeedbackKind) {
  fbKind.value = value
  fbPage.value = 1
}
function onStatusChange(value?: FeedbackStatus) {
  fbStatus.value = value
  fbPage.value = 1
}

function openProxy() {
  proxyOpen.value = true
  proxyMemberId.value = undefined
  proxyKind.value = 'training'
  proxyTitle.value = ''
  proxyBody.value = ''
  reason.value = ''
  pending.value = null
  submitError.value = ''
  blocked.value = false
  void trainingService
    .balances(token.value, { page: 1, pageSize: 50 })
    .then((list) => {
      balances.value = list.items
    })
    .catch(() => undefined)
}

function openConsume(target: TrainingMemberBalance) {
  consumeTarget.value = target
  consumeBucket.value = 'training'
  consumeQty.value = 1
  reason.value = ''
  pending.value = null
  submitError.value = ''
  blocked.value = false
}

function openWithdraw(target: TrainingFeedback) {
  withdrawTarget.value = target
  reason.value = ''
  pending.value = null
  submitError.value = ''
  blocked.value = false
}

function onConsumeQtyChange(value: number | string | null) {
  consumeQty.value = Number(value) || 1
}

const confirmOkText = computed(() => {
  if (blocked.value) return '请关闭并刷新'
  if (submitError.value) return '沿用原请求重试'
  return '确认提交'
})
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <div>
      <a-typography-title :level="3" style="margin: 0">学习反馈</a-typography-title>
      <a-typography-text type="secondary">
        代写或撤回训练反馈，并核销课时。学员档案见
        <router-link to="/members">孩子会员档案</router-link>。
      </a-typography-text>
    </div>
    <HqDataSourceAlert
      mockMessage="Mock 演示边界"
      mockDescription="成功仅表示内存 Mock 状态机通过：不代表真实课时扣减、家长可见反馈或附件已上传。附件仅保留审计字段。写操作须原因/版本/幂等；不伪造核销终态。"
    />

    <a-tabs v-model:active-key="tab">
      <a-tab-pane key="balances" tab="课时余额与核销">
        <a-space direction="vertical" :size="16" style="width: 100%">
          <a-card>
            <SummaryTable :items="balanceItems" />
          </a-card>
          <a-space wrap>
            <a-input-search
              allow-clear
              placeholder="姓名 / 学号 / memberId"
              style="width: 260px"
              @search="onBalanceSearch"
            />
            <a-select
              allow-clear
              placeholder="门店"
              style="width: 220px"
              :options="storeOptions"
              :value="balanceStoreId"
              @change="onStoreChange"
            />
            <a-button @click="loadBalances()">刷新</a-button>
          </a-space>
          <a-table
            row-key="memberId"
            :loading="loading"
            :data-source="balances"
            :pagination="balancePagination"
            :columns="balanceColumns"
          />
        </a-space>
      </a-tab-pane>

      <a-tab-pane key="feedback" tab="训练反馈">
        <a-space direction="vertical" :size="16" style="width: 100%">
          <a-card>
            <SummaryTable :items="feedbackItems" />
          </a-card>
          <a-space wrap>
            <a-input-search
              allow-clear
              placeholder="标题 / 学员 / 反馈号"
              style="width: 260px"
              @search="onFeedbackSearch"
            />
            <a-select
              allow-clear
              placeholder="类型"
              style="width: 140px"
              :options="kindOptions"
              :value="fbKind"
              @change="onKindChange"
            />
            <a-select
              allow-clear
              placeholder="状态"
              style="width: 140px"
              :options="[
                { value: 'PUBLISHED', label: '已发布' },
                { value: 'WITHDRAWN', label: '已撤回' },
              ]"
              :value="fbStatus"
              @change="onStatusChange"
            />
            <a-button v-if="canFeedback" type="primary" @click="openProxy()">总部代写</a-button>
            <a-button @click="loadFeedback()">刷新</a-button>
          </a-space>
          <a-table
            row-key="feedbackId"
            :loading="loading"
            :data-source="feedbackRows"
            :pagination="feedbackPagination"
            :columns="feedbackColumns"
          />
        </a-space>
      </a-tab-pane>
    </a-tabs>

    <a-drawer title="学员课时详情" :width="720" :open="!!detail" @close="detail = null">
      <a-space v-if="detail" direction="vertical" :size="16" style="width: 100%">
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item label="学员">
            {{ detail.balance.memberName }}（{{ detail.balance.displayId }}）
          </a-descriptions-item>
          <a-descriptions-item label="门店">{{ detail.balance.storeName || '—' }}</a-descriptions-item>
          <a-descriptions-item label="陪练">
            {{ detail.balance.trainingUsed }}/{{ detail.balance.trainingTotal }}（剩
            {{ detail.balance.trainingRemaining }}）
          </a-descriptions-item>
          <a-descriptions-item label="专项">
            {{ detail.balance.specialUsed }}/{{ detail.balance.specialTotal }}（剩
            {{ detail.balance.specialRemaining }}）
          </a-descriptions-item>
          <a-descriptions-item label="版本">{{ detail.balance.version }}</a-descriptions-item>
          <a-descriptions-item label="操作">
            <a-button v-if="canConsume" size="small" type="primary" @click="openConsume(detail.balance)">
              核销课时
            </a-button>
          </a-descriptions-item>
        </a-descriptions>
        <a-typography-title :level="5">核销流水</a-typography-title>
        <a-table
          row-key="recordId"
          size="small"
          :pagination="false"
          :data-source="detail.consumes"
          :columns="consumeColumns"
        />
        <a-typography-title :level="5">相关反馈</a-typography-title>
        <a-table
          row-key="feedbackId"
          size="small"
          :pagination="false"
          :data-source="detail.feedback"
          :columns="relatedFeedbackColumns"
        />
      </a-space>
    </a-drawer>

    <a-drawer title="反馈详情" :width="640" :open="!!fbDetail" @close="fbDetail = null">
      <a-space v-if="fbDetail" direction="vertical" :size="12" style="width: 100%">
        <a-descriptions :column="1" size="small" bordered>
          <a-descriptions-item label="标题">{{ fbDetail.title }}</a-descriptions-item>
          <a-descriptions-item label="学员">
            {{ fbDetail.memberName }}（{{ fbDetail.displayId }}）
          </a-descriptions-item>
          <a-descriptions-item label="类型">{{ kindLabel[fbDetail.kind] }}</a-descriptions-item>
          <a-descriptions-item label="来源">
            {{ fbDetail.origin === 'hq-proxy' ? '总部代写' : '门店/健脑官' }} · {{ fbDetail.coachName }}
          </a-descriptions-item>
          <a-descriptions-item label="状态">
            {{ fbDetail.status === 'PUBLISHED' ? '已发布' : '已撤回'
            }}{{ fbDetail.withdrawReason ? `（${fbDetail.withdrawReason}）` : '' }}
          </a-descriptions-item>
          <a-descriptions-item label="正文">
            <a-typography-paragraph style="white-space: pre-wrap; margin-bottom: 0">
              {{ fbDetail.body }}
            </a-typography-paragraph>
          </a-descriptions-item>
          <a-descriptions-item label="附件">
            <template v-if="fbDetail.attachments.length">
              <div v-for="item in fbDetail.attachments" :key="item.assetId">
                {{ item.kind }} · {{ item.name }}{{ item.sizeLabel ? ` · ${item.sizeLabel}` : '' }}
              </div>
            </template>
            <template v-else>无</template>
          </a-descriptions-item>
        </a-descriptions>
        <a-button v-if="canFeedback && fbDetail.status === 'PUBLISHED'" danger @click="openWithdraw(fbDetail)">
          撤回反馈
        </a-button>
      </a-space>
    </a-drawer>

    <a-modal
      title="总部代写反馈"
      :open="proxyOpen && !pending"
      ok-text="下一步确认"
      @cancel="closeEditors"
      @ok="prepareProxy"
    >
      <a-space direction="vertical" :size="12" style="width: 100%">
        <a-select
          show-search
          option-filter-prop="label"
          placeholder="选择学员（可先在课时页刷新列表）"
          style="width: 100%"
          :options="memberOptions"
          :value="proxyMemberId"
          @change="(value: string) => (proxyMemberId = value)"
        />
        <a-select
          style="width: 100%"
          :options="kindOptions"
          :value="proxyKind"
          @change="(value: string) => (proxyKind = value as FeedbackKind)"
        />
        <a-input
          :maxlength="80"
          placeholder="反馈标题"
          :value="proxyTitle"
          @update:value="(value: string) => (proxyTitle = value)"
        />
        <a-textarea
          :rows="5"
          :maxlength="3000"
          placeholder="反馈正文"
          :value="proxyBody"
          @update:value="(value: string) => (proxyBody = value)"
        />
        <a-textarea
          :rows="2"
          :maxlength="200"
          placeholder="请填写操作原因"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
      </a-space>
    </a-modal>

    <a-modal
      title="课时逐次核销"
      :open="!!consumeTarget && !pending"
      ok-text="下一步确认"
      @cancel="closeEditors"
      @ok="prepareConsume"
    >
      <a-space v-if="consumeTarget" direction="vertical" :size="12" style="width: 100%">
        <a-typography-paragraph style="margin-bottom: 0">
          学员：{{ consumeTarget.memberName }}（{{ consumeTarget.displayId }}） · 版本
          {{ consumeTarget.version }}
        </a-typography-paragraph>
        <a-select
          style="width: 100%"
          :options="bucketOptions"
          :value="consumeBucket"
          @change="(value: string) => (consumeBucket = value as LessonBucket)"
        />
        <a-typography-text type="secondary">当前剩余：{{ remainingForConsume }}</a-typography-text>
        <a-input-number
          :min="1"
          :max="Math.max(1, remainingForConsume)"
          :precision="0"
          style="width: 100%"
          :value="consumeQty"
          @change="onConsumeQtyChange"
        />
        <a-textarea
          :rows="2"
          :maxlength="200"
          placeholder="核销原因（必填）"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
      </a-space>
    </a-modal>

    <a-modal
      title="撤回训练反馈"
      :open="!!withdrawTarget && !pending"
      ok-text="下一步确认"
      :ok-button-props="{ danger: true }"
      @cancel="closeEditors"
      @ok="prepareWithdraw"
    >
      <a-space v-if="withdrawTarget" direction="vertical" style="width: 100%">
        <a-typography-paragraph>
          将撤回「{{ withdrawTarget.title }}」（{{ withdrawTarget.memberName }}）。撤回后家长/门店侧应按已撤回展示。
        </a-typography-paragraph>
        <a-textarea
          :rows="3"
          :maxlength="200"
          placeholder="撤回原因（必填）"
          :value="reason"
          @update:value="(value: string) => (reason = value)"
        />
      </a-space>
    </a-modal>

    <a-modal
      title="确认提交（二次确认）"
      :open="!!pending"
      :ok-text="confirmOkText"
      :confirm-loading="busy"
      :ok-button-props="{ disabled: blocked }"
      @cancel="closeEditors"
      @ok="submit()"
    >
      <a-space v-if="pending" direction="vertical">
        <a-typography-paragraph>请确认是否{{ trainingPendingConfirmText(pending) }}。</a-typography-paragraph>
        <a-alert v-if="submitError" type="error" show-icon :message="submitError" />
      </a-space>
    </a-modal>
  </a-space>
</template>

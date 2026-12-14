<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { Tag } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { dividendAuditService } from '../../services/dividendAudit'
import type {
  DividendAuditItem,
  DividendAuditOverview,
  DividendKind,
  DividendKindOption,
} from '../../types/dividendAudit'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'

const money = (value: number) => `¥${Number(value || 0).toFixed(2)}`
const percent = (value?: number | null) => (value == null ? '-' : `${(value / 100).toFixed(2)}%`)

const kinds = ref<DividendKindOption[]>([])
const kind = ref<DividendKind>('memberCard')
const periods = ref<string[]>([])
const period = ref<string | undefined>()
const data = ref<DividendAuditOverview | null>(null)
const loading = ref(false)
const pageSize = ref(20)

void dividendAuditService
  .kinds()
  .then((value) => {
    kinds.value = value
    if (value[0]) kind.value = value[0].kind
  })
  .catch(() => message.error('加载分红类型失败'))

watch(
  kind,
  (next) => {
    void dividendAuditService
      .periods(next)
      .then((value) => {
        periods.value = value.periods
        period.value = value.currentPeriod
      })
      .catch(() => message.error('加载可选月份失败'))
  },
  { immediate: true },
)

async function load(page = 1, size = pageSize.value) {
  if (!period.value) return
  loading.value = true
  try {
    data.value = await dividendAuditService.overview({
      kind: kind.value,
      period: period.value,
      page,
      pageSize: size,
    })
  } catch {
    message.error('加载分红明细失败')
  } finally {
    loading.value = false
  }
}

watch([kind, period], () => {
  void load()
})

const kindOptions = computed(() => kinds.value.map((item) => ({ value: item.kind, label: item.label })))
const periodOptions = computed(() => periods.value.map((item) => ({ value: item, label: item })))

const summaryItems = computed(() => [
  { key: 'pool', label: '奖池总额', value: money(data.value?.pool ?? 0) },
  { key: 'people', label: '参与人数', value: data.value?.summary.people ?? 0 },
  { key: 'totalAmount', label: '全员总分红', value: money(data.value?.summary.totalAmount ?? 0) },
  { key: 'isCurrentMonth', label: '当月状态', value: data.value?.isCurrentMonth ? '实时计算' : '历史重算' },
])

const columns = computed<TableColumnsType>(() => {
  const list: TableColumnsType = [
    {
      title: '人员',
      dataIndex: 'name',
      width: 110,
      customRender: ({ text, record }: { text: string | null; record: DividendAuditItem }) =>
        text || record.accountId,
    },
    {
      title: '手机号',
      dataIndex: 'phone',
      width: 130,
      customRender: ({ text }: { text: string | null }) => text || '-',
    },
    {
      title: '分红权',
      dataIndex: 'eligible',
      width: 105,
      customRender: ({ text }: { text: boolean }) =>
        h(Tag, { color: text ? 'success' : 'default' }, () => (text ? '有分红权' : '无分红权')),
    },
    { title: '总分红', dataIndex: 'totalAmount', align: 'right', customRender: ({ text }: { text: number }) => money(text) },
  ]

  if (kind.value !== 'founding') {
    list.push(
      { title: '加权分红', dataIndex: 'weightedAmount', align: 'right', customRender: ({ text }: { text: number }) => money(text) },
      { title: '业绩分红', dataIndex: 'performanceAmount', align: 'right', customRender: ({ text }: { text: number }) => money(text) },
    )
  }

  list.push({
    title: kind.value === 'founding' ? '—' : '本人业绩',
    dataIndex: 'performanceValue',
    align: 'right',
    customRender: ({ text }: { text: number | null }) => (text == null ? '-' : money(text)),
  })

  if (kind.value === 'global') {
    list.push({ title: '业绩占比', dataIndex: 'performanceShareBps', align: 'right', customRender: ({ text }: { text: number | null }) => percent(text) })
  }

  return list
})

const pagination = computed(() =>
  pagePagination({
    page: data.value?.page ?? 1,
    pageSize: data.value?.pageSize ?? pageSize.value,
    total: data.value?.total ?? 0,
    showTotal: (total) => `共 ${total} 人`,
    onChange: (page, size) => {
      pageSize.value = size
      void load(page, size)
    },
  }),
)
</script>

<template>
  <div>
    <a-card title="全员月度分红监管">
      <template #extra>
        <div style="display: flex; gap: 8px">
          <a-select v-model:value="kind" :options="kindOptions" style="width: 160px" />
          <a-select v-model:value="period" :options="periodOptions" style="width: 130px" />
        </div>
      </template>
      <a-alert
        type="info"
        show-icon
        message="当月数据为实时计算；历史月份按同一引擎重算。金额单位为元，全球奖业绩占比按万分比转换展示。"
        style="margin-bottom: 16px"
      />
      <SummaryTable :items="summaryItems" />
    </a-card>
    <a-card title="人员分红明细" style="margin-top: 16px">
      <a-table
        row-key="accountId"
        :loading="loading"
        :columns="columns"
        :data-source="data?.items ?? []"
        :scroll="{ x: 950 }"
        :pagination="pagination"
      />
    </a-card>
  </div>
</template>

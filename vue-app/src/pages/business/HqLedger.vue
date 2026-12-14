<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { Tag, Typography, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import type { Dayjs } from 'dayjs'
import SummaryTable from '../../components/hq/SummaryTable.vue'
import { pagePagination } from '../../utils/pagination'
import { describeHqLedgerError, hqLedgerService } from '../../services/hqLedger'
import type {
  HqLedgerCatalog,
  HqLedgerDetail,
  HqLedgerListItem,
  HqLedgerSummary,
  HqLedgerRelatedDocument,
  HqLedgerSiblingEntry,
} from '../../types/hqLedger'
import {
  ASSEMBLED_BOOK_HINT,
  buildHqLedgerListQuery,
  describeIncludedInSummary,
  formatBalanceAfter,
  formatCounterparty,
  formatOccurredAt,
  formatYuan,
  pickHeaderSummary,
} from './hqLedgerQuery'

const catalog = ref<HqLedgerCatalog | null>(null)
const catalogError = ref<string | null>(null)
const items = ref<HqLedgerListItem[]>([])
const total = ref(0)
const listSummary = ref<HqLedgerSummary | null>(null)
const loading = ref(false)
const page = ref(1)
const pageSize = ref(20)
const range = ref<[Dayjs, Dayjs] | null>(null)
const direction = ref<string>()
const type = ref<string>()
const status = ref<string>()
const keyword = ref('')
const detail = ref<HqLedgerDetail | null>(null)
const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref<string | null>(null)

const from = computed(() => (range.value?.[0] ? range.value[0].format('YYYY-MM-DD') : undefined))
const to = computed(() => (range.value?.[1] ? range.value[1].format('YYYY-MM-DD') : undefined))
const filters = computed(() => ({
  from: from.value,
  to: to.value,
  direction: direction.value,
  type: type.value,
  status: status.value,
  keyword: keyword.value,
}))

async function loadCatalog() {
  try {
    catalog.value = await hqLedgerService.catalog({ from: from.value, to: to.value })
    catalogError.value = null
  } catch (error) {
    catalog.value = null
    catalogError.value = describeHqLedgerError(error)
  }
}

async function loadList(nextPage = page.value, nextSize = pageSize.value) {
  loading.value = true
  try {
    const data = await hqLedgerService.list(
      buildHqLedgerListQuery({ ...filters.value, page: nextPage, pageSize: nextSize }),
    )
    items.value = data.items
    total.value = data.total
    listSummary.value = data.summary
    page.value = data.page || nextPage
    pageSize.value = data.pageSize || nextSize
  } catch (error) {
    items.value = []
    total.value = 0
    listSummary.value = null
    message.error(describeHqLedgerError(error))
  } finally {
    loading.value = false
  }
}

watch(
  [from, to],
  () => {
    void loadCatalog()
  },
  { immediate: true },
)

watch(
  filters,
  () => {
    void loadList(1, pageSize.value)
  },
  { immediate: true },
)

const headerSummary = computed(() =>
  pickHeaderSummary({
    catalogSummary: catalog.value?.summary,
    listSummary: listSummary.value,
    filters: filters.value,
  }),
)

const directionOptions = computed(() =>
  (catalog.value?.directions ?? []).map((item) => ({ value: item.value, label: item.label })),
)
const statusOptions = computed(() =>
  (catalog.value?.statuses ?? []).map((item) => ({ value: item.value, label: item.label })),
)
const typeOptions = computed(() => {
  const all = catalog.value?.types ?? []
  if (!direction.value) return all.map((item) => ({ value: item.value, label: item.label }))
  return all
    .filter((item) => !item.direction || item.direction === direction.value)
    .map((item) => ({ value: item.value, label: item.label }))
})

const summaryItems = computed(() => [
  { key: 'incomeTotal', label: '收入合计', value: formatYuan(headerSummary.value?.incomeTotal) },
  { key: 'expenseTotal', label: '支出合计', value: formatYuan(headerSummary.value?.expenseTotal) },
  { key: 'netAmount', label: '净额', value: formatYuan(headerSummary.value?.netAmount) },
  { key: 'availableBalance', label: '组装账面余额', value: formatYuan(catalog.value?.balance.availableBalance) },
  { key: 'frozenBalance', label: '冻结（组装账面）', value: formatYuan(catalog.value?.balance.frozenBalance) },
])

async function openDetail(ledgerId: string) {
  detailOpen.value = true
  detailLoading.value = true
  detailError.value = null
  try {
    detail.value = await hqLedgerService.detail(ledgerId)
  } catch (error) {
    detail.value = null
    detailError.value = describeHqLedgerError(error)
  } finally {
    detailLoading.value = false
  }
}

const columns: TableColumnsType = [
  {
    title: '时间',
    dataIndex: 'occurredAt',
    width: 160,
    customRender: ({ text, record }: { text: string; record: HqLedgerListItem }) =>
      h('span', [
        formatOccurredAt(text),
        record.period ? h('div', { style: { color: '#888', fontSize: '12px' } }, record.period) : null,
      ]),
  },
  {
    title: '方向',
    dataIndex: 'directionLabel',
    width: 80,
    customRender: ({ text, record }: { text: string; record: HqLedgerListItem }) =>
      h(Tag, { color: record.direction === 'expense' ? 'red' : 'green' }, () => text || record.direction),
  },
  {
    title: '类型',
    dataIndex: 'typeLabel',
    width: 200,
    customRender: ({ text, record }: { text: string; record: HqLedgerListItem }) => text || record.type,
  },
  {
    title: '金额',
    dataIndex: 'amount',
    width: 130,
    align: 'right',
    customRender: ({ text, record }: { text: number; record: HqLedgerListItem }) =>
      h(
        Typography.Text,
        { type: record.direction === 'expense' ? 'danger' : 'success' },
        () => formatYuan(text),
      ),
  },
  {
    title: '对象',
    dataIndex: 'counterparty',
    width: 180,
    customRender: ({ record }: { record: HqLedgerListItem }) => formatCounterparty(record.counterparty),
  },
  {
    title: '关联单号',
    dataIndex: 'relatedNo',
    width: 160,
    customRender: ({ text, record }: { text: string | null; record: HqLedgerListItem }) =>
      text || record.relatedId || '—',
  },
  {
    title: '备注',
    dataIndex: 'remark',
    ellipsis: true,
    customRender: ({ text }: { text: string | null }) => text || '—',
  },
  {
    title: '状态',
    dataIndex: 'statusLabel',
    width: 100,
    customRender: ({ text, record }: { text: string; record: HqLedgerListItem }) => {
      const color = record.status === 'posted' ? 'success' : record.status === 'pending' ? 'processing' : 'default'
      return h(Tag, { color }, () => text || record.status)
    },
  },
  {
    title: '账面资格',
    dataIndex: 'includedInSummary',
    width: 220,
    customRender: ({ record }: { record: HqLedgerListItem }) => {
      const mark = describeIncludedInSummary(record)
      return h('div', [
        h(Tag, { color: mark.color }, () => mark.text),
        mark.note
          ? h(
              'div',
              { style: { color: '#888', fontSize: '12px', marginTop: '4px', whiteSpace: 'normal' } },
              mark.note,
            )
          : null,
      ])
    },
  },
  {
    title: '结余',
    dataIndex: 'balanceAfter',
    width: 120,
    align: 'right',
    customRender: ({ text }: { text: number | null }) => formatBalanceAfter(text),
  },
]

const relatedDocumentColumns: TableColumnsType = [
  {
    title: '类型',
    dataIndex: 'typeLabel',
    customRender: ({ text, record }: { text: string; record: HqLedgerRelatedDocument }) => text || record.type,
  },
  {
    title: '单号',
    dataIndex: 'no',
    customRender: ({ text, record }: { text: string | null; record: HqLedgerRelatedDocument }) =>
      text || record.id || '—',
  },
  {
    title: '标题',
    dataIndex: 'title',
    customRender: ({ text }: { text: string | null }) => text || '—',
  },
  {
    title: '状态',
    dataIndex: 'status',
    customRender: ({ text }: { text: string | null }) => text || '—',
  },
  {
    title: '金额',
    dataIndex: 'amount',
    align: 'right',
    customRender: ({ text }: { text: number | null }) => formatBalanceAfter(text),
  },
]

const siblingColumns: TableColumnsType = [
  { title: '流水号', dataIndex: 'ledgerId' },
  {
    title: '类型',
    dataIndex: 'typeLabel',
    customRender: ({ text, record }: { text: string; record: HqLedgerSiblingEntry }) => text || record.type,
  },
  { title: '方向', dataIndex: 'direction' },
  { title: '金额', dataIndex: 'amount', align: 'right', customRender: ({ text }: { text: number }) => formatYuan(text) },
  {
    title: '账面资格',
    dataIndex: 'includedInSummary',
    customRender: ({ record }: { record: HqLedgerSiblingEntry }) => describeIncludedInSummary(record).text,
  },
  { title: '状态', dataIndex: 'status' },
]

const pagination = computed(() =>
  pagePagination({
    page: page.value,
    pageSize: pageSize.value,
    total: total.value,
    showTotal: (value) => `共 ${value} 笔`,
    onChange: (nextPage, nextSize) => {
      page.value = nextPage
      pageSize.value = nextSize
      void loadList(nextPage, nextSize)
    },
  }),
)

const listRowProps = (row: HqLedgerListItem) => ({
  style: { cursor: 'pointer' },
  onClick: () => {
    void openDetail(row.ledgerId)
  },
})

const siblingRowProps = (row: HqLedgerSiblingEntry) => ({
  style: { cursor: 'pointer' },
  onClick: () => {
    void openDetail(row.ledgerId)
  },
})

const relatedDocumentRowKey = (row: HqLedgerRelatedDocument) => `${row.type}:${row.id}:${row.no ?? ''}`
const siblingRowKey = (row: HqLedgerSiblingEntry) => `${row.ledgerId}:${row.type}`

function onRangeChange(value: [Dayjs, Dayjs] | null) {
  page.value = 1
  range.value = value
}
function onDirectionChange(value?: string) {
  page.value = 1
  direction.value = value
  if (type.value) {
    const nextTypes = (catalog.value?.types ?? []).filter(
      (item) => !value || !item.direction || item.direction === value,
    )
    if (!nextTypes.some((item) => item.value === type.value)) type.value = undefined
  }
}
function onTypeChange(value?: string) {
  page.value = 1
  type.value = value
}
function onStatusChange(value?: string) {
  page.value = 1
  status.value = value
}
function onKeywordSearch(value: string) {
  page.value = 1
  keyword.value = value
}
function closeDetail() {
  detailOpen.value = false
  detail.value = null
  detailError.value = null
}

const detailMark = computed(() => (detail.value ? describeIncludedInSummary(detail.value) : null))
</script>

<template>
  <a-space direction="vertical" :size="16" style="width: 100%">
    <a-typography-title :level="3" style="margin: 0">总部分红</a-typography-title>
    <a-alert v-if="catalogError" type="warning" show-icon :message="catalogError" />
    <a-card>
      <SummaryTable :items="summaryItems" />
      <a-alert
        type="info"
        show-icon
        style="margin-top: 12px"
        message="组装账面余额"
        :description="ASSEMBLED_BOOK_HINT"
      />
    </a-card>
    <a-card>
      <a-space wrap style="margin-bottom: 12px">
        <a-range-picker allow-clear :value="range" @change="onRangeChange" />
        <a-select
          allow-clear
          placeholder="收支方向"
          style="width: 140px"
          :options="directionOptions"
          :value="direction"
          @change="onDirectionChange"
        />
        <a-select
          allow-clear
          placeholder="类型"
          style="width: 260px"
          :options="typeOptions"
          :value="type"
          @change="onTypeChange"
        />
        <a-select
          allow-clear
          placeholder="状态"
          style="width: 140px"
          :options="statusOptions"
          :value="status"
          @change="onStatusChange"
        />
        <a-input-search
          allow-clear
          placeholder="单号 / 对象 / 备注 / 流水号"
          style="width: 280px"
          @search="onKeywordSearch"
        />
      </a-space>
      <a-table
        row-key="ledgerId"
        :loading="loading"
        :columns="columns"
        :data-source="items"
        :scroll="{ x: 1600 }"
        :custom-row="listRowProps"
        :pagination="pagination"
      />
    </a-card>

    <a-drawer
      :title="detail ? `流水详情 ${detail.ledgerId}` : '流水详情'"
      :open="detailOpen"
      :width="720"
      @close="closeDetail"
    >
      <a-alert v-if="detailError" type="warning" show-icon :message="detailError" style="margin-bottom: 16px" />
      <a-typography-paragraph v-if="detailLoading && !detail">正在加载详情…</a-typography-paragraph>
      <a-space v-if="detail" direction="vertical" :size="16" style="width: 100%">
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item label="流水号" :span="2">{{ detail.ledgerId }}</a-descriptions-item>
          <a-descriptions-item label="业务键" :span="2">{{ detail.businessKey || '—' }}</a-descriptions-item>
          <a-descriptions-item label="时间">{{ formatOccurredAt(detail.occurredAt) }}</a-descriptions-item>
          <a-descriptions-item label="账期">{{ detail.period || '—' }}</a-descriptions-item>
          <a-descriptions-item label="方向">
            {{ detail.directionLabel || detail.direction }}
          </a-descriptions-item>
          <a-descriptions-item label="类型">{{ detail.typeLabel || detail.type }}</a-descriptions-item>
          <a-descriptions-item label="金额">{{ formatYuan(detail.amount) }}</a-descriptions-item>
          <a-descriptions-item label="状态">{{ detail.statusLabel || detail.status }}</a-descriptions-item>
          <a-descriptions-item label="账面资格" :span="2">
            <template v-if="detailMark">
              <a-tag :color="detailMark.color">{{ detailMark.text }}</a-tag>
              <div v-if="detailMark.note" style="margin-top: 4px">{{ detailMark.note }}</div>
            </template>
          </a-descriptions-item>
          <a-descriptions-item label="对象" :span="2">
            {{ formatCounterparty(detail.counterparty) }}
          </a-descriptions-item>
          <a-descriptions-item label="关联单号">
            {{ detail.relatedNo || detail.relatedId || '—' }}
          </a-descriptions-item>
          <a-descriptions-item label="关联类型">
            {{ detail.relatedTypeLabel || detail.relatedType || '—' }}
          </a-descriptions-item>
          <a-descriptions-item label="备注" :span="2">{{ detail.remark || '—' }}</a-descriptions-item>
          <a-descriptions-item label="入账时间">{{ formatOccurredAt(detail.bookedAt) }}</a-descriptions-item>
          <a-descriptions-item label="结余">{{ formatBalanceAfter(detail.balanceAfter) }}</a-descriptions-item>
          <a-descriptions-item label="来源模块">{{ detail.sourceModule || '—' }}</a-descriptions-item>
          <a-descriptions-item label="来源">
            {{ detail.source || '—' }}{{ detail.sourceId ? ` / ${detail.sourceId}` : '' }}
          </a-descriptions-item>
        </a-descriptions>
        <a-card size="small" title="关联单据">
          <a-table
            :row-key="relatedDocumentRowKey"
            size="small"
            :pagination="false"
            :data-source="detail.relatedDocuments"
            :locale="{ emptyText: '无关联单据' }"
            :columns="relatedDocumentColumns"
          />
        </a-card>
        <a-card size="small" title="同一业务的其他流水">
          <a-table
            :row-key="siblingRowKey"
            size="small"
            :pagination="false"
            :data-source="detail.siblingEntries"
            :locale="{ emptyText: '无其他流水' }"
            :custom-row="siblingRowProps"
            :columns="siblingColumns"
          />
        </a-card>
      </a-space>
    </a-drawer>
  </a-space>
</template>

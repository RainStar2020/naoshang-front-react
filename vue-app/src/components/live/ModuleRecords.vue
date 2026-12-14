<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { fieldLabel, displayText } from '../../i18n/hqLabels'
import type { DataRecord } from '../../services/real/modules'

const ModuleDataView = defineAsyncComponent(() => import('./ModuleDataView.vue'))

const props = defineProps<{ rows: DataRecord[]; onSelect?: (row: DataRecord) => void }>()

const preferred = [
  'displayId',
  'nickname',
  'name',
  'title',
  'orderNo',
  'accountId',
  'memberId',
  'productId',
  'orderId',
  'codeId',
  'quotaId',
  'ownerType',
  'ownerId',
  'standard',
  'activityTotal',
  'traceId',
  'module',
  'action',
  'phone',
  'tierLabel',
  'status',
  'frozen',
  'amount',
  'balance',
  'createdAt',
]

const keys = computed(() =>
  [...new Set(props.rows.flatMap((row) => Object.keys(row)))].filter(
    (key) => !['draft', 'allowedActions'].includes(key),
  ),
)

/** 最多 8 列：先按 preferred 固定业务顺序，其余字段追加在后。 */
const visible = computed(() =>
  [
    ...preferred.filter((key) => keys.value.includes(key)),
    ...keys.value.filter((key) => !preferred.includes(key)),
  ].slice(0, 8),
)

const columns = computed(() => [
  ...visible.value.map((key) => ({
    title: fieldLabel(key),
    key,
    dataIndex: key,
    ellipsis: true,
  })),
  { title: '操作', key: 'view', width: 100, fixed: 'right' as const },
])

const detailOpen = ref(false)
const detailRow = ref<DataRecord>({})

function onAction(row: DataRecord) {
  if (props.onSelect) {
    props.onSelect(row)
    return
  }
  detailRow.value = row
  detailOpen.value = true
}

function text(value: unknown, field?: string) {
  return displayText(value, field)
}
</script>

<template>
  <a-table
    size="small"
    :scroll="{ x: 1000 }"
    :data-source="rows"
    :row-key="(row: DataRecord) => String(rows.indexOf(row))"
    :pagination="false"
    :columns="columns"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'view'">
        <a-button size="small" type="link" @click="onAction(record as DataRecord)">
          {{ onSelect ? '查看详情' : '展开' }}
        </a-button>
      </template>
      <template v-else>{{ text(record[String(column.key)], String(column.key)) }}</template>
    </template>
  </a-table>

  <a-drawer v-model:open="detailOpen" title="记录明细" :width="760">
    <ModuleDataView :value="detailRow" />
  </a-drawer>
</template>

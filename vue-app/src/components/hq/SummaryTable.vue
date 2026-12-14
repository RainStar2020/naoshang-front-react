<script setup lang="ts">
import { computed } from 'vue'
import type { TableColumnsType } from 'ant-design-vue'

/** 单个汇总指标：label 为列标题，value 为单元格内容（数字或已格式化的金额/状态文本） */
interface SummaryItem {
  key: string
  label: string
  value: string | number
}

const props = withDefaults(
  defineProps<{ items: SummaryItem[]; size?: 'small' | 'middle' }>(),
  { size: 'small' },
)

const columns = computed<TableColumnsType>(() =>
  props.items.map((item) => ({
    title: item.label,
    dataIndex: item.key,
    key: item.key,
    align: 'center' as const,
  })),
)

const rows = computed(() => [
  props.items.reduce<Record<string, string | number>>((acc, item) => {
    acc[item.key] = item.value
    return acc
  }, {}),
])

const summaryRowKey = () => 'summary'
</script>

<template>
  <a-table
    :row-key="summaryRowKey"
    :size="props.size"
    bordered
    :columns="columns"
    :data-source="rows"
    :pagination="false"
  />
</template>

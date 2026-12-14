<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { Empty } from 'ant-design-vue'
import { fieldLabel, displayText } from '../../i18n/hqLabels'
import { dataRows, record as asRecord } from '../../services/real/modules'

defineOptions({ name: 'ModuleDataView' })

const ModuleRecords = defineAsyncComponent(() => import('./ModuleRecords.vue'))

const props = defineProps<{ value: unknown; field?: string }>()

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE

const isArray = computed(() => Array.isArray(props.value))
const arrayValue = computed<unknown[]>(() => (Array.isArray(props.value) ? props.value : []))
/** 纯量数组（如标签、ID 列表）用 Tag 平铺；对象数组走表格。 */
const primitiveArray = computed(() => arrayValue.value.every((item) => item === null || typeof item !== 'object'))
const isScalar = computed(() => !isArray.value && (props.value === null || typeof props.value !== 'object'))

const entries = computed<[string, unknown][]>(() =>
  isScalar.value || isArray.value ? [] : Object.entries(asRecord(props.value)),
)
const scalarEntries = computed(() => entries.value.filter(([, item]) => item === null || typeof item !== 'object'))
const complexEntries = computed(() => entries.value.filter(([, item]) => item !== null && typeof item === 'object'))

function label(key: string) {
  return fieldLabel(key)
}

function text(value: unknown, field?: string) {
  return displayText(value, field)
}

function panelHeader(key: string, item: unknown) {
  return `${label(key)}${Array.isArray(item) ? `（${item.length}）` : ''}`
}
</script>

<template>
  <template v-if="isArray">
    <template v-if="arrayValue.length">
      <a-space v-if="primitiveArray" wrap>
        <a-tag v-for="(item, index) in arrayValue" :key="index">{{ text(item, field) }}</a-tag>
      </a-space>
      <ModuleRecords v-else :rows="dataRows(value)" />
    </template>
    <a-empty v-else :image="simpleImage" description="暂无数据" />
  </template>

  <a-typography-text v-else-if="isScalar">{{ text(value) }}</a-typography-text>

  <a-space v-else direction="vertical" style="width: 100%">
    <a-descriptions v-if="scalarEntries.length" bordered :column="2" size="small">
      <a-descriptions-item v-for="[key, item] in scalarEntries" :key="key" :label="label(key)">
        <a-typography-text style="white-space: pre-wrap; overflow-wrap: anywhere">
          {{ text(item, key) }}
        </a-typography-text>
      </a-descriptions-item>
    </a-descriptions>

    <a-collapse v-if="complexEntries.length">
      <a-collapse-panel v-for="[key, item] in complexEntries" :key="key" :header="panelHeader(key, item)">
        <ModuleDataView :value="item" :field="key" />
      </a-collapse-panel>
    </a-collapse>

    <a-empty v-if="!entries.length" :image="simpleImage" description="暂无数据" />
  </a-space>
</template>

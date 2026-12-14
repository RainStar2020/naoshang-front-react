<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../utils/useDebouncedValue'

/**
 * 搜索框：键盘输入立即回显，`change` 事件按 debounce 提交（与 React 版一致）。
 * 回车（pressEnter）会跳过 debounce 立刻提交当前输入。
 */
const props = withDefaults(defineProps<{ value?: string; debounceMs?: number }>(), {
  value: '',
  debounceMs: SEARCH_DEBOUNCE_MS,
})

const emit = defineEmits<{
  change: [value: string]
  pressEnter: [event: KeyboardEvent]
}>()

const committed = computed(() => props.value ?? '')
const inner = ref(committed.value)

watch(committed, (next) => {
  inner.value = next
})

const debouncedInner = useDebouncedValue(inner, props.debounceMs)

watch(debouncedInner, (next) => {
  if (next === committed.value) return
  emit('change', next)
})

function emitNow() {
  if (inner.value === committed.value) return
  emit('change', inner.value)
}

function onPressEnter(event: KeyboardEvent) {
  emitNow()
  emit('pressEnter', event)
}

function onInput(next: string) {
  inner.value = next
}
</script>

<template>
  <a-input v-bind="$attrs" :value="inner" @update:value="onInput" @press-enter="onPressEnter" />
</template>

import { onScopeDispose, ref, watch, type Ref } from 'vue'

/** Default delay for typable search boxes that trigger list/search APIs. */
export const SEARCH_DEBOUNCE_MS = 400

function shouldFlush<T>(value: T) {
  return value === '' || value == null
}

/**
 * 与 React 版 useDebouncedValue 行为一致：`value` 延迟 `delay` 毫秒后回写；
 * 空串 / null 立即生效，保证清空搜索框时列表立刻回到全量。
 */
export function useDebouncedValue<T>(value: Ref<T>, delay: number = SEARCH_DEBOUNCE_MS): Ref<T> {
  const debounced = ref(value.value) as Ref<T>
  let timer: number | undefined

  watch(
    value,
    (next) => {
      window.clearTimeout(timer)
      if (Object.is(next, debounced.value)) return
      if (shouldFlush(next)) {
        debounced.value = next
        return
      }
      timer = window.setTimeout(() => {
        debounced.value = next
      }, delay)
    },
    { immediate: true, flush: 'sync' },
  )

  onScopeDispose(() => window.clearTimeout(timer))
  return debounced
}

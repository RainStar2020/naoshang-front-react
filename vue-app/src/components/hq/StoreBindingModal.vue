<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { usersService } from '../../services/users'
import { UserServiceError, type UserStoreBindingView } from '../../types/users'

type StoreBindingMode = 'bind' | 'unbind'

const props = defineProps<{
  accountId: string
  accountLabel?: string
  mode: StoreBindingMode
  token: string
}>()
const emit = defineEmits<{ close: []; done: [] }>()

const loading = ref(true)
const submitting = ref(false)
const error = ref<string | null>(null)
const view = ref<UserStoreBindingView | null>(null)
const storeId = ref<string | undefined>()
const reason = ref('')
const localMode = ref<StoreBindingMode>(props.mode)

watch(
  () => props.mode,
  (value) => {
    localMode.value = value
  },
)

const activeMode = computed(() => localMode.value)
const title = computed(() => (activeMode.value === 'unbind' ? '解绑门店' : '修改门店'))
const okDisabled = computed(() => loading.value || (!!error.value && !view.value))
const storeOptions = computed(() =>
  (view.value?.stores ?? []).map((s) => ({
    value: s.storeId,
    label: s.isHeadquarters ? `${s.name}（HQ）` : `${s.name}${s.storeNo ? ` · ${s.storeNo}` : ''}`,
  })),
)
const currentBindingText = computed(() => {
  const binding = view.value?.binding
  if (!binding?.bound) return '未绑定门店'
  return binding.storeName || binding.storeId || '已绑定'
})

async function load() {
  loading.value = true
  error.value = null
  view.value = null
  try {
    const data = await usersService.getStoreBinding(props.token, props.accountId)
    view.value = data
    storeId.value = data.binding.storeId ?? undefined
  } catch (err) {
    const msg = err instanceof Error ? err.message : '门店绑定信息加载失败'
    const code = err instanceof UserServiceError ? err.code : undefined
    error.value = code ? `${msg}（${code}）` : msg
  } finally {
    loading.value = false
  }
}

void load()

async function submit() {
  if (submitting.value) return
  const trimmedReason = reason.value.trim()
  if (!trimmedReason) {
    error.value = '请填写操作原因'
    return
  }
  submitting.value = true
  error.value = null
  try {
    if (activeMode.value === 'unbind') {
      await usersService.unbindStore(props.token, { accountId: props.accountId, reason: trimmedReason })
      message.success('已解绑门店')
    } else {
      if (!storeId.value) {
        error.value = '请选择门店'
        submitting.value = false
        return
      }
      await usersService.bindStore(props.token, {
        accountId: props.accountId,
        storeId: storeId.value,
        reason: trimmedReason,
      })
      message.success('门店已更新')
    }
    emit('done')
  } catch (err) {
    const msg = err instanceof Error ? err.message : '操作失败'
    const code = err instanceof UserServiceError ? err.code : undefined
    error.value = code ? `${msg}（${code}）` : msg
    message.error(error.value)
  } finally {
    submitting.value = false
  }
}

function onCancel() {
  if (!submitting.value) emit('close')
}
</script>

<template>
  <a-modal
    open
    :title="title"
    :ok-text="activeMode === 'unbind' ? '确认解绑' : '确认提交'"
    :confirm-loading="submitting"
    :ok-button-props="{ danger: activeMode === 'unbind', disabled: okDisabled }"
    :mask-closable="!submitting"
    destroy-on-close
    @cancel="onCancel"
    @ok="submit()"
  >
    <a-spin v-if="loading" tip="加载绑定信息">
      <div style="min-height: 120px" />
    </a-spin>

    <a-alert v-if="!loading && error && !view" type="error" show-icon :message="error" />

    <a-space v-if="!loading && view" direction="vertical" :size="12" style="width: 100%">
      <a-typography-text type="secondary">
        账号：{{ view.profileName || accountLabel || accountId }}（{{ accountId }}）
      </a-typography-text>

      <a-alert type="info" show-icon :message="`当前绑定：${currentBindingText}`" />

      <a-button
        v-if="activeMode === 'bind' && view.binding.bound"
        type="link"
        danger
        style="padding: 0"
        @click="localMode = 'unbind'"
      >
        改为解绑当前门店
      </a-button>

      <a-select
        v-if="activeMode === 'bind'"
        v-model:value="storeId"
        aria-label="选择门店"
        show-search
        option-filter-prop="label"
        placeholder="选择门店（含总部服务）"
        style="width: 100%"
        :options="storeOptions"
      />

      <a-button
        v-if="activeMode === 'unbind' && mode === 'bind'"
        type="link"
        style="padding: 0"
        @click="localMode = 'bind'"
      >
        返回修改门店
      </a-button>

      <a-typography-paragraph v-if="activeMode === 'unbind'">
        将解除账号「{{ view.profileName || accountId }}」与门店「{{
          view.binding.storeName || view.binding.storeId
        }}」的绑定。
      </a-typography-paragraph>

      <a-textarea
        v-model:value="reason"
        aria-label="操作原因"
        :maxlength="200"
        show-count
        placeholder="例如：总部指派 / 账号调整"
      />

      <a-alert v-if="error" type="error" show-icon :message="error" />
    </a-space>
  </a-modal>
</template>

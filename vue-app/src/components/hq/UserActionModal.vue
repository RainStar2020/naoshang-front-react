<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Modal } from 'ant-design-vue'
import { usersService } from '../../services/users'
import {
  UserServiceError,
  userDisplayIdPrefixes,
  type StoreOption,
  type UserAccount,
  type UserDisplayIdPrefix,
  type UserMutation,
} from '../../types/users'

const props = defineProps<{
  account: UserAccount
  action: UserMutation['action']
  stores: StoreOption[]
  token: string
}>()
const emit = defineEmits<{ close: []; done: []; refresh: [] }>()

const formRef = ref()
const busy = ref(false)
const error = ref<string | null>(null)
const conflict = ref(false)
const requestId = crypto.randomUUID()

function initialForm() {
  if (props.action === 'change-display-id') {
    const match = props.account.displayId.match(/^(VIP|TS|SD|LC)(\d{4})$/)
    return match
      ? { prefix: match[1] as UserDisplayIdPrefix, serial: match[2] }
      : { prefix: 'VIP' as UserDisplayIdPrefix, serial: '' }
  }
  return { prefix: 'VIP' as UserDisplayIdPrefix, serial: '' }
}
const init = initialForm()
const form = reactive({
  reason: '',
  storeId: undefined as string | undefined,
  newPassword: '',
  confirmation: '',
  prefix: init.prefix as UserDisplayIdPrefix,
  serial: init.serial,
})

const title = computed(() =>
  props.action === 'freeze'
    ? props.account.frozen
      ? '解除账号冻结'
      : '冻结账号'
    : props.action === 'change-store'
      ? '修改所属门店'
      : props.action === 'change-display-id'
        ? '修改账号编号'
        : '重置账号密码',
)

const storeOptions = computed(() =>
  props.stores
    .filter((store) => store.active && store.storeId !== props.account.storeId)
    .map((store) => ({ value: store.storeId, label: `${store.name} · ${store.number}` })),
)

const previewDisplayId = computed(() =>
  form.prefix && form.serial && /^\d{4}$/.test(form.serial) ? `${form.prefix}${form.serial}` : '—',
)

const rules = computed(() => {
  const base: Record<string, unknown[]> = {
    reason: [
      { required: true, whitespace: true, message: '请填写操作原因' },
      { max: 200, message: '操作原因不能超过200字' },
    ],
  }
  if (props.action === 'change-store') {
    base.storeId = [{ required: true, message: '请选择新门店' }]
  } else if (props.action === 'reset-password') {
    base.newPassword = [
      { required: true, message: '请输入新密码' },
      { pattern: /^\S{6,32}$/, message: '密码需为6–32位且不包含空格' },
    ]
    base.confirmation = [
      { required: true, message: '请再次输入新密码' },
      {
        validator: (_rule: unknown, value: string) =>
          !value || value === form.newPassword
            ? Promise.resolve()
            : Promise.reject(new Error('两次输入的密码不一致')),
      },
    ]
  } else if (props.action === 'change-display-id') {
    base.prefix = [{ required: true, message: '请选择前缀' }]
    base.serial = [
      { required: true, message: '请输入序号' },
      { pattern: /^\d{4}$/, message: '须恰好 4 位数字' },
    ]
  }
  return base
})

async function submit() {
  if (busy.value || conflict.value) return
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (props.action === 'change-display-id') {
    const nextId = `${form.prefix}${form.serial}`
    const ok = await new Promise<boolean>((resolve) => {
      Modal.confirm({
        title: '二次确认修改编号',
        content: `确认将 ${props.account.displayId} 改为 ${nextId}？冲突时不会覆盖他人编号。`,
        okText: '确认修改',
        cancelText: '返回',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    })
    if (!ok) return
  }
  busy.value = true
  error.value = null
  try {
    const base = {
      accountId: props.account.accountId,
      version: props.account.version,
      idempotencyKey: requestId,
      reason: form.reason.trim(),
    }
    const input: UserMutation =
      props.action === 'freeze'
        ? { ...base, action: 'freeze', frozen: !props.account.frozen }
        : props.action === 'change-store'
          ? { ...base, action: 'change-store', storeId: form.storeId! }
          : props.action === 'change-display-id'
            ? { ...base, action: 'change-display-id', prefix: form.prefix, serial: form.serial }
            : { ...base, action: 'reset-password', newPassword: form.newPassword }
    await usersService.mutate(props.token, input)
    formRef.value?.resetFields()
    emit('done')
  } catch (err) {
    error.value =
      err instanceof Error ? err.message : '提交结果未知，请保留此弹窗并沿用原请求重试'
    conflict.value =
      err instanceof UserServiceError &&
      ['VERSION_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(err.code)
  } finally {
    busy.value = false
  }
}

function onCancel() {
  if (!busy.value) emit('close')
}
</script>

<template>
  <a-modal
    open
    :title="title"
    ok-text="确认提交"
    cancel-text="取消"
    :confirm-loading="busy"
    :ok-button-props="{ danger: action === 'freeze' && !account.frozen, disabled: conflict }"
    :cancel-button-props="{ disabled: busy }"
    :closable="!busy"
    :mask-closable="false"
    @cancel="onCancel"
    @ok="submit()"
  >
    <a-typography-paragraph>
      操作对象：<strong>{{ account.nickname }}</strong>（{{ account.displayId }}）
    </a-typography-paragraph>

    <a-space v-if="error" direction="vertical" style="width: 100%; margin-top: 16px">
      <a-alert type="error" :message="error" role="alert" />
      <a-button v-if="conflict" @click="onCancel(); emit('refresh')">刷新资料并关闭</a-button>
    </a-space>

    <a-form
      ref="formRef"
      name="userAction"
      layout="vertical"
      :model="form"
      :rules="rules"
      :disabled="busy || conflict"
      :required-mark="false"
      style="margin-top: 20px"
    >
      <template v-if="action === 'change-store'">
        <a-typography-paragraph type="secondary">
          当前门店：{{ account.storeName ?? '未绑定门店' }}
        </a-typography-paragraph>
        <a-form-item name="storeId" label="新所属门店">
          <a-select
            v-model:value="form.storeId"
            show-search
            option-filter-prop="label"
            placeholder="请选择可用门店"
            :options="storeOptions"
          />
        </a-form-item>
      </template>

      <template v-if="action === 'reset-password'">
        <a-form-item name="newPassword" label="新密码">
          <a-input-password
            v-model:value="form.newPassword"
            autocomplete="new-password"
            :maxlength="32"
            placeholder="请输入6–32位无空格密码"
          />
        </a-form-item>
        <a-form-item name="confirmation" label="确认新密码">
          <a-input-password
            v-model:value="form.confirmation"
            autocomplete="new-password"
            :maxlength="32"
            placeholder="请再次输入新密码"
          />
        </a-form-item>
      </template>

      <template v-if="action === 'change-display-id'">
        <a-form-item name="prefix" label="编号前缀">
          <a-select
            v-model:value="form.prefix"
            aria-label="账号编号前缀"
            :options="userDisplayIdPrefixes.map((value) => ({ value, label: value }))"
          />
        </a-form-item>
        <a-form-item name="serial" label="4 位序号">
          <a-input
            v-model:value="form.serial"
            aria-label="账号编号序号"
            :maxlength="4"
            placeholder="0000–9999"
          />
        </a-form-item>
        <a-typography-paragraph type="secondary">
          预览新编号：<strong>{{ previewDisplayId }}</strong>
        </a-typography-paragraph>
      </template>

      <a-form-item name="reason" label="备注">
        <a-textarea
          v-model:value="form.reason"
          :rows="3"
          show-count
          :maxlength="200"
          placeholder="请填写操作原因"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

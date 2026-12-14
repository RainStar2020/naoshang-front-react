<script setup lang="ts">
import { computed, h, reactive, ref, watch } from 'vue'
import { Avatar, Button, Space, Tag, Typography, message } from 'ant-design-vue'
import type { TableColumnsType } from 'ant-design-vue'
import { useAuthStore } from '../../stores/auth'
import { hasPermission } from '../../auth/access'
import { usersService } from '../../services/users'
import type {
  UserAccount,
  UserFilterOptions,
  UserFilters,
  UserListQuery,
  UserListResult,
  UserMutation,
} from '../../types/users'
import UserActionModal from '../../components/hq/UserActionModal.vue'
import StoreBindingModal from '../../components/hq/StoreBindingModal.vue'
import UserDetailDrawer from '../../components/hq/UserDetailDrawer.vue'
import HqDataSourceAlert from '../../components/hq/HqDataSourceAlert.vue'
import { downloadCsv } from '../../utils/csv'
import { pagePagination } from '../../utils/pagination'

const auth = useAuthStore()
const token = computed(() => auth.session?.token ?? '')
const account = computed(() => auth.session?.account ?? null)
const canOperate = computed(
  () =>
    (['users:freeze', 'users:reset-password', 'users:change-store'] as const).some((permission) =>
      hasPermission(account.value, permission),
    ),
)
const canFreeze = computed(() => hasPermission(account.value, 'users:freeze'))
const canResetPassword = computed(() => hasPermission(account.value, 'users:reset-password'))
const canChangeStore = computed(() => hasPermission(account.value, 'users:change-store'))

const formRef = ref()
const filters = reactive<UserFilters>({
  keyword: '',
  regionCodes: undefined,
  tier: undefined,
  status: undefined,
})
const query = reactive<UserListQuery>({ page: 1, pageSize: 20 })
const result = ref<UserListResult | null>(null)
const options = ref<UserFilterOptions>({ stores: [], regions: [], tiers: [] })
const busy = ref(true)
const error = ref<string | null>(null)
const optionsError = ref<string | null>(null)
const refresh = ref(0)
const detailId = ref<string | null>(null)
const action = ref<{ account: UserAccount; action: UserMutation['action'] } | null>(null)
const storeBindingAccount = ref<UserAccount | null>(null)

let optionsSeq = 0
async function loadOptions() {
  const my = ++optionsSeq
  optionsError.value = null
  try {
    const data = await usersService.options(token.value)
    if (my === optionsSeq) options.value = data
  } catch (err) {
    if (my === optionsSeq)
      optionsError.value = err instanceof Error ? err.message : '筛选选项加载失败'
  }
}

let listSeq = 0
async function loadList() {
  const my = ++listSeq
  busy.value = true
  error.value = null
  result.value = null
  try {
    const data = await usersService.list(token.value, { ...query })
    if (my !== listSeq) return
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize))
    if (query.page > lastPage) query.page = lastPage
    else result.value = data
  } catch (err) {
    if (my === listSeq) error.value = err instanceof Error ? err.message : '账号列表加载失败'
  } finally {
    if (my === listSeq) busy.value = false
  }
}

watch(
  () => [token.value, refresh.value],
  () => {
    void loadOptions()
  },
  { immediate: true },
)
watch(
  () => ({ ...query }),
  () => {
    void loadList()
  },
  { immediate: true, deep: true },
)

function reload() {
  refresh.value += 1
}

function onFinish() {
  Object.assign(query, {
    page: 1,
    pageSize: query.pageSize,
    keyword: filters.keyword?.trim(),
    regionCodes: filters.regionCodes,
    tier: filters.tier,
    status: filters.status,
  })
}

function resetFilters() {
  formRef.value?.resetFields()
  Object.assign(filters, { keyword: '', regionCodes: undefined, tier: undefined, status: undefined })
  Object.assign(query, { page: 1, pageSize: 20, keyword: undefined, regionCodes: undefined, tier: undefined, status: undefined })
}

function exportUsers() {
  downloadCsv('用户账号列表', [
    ['账号 ID', '账号编号', '昵称', '手机号', '地区', '批发商身份', '状态', '所属门店', '注册时间'],
    ...(result.value?.items ?? []).map((user) => [
      user.accountId,
      user.displayId,
      user.nickname,
      user.phone,
      (user.regionNames ?? []).join(' / '),
      user.tierLabel || (user.businessContexts ?? []).map((context) => context.label).join('、'),
      user.frozen ? '冻结' : '正常',
      user.storeName || '未绑定门店',
      user.createdAt,
    ]),
  ])
}

const pagination = computed(() =>
  pagePagination({
    page: query.page,
    pageSize: query.pageSize,
    total: result.value?.total ?? 0,
    showTotal: (total: number) => `共 ${total} 个账号`,
    onChange: (page: number, pageSize: number) => {
      if (pageSize !== query.pageSize) {
        query.page = 1
        query.pageSize = pageSize
      } else {
        query.page = page
      }
    },
  }),
)

const columns = computed<TableColumnsType>(() => [
  {
    title: '用户账号',
    key: 'account',
    width: 180,
    customRender: ({ record }: { record: UserAccount }) =>
      h(Space, null, () => [
        h(Avatar, { src: record.avatarUrl ?? undefined }, () => (record.nickname || '?').slice(0, 1)),
        h(
          Button,
          {
            type: 'link',
            style: { padding: 0 },
            onClick: () => (detailId.value = record.accountId),
          },
          () => record.nickname,
        ),
      ]),
  },
  { title: '编号', dataIndex: 'displayId', width: 120 },
  { title: '手机号', dataIndex: 'phone', width: 135 },
  {
    title: '地区',
    key: 'region',
    width: 170,
    customRender: ({ record }: { record: UserAccount }) =>
      (record.regionNames ?? []).join(' / ') || '未设置',
  },
  {
    title: '批发商身份',
    key: 'identities',
    width: 190,
    customRender: ({ record }: { record: UserAccount }) => identityCell(record),
  },
  {
    title: '绑定门店',
    key: 'store',
    width: 160,
    customRender: ({ record }: { record: UserAccount }) => record.storeName || '未绑定',
  },
  {
    title: '状态',
    key: 'status',
    width: 80,
    customRender: ({ record }: { record: UserAccount }) =>
      h(Tag, { color: record.frozen ? 'red' : 'green' }, () => (record.frozen ? '冻结' : '正常')),
  },
  {
    title: '操作',
    key: 'actions',
    fixed: 'right',
    width: canOperate.value ? 265 : 80,
    customRender: ({ record }: { record: UserAccount }) => actionsCell(record),
  },
])

function identityCell(user: UserAccount) {
  const tierLabel = user.tierLabel?.trim()
  if (tierLabel) return h(Tag, () => tierLabel)
  const contexts = user.businessContexts ?? []
  if (contexts.length) {
    return h(Space, { size: [0, 4], wrap: true }, () =>
      contexts.map((context) => h(Tag, { key: context.contextId }, () => context.label)),
    )
  }
  return h(Typography.Text, { type: 'secondary' }, () => '—')
}

function actionsCell(user: UserAccount) {
  return h(Space, { size: 0, wrap: true }, () => {
    const buttons = [
      h(Button, { type: 'link', size: 'small', onClick: () => (detailId.value = user.accountId) }, () => '详情'),
    ]
    if (canFreeze.value) {
      buttons.push(
        h(
          Button,
          {
            type: 'link',
            size: 'small',
            danger: !user.frozen,
            onClick: () => (action.value = { account: user, action: 'freeze' }),
          },
          () => (user.frozen ? '解冻' : '冻结'),
        ),
      )
    }
    if (canResetPassword.value) {
      buttons.push(
        h(
          Button,
          {
            type: 'link',
            size: 'small',
            onClick: () => (action.value = { account: user, action: 'reset-password' }),
          },
          () => '重置密码',
        ),
      )
    }
    if (canChangeStore.value) {
      buttons.push(
        h(
          Button,
          { type: 'link', size: 'small', onClick: () => (storeBindingAccount.value = user) },
          () => '修改门店',
        ),
      )
    }
    return buttons
  })
}

function onStoreBindingDone() {
  storeBindingAccount.value = null
  reload()
  message.success('门店绑定已更新')
}

function onActionDone() {
  const accountId = action.value?.account.accountId
  const reset = action.value?.action === 'reset-password'
  action.value = null
  reload()
  detailId.value = accountId ?? null
  message.success(reset ? '密码已重置' : '操作已完成，详情中可查看操作记录')
}
</script>

<template>
  <a-space direction="vertical" :size="20" style="width: 100%">
    <div class="user-page-heading">
      <div>
        <a-typography-title :level="3" style="margin: 0">用户账号管理</a-typography-title>
        <a-typography-text type="secondary">
          查询家长账号、查看经营身份与 VIP 等级，处理账号状态；所属门店见详情。
        </a-typography-text>
      </div>
      <a-button :loading="busy" @click="reload()">刷新</a-button>
    </div>

    <HqDataSourceAlert
      mock-message="本模块使用内存 Mock：操作不会同步到小程序，刷新整个页面将恢复演示数据。"
    />

    <a-alert
      v-if="optionsError"
      type="error"
      :message="`地区/VIP等级选项加载失败：${optionsError}`"
    >
      <template #action>
        <a-button size="small" @click="reload()">重试</a-button>
      </template>
    </a-alert>

    <a-card :bordered="false">
      <a-form
        ref="formRef"
        name="userFilters"
        layout="vertical"
        :model="filters"
        @finish="onFinish()"
      >
        <div class="user-filter-grid">
          <a-form-item name="keyword" label="账号搜索">
            <a-input
              v-model:value="filters.keyword"
              allow-clear
              :maxlength="64"
              placeholder="手机号 / 账号编号 / 昵称"
            />
          </a-form-item>
          <a-form-item name="regionCodes" label="账号地区">
            <a-cascader
              v-model:value="filters.regionCodes"
              :options="options.regions"
              change-on-select
              allow-clear
              placeholder="省 / 市 / 区县"
              :disabled="!!optionsError"
            />
          </a-form-item>
          <a-form-item name="tier" label="VIP等级">
            <a-select
              v-model:value="filters.tier"
              allow-clear
              show-search
              option-filter-prop="label"
              placeholder="全部等级"
              :disabled="!!optionsError"
              :options="options.tiers.map((tier) => ({ value: tier.value, label: tier.label }))"
            />
          </a-form-item>
          <a-form-item name="status" label="账号状态">
            <a-select
              v-model:value="filters.status"
              allow-clear
              placeholder="全部状态"
              :options="[
                { value: 'active', label: '正常' },
                { value: 'frozen', label: '冻结' },
              ]"
            />
          </a-form-item>
        </div>
        <a-space>
          <a-button type="primary" html-type="submit">查询</a-button>
          <a-button @click="resetFilters()">重置筛选</a-button>
        </a-space>
      </a-form>
    </a-card>

    <a-card :bordered="false" title="账号列表">
      <template #extra>
        <a-space>
          <a-typography-text type="secondary">
            {{ result ? `共 ${result.total} 个账号` : '—' }}
          </a-typography-text>
          <a-button :disabled="!result?.items.length" @click="exportUsers()">导出当前表格</a-button>
        </a-space>
      </template>

      <a-alert v-if="error" type="error" show-icon :message="error">
        <template #action>
          <a-button @click="reload()">重新加载</a-button>
        </template>
      </a-alert>

      <a-table
        v-else
        row-key="accountId"
        size="middle"
        :loading="busy"
        :data-source="result?.items ?? []"
        :scroll="{ x: canOperate ? 1170 : 985 }"
        :locale="{ emptyText: '暂无符合条件的账号，请调整筛选条件' }"
        :pagination="pagination"
        :columns="columns"
      >
      </a-table>
    </a-card>

    <UserDetailDrawer
      v-if="detailId"
      :account-id="detailId"
      :token="token"
      :refresh="refresh"
      @close="detailId = null"
      @mutated="reload()"
    />

    <StoreBindingModal
      v-if="storeBindingAccount"
      :account-id="storeBindingAccount.accountId"
      :account-label="`${storeBindingAccount.nickname} · ${storeBindingAccount.phone}`"
      mode="bind"
      :token="token"
      @close="storeBindingAccount = null"
      @done="onStoreBindingDone()"
    />

    <UserActionModal
      v-if="action"
      :account="action.account"
      :action="action.action"
      :stores="options.stores"
      :token="token"
      @close="action = null"
      @refresh="reload()"
      @done="onActionDone()"
    />
  </a-space>
</template>

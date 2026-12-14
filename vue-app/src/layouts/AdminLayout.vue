<script setup lang="ts">
import { computed, h, onMounted, ref, watch, type VNode } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { App as AntApp } from 'ant-design-vue'
import {
  AccountBookOutlined,
  ApiOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BookOutlined,
  CarOutlined,
  ClusterOutlined,
  CreditCardOutlined,
  CrownOutlined,
  CustomerServiceOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  FormOutlined,
  GlobalOutlined,
  FundOutlined,
  GiftOutlined,
  HomeOutlined,
  IdcardOutlined,
  KeyOutlined,
  NotificationOutlined,
  PartitionOutlined,
  PayCircleOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  ProfileOutlined,
  ReadOutlined,
  SettingOutlined,
  ShareAltOutlined,
  ShopOutlined,
  ShoppingOutlined,
  SwapOutlined,
  TagOutlined,
  TrophyOutlined,
  TeamOutlined,
  UserOutlined,
  UsergroupAddOutlined,
  WalletOutlined,
  TransactionOutlined,
} from '@ant-design/icons-vue'
import { adminModules, visibleNavGroups, type AdminNavIconKey } from '../auth/access'
import { useAuthStore } from '../stores/auth'
import { useAccountsStore } from '../stores/accounts'
import { isMockAuth } from '../services/auth'

const auth = useAuthStore()
const accounts = useAccountsStore()
const route = useRoute()
const router = useRouter()
const { message } = AntApp.useApp()

const confirmOpen = ref(false)
const loggingOut = ref(false)

const account = computed(() => auth.session!.account)
const groups = computed(() => visibleNavGroups(account.value))
const title = computed(() => adminModules.find((item) => item.path === route.path)?.label ?? '访问权限')
const selectedKeys = computed(() => [route.path])

/** 分组标题与二级菜单项一一对应、互不复用 */
const navIcons: Record<AdminNavIconKey, () => VNode> = {
  'group-account': () => h(TeamOutlined),
  'group-learning': () => h(ReadOutlined),
  'group-codes': () => h(GiftOutlined),
  'group-commerce': () => h(ShoppingOutlined),
  'group-materials': () => h(PictureOutlined),
  'group-partner': () => h(ClusterOutlined),
  'group-costore': () => h(PartitionOutlined),
  'group-store': () => h(ShopOutlined),
  'group-revenue': () => h(FundOutlined),
  'group-finance': () => h(AccountBookOutlined),
  'group-system': () => h(SettingOutlined),
  users: () => h(UserOutlined),
  members: () => h(UsergroupAddOutlined),
  course: () => h(BookOutlined),
  columns: () => h(ProfileOutlined),
  announcements: () => h(NotificationOutlined),
  materials: () => h(PictureOutlined),
  'materials-image': () => h(PictureOutlined),
  'materials-article': () => h(FileTextOutlined),
  'materials-video': () => h(PlayCircleOutlined),
  'activation-codes': () => h(KeyOutlined),
  'software-cards': () => h(CreditCardOutlined),
  quotas: () => h(DatabaseOutlined),
  products: () => h(AppstoreOutlined),
  delivery: () => h(CarOutlined),
  orders: () => h(FileTextOutlined),
  coupons: () => h(TagOutlined),
  payments: () => h(PayCircleOutlined),
  revenue: () => h(FundOutlined),
  'revenue-partners': () => h(CrownOutlined),
  'revenue-stores': () => h(ShopOutlined),
  'revenue-agents': () => h(ApiOutlined),
  'revenue-global': () => h(GlobalOutlined),
  'revenue-founding': () => h(TrophyOutlined),
  'revenue-settlement': () => h(AuditOutlined),
  withdrawals: () => h(WalletOutlined),
  'hq-ledger': () => h(TransactionOutlined),
  'staff-roles': () => h(IdcardOutlined),
  stores: () => h(HomeOutlined),
  training: () => h(FormOutlined),
  transfers: () => h(SwapOutlined),
  partners: () => h(CrownOutlined),
  invitations: () => h(ShareAltOutlined),
  costore: () => h(PartitionOutlined),
  support: () => h(CustomerServiceOutlined),
  trace: () => h(AuditOutlined),
  agents: () => h(ApiOutlined),
}

function initialOpenKeys() {
  const active = groups.value.find((group) => group.children.some((child) => child.path === route.path))
  if (active) return [active.key]
  return groups.value.filter((group) => !group.defaultCollapsed).map((group) => group.key)
}

const openKeys = ref<string[]>(initialOpenKeys())

watch(
  () => route.path,
  () => {
    const active = groups.value.find((group) => group.children.some((child) => child.path === route.path))
    if (active && !openKeys.value.includes(active.key)) {
      openKeys.value = [...openKeys.value, active.key]
    }
  },
)

const menuItems = computed(() =>
  groups.value.map((group) => ({
    key: group.key,
    icon: navIcons[group.icon](),
    label: group.label,
    children: group.children.map((item) => ({
      key: item.path,
      icon: navIcons[item.icon](),
      label: item.label,
    })),
  })),
)

function onMenuClick({ key }: { key: string | number }) {
  if (typeof key === 'string' && key.startsWith('/')) void router.push(key)
}

async function onLogout() {
  loggingOut.value = true
  try {
    await auth.logout()
    confirmOpen.value = false
    void router.replace('/login')
  } catch {
    message.error('退出失败，请重试')
  } finally {
    loggingOut.value = false
  }
}

onMounted(() => {
  void accounts.refresh()
})
</script>

<template>
  <div class="admin-layout">
    <aside class="sidebar">
      <div class="logo">
        <div class="logo-mark">脑</div>
        <div>
          <div class="logo-name">脑商总部</div>
          <div class="logo-sub">总部管理后台</div>
        </div>
      </div>
      <nav class="side-nav" aria-label="总部模块导航">
        <a-menu
          class="side-menu"
          mode="inline"
          theme="dark"
          :selected-keys="selectedKeys"
          v-model:open-keys="openKeys"
          :items="menuItems"
          @click="onMenuClick"
        />
      </nav>
      <div class="sidebar-footer">总部后台</div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <span class="breadcrumb">总部管理 / {{ title }}</span>
        </div>
        <div class="topbar-right">
          <a-tag color="blue">总部授权</a-tag>
          <span class="avatar">{{ account.nickname.slice(0, 1) }}</span>
          <span class="admin-name">{{ account.nickname }}</span>
          <a-button v-if="!isMockAuth" @click="router.push('/session')">账号设置</a-button>
          <a-button @click="confirmOpen = true">退出登录</a-button>
        </div>
      </header>
      <main class="content">
        <router-view />
      </main>
    </div>

    <a-modal
      title="退出总部后台"
      :open="confirmOpen"
      :confirm-loading="loggingOut"
      :closable="!loggingOut"
      :mask-closable="!loggingOut"
      ok-text="退出登录"
      cancel-text="取消"
      :cancel-button-props="{ disabled: loggingOut }"
      @cancel="confirmOpen = false"
      @ok="onLogout"
    >
      <p>退出后需要重新登录。请先保存当前页面中未提交的内容。</p>
    </a-modal>
  </div>
</template>

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useAuthStore } from './auth'
import { usersService } from '../services/users'
import type { UserAccount } from '../types/users'

const PAGE_SIZE = 200

/**
 * 总部账号列表缓存。对应 React 版 accounts/AccountsProvider.tsx：
 * 登录后拉取全量账号，供各页面按 accountId 反查昵称。
 */
export const useAccountsStore = defineStore('accounts', () => {
  const auth = useAuthStore()
  const accounts = ref<UserAccount[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const byId = computed(() => {
    const map = new Map<string, UserAccount>()
    for (const account of accounts.value) {
      if (account.accountId) map.set(account.accountId, account)
    }
    return map
  })

  function getAccount(id: string | null | undefined) {
    if (!id) return undefined
    return byId.value.get(id)
  }

  async function refresh() {
    const token = auth.session?.token
    if (!token) {
      accounts.value = []
      error.value = null
      return
    }
    loading.value = true
    error.value = null
    try {
      const all: UserAccount[] = []
      let page = 1
      let total = Number.POSITIVE_INFINITY
      while (all.length < total) {
        const result = await usersService.list(token, { page, pageSize: PAGE_SIZE })
        all.push(...result.items)
        total = result.total
        if (!result.items.length) break
        page += 1
        if (page > 50) break
      }
      accounts.value = all
    } catch (err) {
      error.value = err instanceof Error ? err.message : '加载账号列表失败'
      accounts.value = []
    } finally {
      loading.value = false
    }
  }

  return { accounts, byId, loading, error, getAccount, refresh }
})

import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { authService, clearSessionCache } from '../services/auth'
import { AuthError, type HqLoginRequest, type HqSession } from '../types/auth'
import { setApiTokenProvider, setSessionExpiredHandler } from '../api/client'

const TOKEN_KEY = 'naoshang:hq:token:v1'

// axios 拦截器统一从 sessionStorage 取 token，与 React 版一致。
setApiTokenProvider(() => sessionStorage.getItem(TOKEN_KEY))

/**
 * 总部会话状态。对应 React 版 auth/AuthProvider.tsx：
 * restore / clear / login / logout 行为逐条保持一致，包括 generation 竞态计数。
 */
export const useAuthStore = defineStore('auth', () => {
  const session = ref<HqSession | null>(null)
  const loading = ref(true)
  const error = ref<string | null>(null)
  const notice = ref<string | null>(null)

  let generation = 0
  let expiryTimer: number | undefined
  let bootPromise: Promise<void> | null = null

  function clear(message: string | null = null) {
    generation += 1
    clearSessionCache()
    sessionStorage.removeItem(TOKEN_KEY)
    session.value = null
    notice.value = message
    loading.value = false
  }

  async function restore(force = false) {
    const current = ++generation
    error.value = null
    try {
      const token = sessionStorage.getItem(TOKEN_KEY)
      const result = token ? await authService.getSession(token, force) : null
      if (generation === current) session.value = result
    } catch (err) {
      if (generation !== current) return
      if (err instanceof AuthError && err.code !== 'UNAVAILABLE') clear(err.message)
      else error.value = '暂时无法验证总部会话，请重试'
    } finally {
      if (generation === current) loading.value = false
    }
  }

  async function login(input: HqLoginRequest) {
    const result = await authService.login(input)
    generation += 1
    sessionStorage.setItem(TOKEN_KEY, result.token)
    session.value = result
    notice.value = null
    error.value = null
    return result
  }

  async function logout() {
    // 先撤销服务会话，再清空客户端；失败时保留会话供重试。
    await authService.logout()
    clear()
  }

  function onFocus() {
    void restore(true)
  }

  // 会话变化时重置过期定时器，并在窗口回到前台时强制重校验。
  watch(session, (value) => {
    window.clearTimeout(expiryTimer)
    window.removeEventListener('focus', onFocus)
    if (!value) return
    const remaining = Date.parse(value.expiresAt) - Date.now()
    if (!Number.isFinite(remaining) || remaining <= 0) {
      clear('登录已过期，请重新登录')
      return
    }
    expiryTimer = window.setTimeout(() => clear('登录已过期，请重新登录'), Math.min(remaining, 2147483647))
    window.addEventListener('focus', onFocus)
  })

  /** 幂等启动：注册 401 回调、开始监听并恢复会话。路由守卫会 await 它。 */
  function boot() {
    if (!bootPromise) {
      setSessionExpiredHandler((message) => clear(message || '登录已过期，请重新登录'))
      bootPromise = restore()
    }
    return bootPromise
  }

  return { session, loading, error, notice, login, logout, retry: restore, clear, boot }
})

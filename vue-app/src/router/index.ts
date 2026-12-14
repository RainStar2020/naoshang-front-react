import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { adminModules, firstAllowedPath, hasPermission, allowedReturnPath } from '../auth/access'
import { useAuthStore } from '../stores/auth'
import type { HqPermission } from '../types/auth'
import AdminLayout from '../layouts/AdminLayout.vue'
import Login from '../pages/Login.vue'
import Forbidden from '../pages/Forbidden.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** 登录页等无需会话的路由 */
    public?: boolean
    /** 进入该路由所需的权限码，等价于 React 版 RequirePermission */
    permission?: HqPermission
    /** 只需账号 active + 总部授权 + 至少一个权限码，等价于 RequireAnyPermission */
    anyPermission?: boolean
    /** 面包屑标题 */
    label?: string
  }
}

const LiveModule = () => import('../pages/LiveModule.vue')

/** api 模式下所有业务模块统一由通用渲染器承载（与 React 版 resolvePage 一致）。 */
const moduleRoutes: RouteRecordRaw[] = adminModules
  // /revenue 在 React 版被显式重定向到 /revenue/settlement，这里同样处理
  .filter((item) => item.path !== '/revenue')
  .map((item) => ({
    path: item.path,
    name: `module:${item.path}`,
    component: LiveModule,
    meta: { permission: item.permission, label: item.label },
  }))

const homeRedirect = () => firstAllowedPath(useAuthStore().session?.account ?? null)

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: Login, meta: { public: true, label: '登录' } },
  {
    path: '/',
    component: AdminLayout,
    children: [
      { path: '', name: 'home', redirect: homeRedirect },
      ...moduleRoutes,
      { path: '/materials', redirect: '/materials/image' },
      { path: '/revenue', redirect: '/revenue/settlement' },
      { path: '/pricing', redirect: '/products' },
      { path: '/session', name: 'session', component: LiveModule, meta: { anyPermission: true, label: '账号设置' } },
      { path: '/forbidden', name: 'forbidden', component: Forbidden, meta: { label: '访问权限' } },
      { path: '/:pathMatch(.*)*', redirect: homeRedirect },
    ],
  },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

/**
 * 全局守卫，等价于 React 版 RequireSession + RequirePermission + RequireAnyPermission。
 * 首次导航会 await 会话恢复（boot 幂等），避免刷新页面时误跳登录。
 */
router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.boot()

  if (to.meta.public) {
    if (to.path === '/login' && auth.session) {
      return allowedReturnPath(to.query.from, auth.session.account)
    }
    return true
  }

  const session = auth.session
  if (!session) {
    return { path: '/login', query: to.fullPath && to.fullPath !== '/' ? { from: to.fullPath } : {} }
  }

  if (to.meta.permission && !hasPermission(session.account, to.meta.permission)) {
    return '/forbidden'
  }

  if (to.meta.anyPermission) {
    const account = session.account
    const allowed =
      !!account &&
      account.headquartersAuthorized &&
      account.status === 'active' &&
      account.permissions.length > 0
    if (!allowed) return '/forbidden'
  }

  return true
})

export default router

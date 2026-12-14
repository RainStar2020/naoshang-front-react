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

/**
 * 已迁移到专用页的路由（等价 React 版 `pages` 映射 + `dedicatedPagePaths`）。
 * 未列入的模块仍由 LiveModule 通用渲染器承载。
 */
const metaOf = (path: string) => {
  const item = adminModules.find((module) => module.path === path)
  return { permission: item?.permission, label: item?.label }
}

const dedicatedRoutes: RouteRecordRaw[] = [
  {
    path: '/revenue',
    name: 'page:/revenue',
    component: () => import('../pages/business/Revenue.vue'),
    meta: metaOf('/revenue'),
  },
  {
    path: '/revenue/settlement',
    name: 'page:/revenue/settlement',
    component: () => import('../pages/business/DividendAudit.vue'),
    meta: metaOf('/revenue/settlement'),
  },
  {
    path: '/training',
    name: 'page:/training',
    component: () => import('../pages/business/Training.vue'),
    meta: metaOf('/training'),
  },
  {
    path: '/hq-ledger',
    name: 'page:/hq-ledger',
    component: () => import('../pages/business/HqLedger.vue'),
    meta: metaOf('/hq-ledger'),
  },
  {
    path: '/transfers',
    name: 'page:/transfers',
    component: () => import('../pages/business/Transfers.vue'),
    meta: metaOf('/transfers'),
  },
  {
    path: '/users',
    name: 'page:/users',
    component: () => import('../pages/business/Users.vue'),
    meta: metaOf('/users'),
  },
  {
    path: '/withdrawals',
    name: 'page:/withdrawals',
    component: () => import('../pages/business/Withdrawals.vue'),
    meta: metaOf('/withdrawals'),
  },
  {
    path: '/support',
    name: 'page:/support',
    component: () => import('../pages/business/Support.vue'),
    meta: metaOf('/support'),
  },
  {
    path: '/trace',
    name: 'page:/trace',
    component: () => import('../pages/business/Trace.vue'),
    meta: metaOf('/trace'),
  },
]

const dedicatedPaths = new Set(dedicatedRoutes.map((item) => item.path))

/** 其余业务模块统一由通用渲染器承载（与 React 版 resolvePage 兜底一致）。 */
const moduleRoutes: RouteRecordRaw[] = adminModules
  .filter((item) => !dedicatedPaths.has(item.path))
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
      ...dedicatedRoutes,
      ...moduleRoutes,
      { path: '/materials', redirect: '/materials/image' },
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

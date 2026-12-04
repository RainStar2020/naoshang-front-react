import { getAuthMe, postAuthLogin, postAuthLogout, postAuthPassword } from '../../api/auth'
import { ApiError } from '../../api/client'
import { AuthError, hqPermissions, type HqLoginRequest, type HqPermission, type HqSession } from '../../types/auth'
import type { Admin } from '../../types/hq/auth'

const knownPermissions = new Set<string>(hqPermissions)

/** 按登录/资料回包的 hqPermissions 映射菜单权限；空数组不展开为全部菜单。 */
export function mapHqPermissions(admin: Pick<Admin, 'hqPermissions'> | { hqPermissions?: unknown }): HqPermission[] {
  const raw = admin.hqPermissions
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is HqPermission => typeof item === 'string' && knownPermissions.has(item))
}

function session(token: string, expiresAt: string, admin: Admin): HqSession {
  if (!token || admin.role !== 'admin' || !Number.isFinite(Date.parse(expiresAt))) {
    throw new AuthError('HQ_REQUIRED', '服务端返回的总部会话无效')
  }
  if (Date.parse(expiresAt) <= Date.now()) throw new AuthError('SESSION_EXPIRED', '登录已过期，请重新登录')
  return {
    token,
    expiresAt,
    account: {
      accountId: admin.adminId,
      nickname: admin.displayName,
      headquartersAuthorized: true,
      status: 'active',
      permissions: mapHqPermissions(admin),
    },
  }
}

function authError(error: unknown, login = false): never {
  if (error instanceof AuthError) throw error
  if (error instanceof ApiError) {
    const code = String(error.code)
    if (code === 'ADMIN_LOGIN_MOVED' || error.message?.includes('ADMIN_LOGIN_MOVED')) {
      throw new AuthError('SESSION_EXPIRED', error.message || '管理员登录入口已迁移，请重新登录')
    }
    if (error.code === 40100 || code === '40100' || code === 'UNAUTHORIZED' || error.status === 401) {
      throw new AuthError(login ? 'INVALID_CREDENTIALS' : 'SESSION_EXPIRED', error.message || (login ? '账号或密码不正确' : '登录已过期，请重新登录'))
    }
    if (error.code === 40300 || code === '40300' || code === 'FORBIDDEN' || error.status === 403) {
      // 登录/恢复会话时的 403 视为旧会话或无总部资格，需重新登录；写操作 40300 不走这里。
      throw new AuthError(login ? 'HQ_REQUIRED' : 'SESSION_EXPIRED', error.message || (login ? '没有总部登录权限' : '当前会话已失效，请重新登录'))
    }
  }
  throw new AuthError('UNAVAILABLE', error instanceof Error ? error.message : '暂时无法连接总部服务')
}

/** 真实总部会话适配：兼容现有登录表单与页面的 HqSession。 */
export const realAuthService = {
  async login(input: HqLoginRequest): Promise<HqSession> {
    try {
      const result = await postAuthLogin({ username: input.loginAccount, password: input.password })
      if (result.code !== 0) throw new ApiError(result)
      return session(result.data.token, result.data.expiresAt, result.data.admin)
    } catch (error) { return authError(error, true) }
  },
  async getSession(token: string, _force?: boolean): Promise<HqSession> {
    if (!token) throw new AuthError('SESSION_EXPIRED', '请先登录总部账号')
    try {
      const result = await getAuthMe(undefined, { headers: { Authorization: `Bearer ${token}` } })
      if (result.code !== 0) throw new ApiError(result)
      if (result.data.status !== 'ACTIVE') throw new AuthError('ACCOUNT_FROZEN', '总部账号已停用')
      return session(token, result.data.tokenExpiresAt, result.data)
    } catch (error) { return authError(error) }
  },
  async logout(): Promise<void> {
    try {
      const result = await postAuthLogout({})
      if (result.code !== 0) throw new ApiError(result)
    } catch (error) {
      // 服务端已撤销的会话可以直接清理本地状态。
      if (error instanceof ApiError && error.code === 40100) return
      authError(error)
    }
  },
  async changePassword(input: { oldPassword: string; newPassword: string; reason?: string }): Promise<void> {
    try {
      const result = await postAuthPassword({
        oldPassword: input.oldPassword,
        newPassword: input.newPassword,
        reason: input.reason || 'change-password',
      } as never)
      if (result.code !== 0) throw new ApiError(result)
    } catch (error) { return authError(error) }
  },
}

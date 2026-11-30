import * as api from '../../api'
import {
  StoreError,
  type StoreCatalog,
  type StoreCoach,
  type StoreDetail,
  type StoreList,
  type StoreMutation,
  type StoreOwner,
  type StoreProfile,
  type StoreQuery,
  type StoreStaffBrief,
  type StoreStatus,
} from '../../types/stores'
import { arr, asPage, bool, mapHqError, mutationBody, num, record, str, stringList, nullableStr, unwrapData } from './bridge'

function regionTriple(raw: Record<string, unknown>, kind: 'Names' | 'Codes'): [string, string, string] {
  const key = kind === 'Names' ? 'regionNames' : 'regionCodes'
  const direct = stringList(raw[key])
  if (direct.length >= 3) return [direct[0], direct[1], direct[2]]
  if (kind === 'Names') {
    const parts = [
      str(raw.provinceName || raw.province),
      str(raw.cityName || raw.city),
      str(raw.districtName || raw.district || raw.areaName),
    ].filter(Boolean)
    while (parts.length < 3) parts.push('')
    return [parts[0], parts[1], parts[2]]
  }
  const parts = [str(raw.provinceCode), str(raw.cityCode), str(raw.districtCode || raw.areaCode)].filter(Boolean)
  while (parts.length < 3) parts.push('')
  return [parts[0], parts[1], parts[2]]
}

function statusOf(raw: Record<string, unknown>): StoreStatus {
  const s = str(raw.status || raw.storeStatus, 'ACTIVE').toUpperCase()
  if (s === 'FROZEN' || s === 'CLOSED' || s === 'ACTIVE') return s
  if (raw.active === false || raw.closed === true) return 'CLOSED'
  return 'ACTIVE'
}

export function mapStoreProfile(raw: unknown): StoreProfile {
  const r = record(raw)
  return {
    storeId: str(r.storeId || r.id),
    number: str(r.number || r.code || r.storeNo),
    name: str(r.name || r.storeName, '未命名门店'),
    status: statusOf(r),
    managerName: str(r.managerName || r.manager || r.ownerName),
    managerPhone: str(r.managerPhone || r.phone || r.mobile || r.contact).match(/1\d{10}/)?.[0] || '',
    contact: str(r.contact || r.phone || r.mobile || r.managerPhone),
    address: str(r.address || r.detailAddress),
    regionNames: regionTriple(r, 'Names'),
    regionCodes: regionTriple(r, 'Codes'),
    feeAmount: num(r.feeAmount ?? r.fee ?? r.costoreFee),
    minimumFeeAmount: num(r.minimumFeeAmount ?? r.minFeeAmount ?? 698),
    storefrontAssetId: nullableStr(r.storefrontAssetId ?? r.storefrontId),
    storefrontUrl: nullableStr(r.storefrontUrl ?? r.coverUrl),
    agentId: nullableStr(r.agentId),
    agentName: nullableStr(r.agentName),
    ownerAccountId: nullableStr(r.ownerAccountId ?? r.ownerId ?? r.bossAccountId),
        ownerCount: Math.max(
      0,
      num(
        r.ownerCount ??
          r.coOwnerCount ??
          r.bossCount ??
          r.ownerTotal ??
          (Array.isArray(r.owners) ? r.owners.length : undefined) ??
          (Array.isArray(r.coOwners) ? r.coOwners.length : undefined),
      ),
    ),
    coachActive: num(r.coachActive ?? r.activeCoachCount),
    coachFrozen: num(r.coachFrozen ?? r.frozenCoachCount),
    staffTotal: num(r.staffTotal ?? r.staffCount),
    version: num(r.version, 1),
    openedAt: str(r.openedAt || r.createdAt),
    mockOnly: false,
  }
}


export function mapStoreOwner(raw: unknown): StoreOwner {
  const r = record(raw)
  const accountId = nullableStr(
    r.ownerAccount ?? r.accountId ?? r.userId ?? r.ownerAccountId ?? r.id,
  )
  const annualRaw = record(r.annualEntitlement)
  const annualEntitlement = Object.keys(annualRaw).length
    ? {
        status: str(annualRaw.status),
        expiresAt: nullableStr(annualRaw.expiresAt ?? annualRaw.expireAt),
      }
    : null
  return {
    ownerId: str(r.ownerId || r.assignmentId || r.staffId || r.id || accountId),
    accountId,
    displayId: str(r.displayId || r.number || r.code || r.loginAccount || accountId),
    name: str(r.name || r.displayName || r.nickname || r.ownerName),
    phone: str(r.ownerPhone || r.phone || r.mobile || r.contact || r.managerPhone),
    roleLabel: str(
      r.ownerIdentity || r.roleLabel || r.roleTitle || r.roleName || '合店老板',
    ),
    applyTime: nullableStr(r.applyTime ?? r.appliedAt ?? r.createdAt),
    endTime: nullableStr(r.endTime ?? r.endsAt),
    contractMonths: r.contractMonths == null ? undefined : num(r.contractMonths),
    operatingStatus: r.operatingStatus == null ? undefined : str(r.operatingStatus),
    annualEntitlement,
  }
}

function ownersFromRaw(raw: Record<string, unknown>): StoreOwner[] {
  const list = arr(
    raw.costoreOwners ??
      raw.owners ??
      raw.coOwners ??
      raw.storeOwners ??
      raw.bosses ??
      raw.ownerList,
  )
  return list.map(mapStoreOwner)
}
function mapCoach(raw: unknown): StoreCoach {
  const r = record(raw)
  const statusRaw = str(r.status, 'ACTIVE').toUpperCase()
  const status = (statusRaw === 'FROZEN' || statusRaw === 'LEFT' ? statusRaw : 'ACTIVE') as StoreCoach['status']
  const inv = str(r.invitationStatus, 'ACTIVE').toUpperCase()
  const invitationStatus = (inv === 'PENDING' || inv === 'REVOKED' ? inv : 'ACTIVE') as StoreCoach['invitationStatus']
  return {
    coachId: str(r.coachId || r.assignmentId || r.staffId || r.id),
    storeId: str(r.storeId),
    displayName: str(r.displayName || r.name),
    loginAccount: str(r.loginAccount || r.username || r.account),
    status,
    invitationStatus,
    credentialSet: bool(r.credentialSet ?? r.hasCredential, true),
    version: num(r.version, 1),
    effectiveAt: str(r.effectiveAt || r.createdAt),
    leftAt: nullableStr(r.leftAt),
  }
}

function mapStaffBrief(raw: unknown): StoreStaffBrief {
  const r = record(raw)
  return {
    assignmentId: str(r.assignmentId || r.staffId || r.id),
    displayName: str(r.displayName || r.name),
    loginAccount: str(r.loginAccount || r.username),
    roleCode: str(r.roleCode || r.role),
    roleTitle: str(r.roleTitle || r.roleName || r.roleCode || r.role),
    status: str(r.status, 'ACTIVE'),
    credentialSet: bool(r.credentialSet, true),
    version: num(r.version, 1),
  }
}

function mapAudit(raw: unknown) {
  const r = record(raw)
  return {
    operationId: str(r.operationId || r.id),
    requestId: str(r.requestId || r.idempotencyKey),
    action: str(r.action, 'save-profile') as never,
    targetId: str(r.targetId || r.storeId),
    operatorId: str(r.operatorId),
    operatorName: str(r.operatorName || r.operator),
    reason: str(r.reason),
    before: str(r.before),
    after: str(r.after),
    beforeVersion: num(r.beforeVersion),
    afterVersion: num(r.afterVersion ?? r.version),
    occurredAt: str(r.occurredAt || r.createdAt),
  }
}

function mapRegionOption(raw: unknown): StoreCatalog['regionOptions'][number] {
  const r = record(raw)
  const children = arr(r.children).map(mapRegionOption)
  return { value: str(r.value || r.code || r.id), label: str(r.label || r.name), ...(children.length ? { children } : {}) }
}

export function mapStoreCatalog(raw: unknown): StoreCatalog {
  const r = record(raw)
  return {
    agents: arr(r.agents).map((item) => {
      const row = record(item)
      return { agentId: str(row.agentId || row.id), name: str(row.name), regionLabel: str(row.regionLabel || row.regionName || row.region) }
    }),
    regionOptions: arr(r.regionOptions ?? r.regions).map(mapRegionOption),
    audit: arr(r.audit).map(mapAudit),
    mockOnly: false,
  }
}

export function mapStoreDetail(raw: unknown): StoreDetail {
  const r = record(raw)
  const storeRaw = record(r.store ?? r.profile ?? r)
  const topOwners = ownersFromRaw(r)
  const owners = topOwners.length ? topOwners : ownersFromRaw(storeRaw)
  const store = mapStoreProfile({
    ...storeRaw,
    ownerCount:
      r.costoreOwnerCount ??
      storeRaw.ownerCount ??
      storeRaw.coOwnerCount ??
      (owners.length ? owners.length : undefined),
    owners: storeRaw.owners ?? (owners.length ? owners : undefined),
  })
  if (!store.ownerCount && owners.length) store.ownerCount = owners.length
  return {
    store,
    owners,
    coaches: arr(r.coaches ?? r.brainCoaches ?? storeRaw.coaches).map(mapCoach),
    staff: arr(r.staff ?? r.assignments).map(mapStaffBrief),
    audit: arr(r.audit).map(mapAudit),
  }
}

function mapListSummary(raw: unknown, items: StoreProfile[]) {
  const r = record(raw)
  return {
    stores: num(r.stores, items.length),
    active: num(r.active, items.filter((i) => i.status === 'ACTIVE').length),
    frozen: num(r.frozen, items.filter((i) => i.status === 'FROZEN').length),
    closed: num(r.closed, items.filter((i) => i.status === 'CLOSED').length),
    coachesActive: num(r.coachesActive, items.reduce((sum, i) => sum + i.coachActive, 0)),
  }
}

export async function realStoreCatalog(): Promise<StoreCatalog> {
  try { return mapStoreCatalog(await unwrapData(await api.getStoresCatalog())) }
  catch (error) { return mapHqError(error, StoreError) }
}

export async function realStoreList(query: StoreQuery): Promise<StoreList> {
  try {
    const page = asPage(await unwrapData(await api.getStores({ ...query } as never)), query.page, query.pageSize)
    const items = page.items.map(mapStoreProfile)
    return { items, total: page.total, page: page.page, pageSize: page.pageSize, summary: mapListSummary(page.summary, items) }
  } catch (error) { return mapHqError(error, StoreError) }
}

export async function realStoreDetail(storeId: string): Promise<StoreDetail> {
  try { return mapStoreDetail(await unwrapData(await api.getStoresByStoreId({ storeId }))) }
  catch (error) { return mapHqError(error, StoreError) }
}

/** Map dedicated UI actions onto live HQ store mutate actions. */
function hqStoreAction(input: StoreMutation): string {
  const action = input.action
  if (action === 'create') return 'create'
  if (action === 'change-owner') return 'change-owner'
  if (action === 'save-profile') return 'update'
  if (action === 'set-status') {
    return input.status === 'ACTIVE' ? 'enable' : 'disable'
  }
  // coach ops are UI-only / staff-shared; still forward action name if backend ignores
  return action
}

export async function realStoreMutate(input: StoreMutation): Promise<{ detail: StoreDetail; oneTimePassword?: string; mustChangePassword?: boolean } | StoreCatalog> {
  try {
    const hqAction = hqStoreAction(input)
    const storeId = str((input as { storeId?: string }).storeId)
    const raw = record(input as never)
    const body = mutationBody({
      ...raw,
      action: hqAction,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      version: (input as { version?: number }).version,
      ...(hqAction === 'change-owner' ? { ownerAccountId: str((input as { ownerAccountId?: string }).ownerAccountId) } : {}),
      ...(hqAction === 'disable' || hqAction === 'enable' ? { status: (input as { status?: string }).status } : {}),
    })
    if (input.action === 'mark-coach-credential-reset') {
      const coachId = str((input as { coachId?: string }).coachId)
      if (!coachId) throw new StoreError('INVALID_INPUT', '缺少健脑官编号')
      const resetBody = mutationBody({
        action: 'reset-password',
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        version: input.version,
      })
      const resetData = record(await unwrapData(await api.postCoachesByCoachIdMutate({ coachId }, resetBody as never)))
      const oneTimePassword = str(resetData.oneTimePassword)
      if (!oneTimePassword) throw new StoreError('INVALID_INPUT', '重置成功但未返回一次性口令，请勿重复提交，先联系后端核对当次响应')
      return {
        detail: await realStoreDetail(storeId),
        oneTimePassword,
        mustChangePassword: resetData.mustChangePassword !== false,
      }
    }
    if (hqAction === 'create' || !storeId) {
      const data = await unwrapData(await api.postStoresMutate(body as never))
      const createdId = str(record(data).storeId || record(record(data).store).storeId || storeId)
      if (createdId) return { detail: await realStoreDetail(createdId) }
      return realStoreCatalog()
    }
    await unwrapData(await api.postStoresByStoreIdMutate({ storeId }, body as never))
    return { detail: await realStoreDetail(storeId) }
  } catch (error) { return mapHqError(error, StoreError) }
}

/** 门头照：POST /assets（purpose=storefront），返回真实 assetId 与可访问 URL。 */
export async function realStoreUpload(file: File): Promise<{ assetId: string; url: string; previewUrl: string; kind: 'image'; mockOnly: boolean }> {
  const { realUploadAsset } = await import('./assets')
  const uploaded = await realUploadAsset(file, 'storefront')
  return { assetId: uploaded.assetId, url: uploaded.url, previewUrl: uploaded.previewUrl, kind: 'image', mockOnly: false }
}

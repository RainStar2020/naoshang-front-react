import * as api from '../../api'
import { ApiError } from '../../api/client'
import {
  ASSETS_UPLOAD_UNAVAILABLE_MESSAGE,
  isAssetsUploadUnavailableError,
  isUnsupportedAssetPurposeError,
} from '../../utils/assetsUploadErrors'
import type { AssetsUploadPurpose } from '../../types/hq/assets'
import { mutationBody, record, str, unwrapData } from './bridge'

export type AssetUploadResult = {
  assetId: string
  url: string
  previewUrl: string
  kind: 'image' | 'video' | 'file'
  mockOnly: false
}

export { ASSETS_UPLOAD_UNAVAILABLE_MESSAGE, isAssetsUploadUnavailableError } from '../../utils/assetsUploadErrors'

function rethrowUploadUnavailable(error: unknown): never {
  if (isAssetsUploadUnavailableError(error)) {
    const enriched = new Error(ASSETS_UPLOAD_UNAVAILABLE_MESSAGE) as Error & { code?: unknown }
    enriched.code = error instanceof ApiError ? error.code : ((error as { code?: unknown }).code ?? 40400)
    enriched.name = 'AssetsUploadUnavailableError'
    throw enriched
  }
  throw error
}

function inferKind(file: File): AssetUploadResult['kind'] {
  const kindRaw = file.type || ''
  const kind: AssetUploadResult['kind'] = kindRaw.includes('video')
    ? 'video'
    : kindRaw.includes('image') || kindRaw.startsWith('image/')
      ? 'image'
      : 'file'
  // Preserve historical caller shape: unknown non-video types were returned as image.
  return kind === 'file' ? 'image' : kind
}

/** HQ assets: single POST /assets (multipart fields file, purpose, optional fileName). */
export async function realUploadAsset(file: File, purpose: AssetsUploadPurpose | string = 'generic'): Promise<AssetUploadResult> {
  let uploaded
  try {
    uploaded = await api.postAssets({
      file,
      purpose,
      ...(file.name ? { fileName: file.name } : {}),
    })
  } catch (error) {
    rethrowUploadUnavailable(error)
  }
  return {
    assetId: uploaded.assetId,
    url: uploaded.url,
    previewUrl: uploaded.url,
    kind: inferKind(file),
    mockOnly: false,
  }
}

/** 按顺序尝试 purpose：仅在「purpose 不被识别」时回退到下一个，其它错误原样抛出。 */
export async function realUploadAssetWithPurposeFallback(
  file: File,
  purposes: readonly string[],
): Promise<AssetUploadResult> {
  if (!purposes.length) throw new Error('上传 purpose 不能为空')
  let lastError: unknown
  for (let i = 0; i < purposes.length; i += 1) {
    try {
      return await realUploadAsset(file, purposes[i])
    } catch (error) {
      lastError = error
      if (i >= purposes.length - 1 || !isUnsupportedAssetPurposeError(error)) throw error
    }
  }
  throw lastError
}

const PROMO_MATERIAL_MAX_BYTES = 10 * 1024 * 1024
const PROMO_MATERIAL_TYPES = new Set(['image/png', 'image/jpeg'])

/** 本页图片底图须走 upload-intents + 直传 + completions；不要复用一次 POST /assets，也不要调用资料中心 /materials/assets。 */
function resolveUploadUrl(uploadUrl: string): string {
  if (/^https?:\/\//i.test(uploadUrl)) return uploadUrl
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
  return new URL(uploadUrl, origin).toString()
}

function isSameOriginUpload(uploadUrl: string): boolean {
  if (!uploadUrl) return false
  if (uploadUrl.startsWith('/')) return true
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const resolved = resolveUploadUrl(uploadUrl)
    if (origin && new URL(resolved).origin === origin) return true
  } catch {
    /* ignore */
  }
  return false
}

export async function realUploadPromoMaterialAsset(file: File, token?: string): Promise<AssetUploadResult> {
  const contentType = file.type === 'image/jpg' ? 'image/jpeg' : (file.type || '')
  if (!PROMO_MATERIAL_TYPES.has(contentType)) {
    throw new Error('底图仅支持 PNG 或 JPEG')
  }
  if (file.size > PROMO_MATERIAL_MAX_BYTES) {
    throw new Error('底图大小不能超过 10MB')
  }
  const purpose = 'promo-material'
  const intentBody = mutationBody({
    action: 'create-intent',
    reason: `upload:${purpose}`,
    idempotencyKey: `upload-${purpose}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    fileName: file.name || 'promo-material-base',
    contentType,
    size: file.size,
    purpose,
  })
  let intentRaw: unknown
  try {
    intentRaw = await unwrapData(await api.postAssetsUploadIntents(intentBody as never))
  } catch (error) {
    rethrowUploadUnavailable(error)
  }
  const intent = record(intentRaw)
  const assetId = str(intent.assetId)
  const uploadUrl = str(intent.uploadUrl)
  const method = str(intent.method, 'PUT').toUpperCase()
  if (!assetId) throw new Error('上传意图未返回 assetId')
  if (!uploadUrl) throw new Error('上传意图未返回 uploadUrl')
  const resolvedUploadUrl = resolveUploadUrl(uploadUrl)
  const headers = record(intent.headers)
  const headerInit: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (value != null && value !== '') headerInit[key] = String(value)
  }
  if (!headerInit['Content-Type'] && contentType) headerInit['Content-Type'] = contentType
  // Production may return a same-origin /api/hq/assets/:id/file fallback instead of a signed OSS URL.
  // Signed cross-origin URLs stay unchanged; only same-origin/relative uploads attach the HQ session.
  if (isSameOriginUpload(uploadUrl) && token && !headerInit.Authorization && !headerInit.authorization) {
    headerInit.Authorization = token.startsWith('Bearer ') ? token : ('Bearer ' + token)
  }
  const formFields = record(intent.formFields)
  let response: Response
  if (method === 'POST' && Object.keys(formFields).length) {
    const form = new FormData()
    for (const [key, value] of Object.entries(formFields)) form.append(key, String(value))
    form.append(str(intent.fileField, 'file'), file)
    const formHeaders: Record<string, string> = {}
    if (headerInit.Authorization) formHeaders.Authorization = headerInit.Authorization
    response = await fetch(resolvedUploadUrl, { method: 'POST', body: form, headers: formHeaders })
  } else {
    response = await fetch(resolvedUploadUrl, { method: method === 'POST' ? 'POST' : 'PUT', body: file, headers: headerInit })
  }
  if (!response.ok) throw new Error(`直传失败 HTTP ${response.status}`)
  const completeBody = mutationBody({
    action: 'complete',
    reason: `complete:${purpose}`,
    idempotencyKey: `complete-${assetId}-${Date.now()}`,
    fileName: file.name || 'promo-material-base',
    contentType,
    size: file.size,
  })
  let doneRaw: unknown
  try {
    doneRaw = await unwrapData(await api.postAssetsByAssetIdCompletions({ assetId }, completeBody as never))
  } catch (error) {
    rethrowUploadUnavailable(error)
  }
  const done = record(doneRaw)
  const url = str(done.url || done.previewUrl)
  if (!url) throw new Error('上传完成未返回资产 URL')
  const kindRaw = str(done.kind, 'image')
  const kind: AssetUploadResult['kind'] = kindRaw.includes('video') ? 'video' : 'image'
  return { assetId, url, previewUrl: str(done.previewUrl || url), kind, mockOnly: false }
}

import * as api from '../../api'
import { ColumnError, type ColumnCatalog, type ColumnChapterPublishRequest, type ColumnMutation } from '../../types/columns'
import { normalizeManagedColumn } from '../../utils/columnDraft'
import { arr, cast, mapHqError, mutationBody, record, str, unsupported, unwrapData } from './bridge'

function normalizeCatalog(raw: unknown): ColumnCatalog {
  const data = record(raw)
  return cast({
    ...data,
    columns: arr(data.columns).map((item) => normalizeManagedColumn(item)),
    products: arr(data.products),
    audit: arr(data.audit),
    accounts: arr(data.accounts),
    mockOnly: false,
  })
}

export async function realColumnCatalog() {
  try { return normalizeCatalog(await unwrapData(await api.getColumnsCatalog())) }
  catch (error) { return mapHqError(error, ColumnError) }
}

export async function realColumnRecords(columnId: string, accountId?: string) {
  try {
    const data = await unwrapData(await api.getColumnsByColumnIdRecords({ columnId }, accountId ? { accountId } as never : undefined))
    return cast(data)
  } catch (error) { return mapHqError(error, ColumnError) }
}

export async function realColumnMutation(input: ColumnMutation) {
  try {
    const action = input.action
    const columnId = str((input as { columnId?: string }).columnId || record((input as { value?: unknown }).value).columnId)
    if (!columnId) unsupported(ColumnError, input.action, '保存专栏需要 columnId（新建时由前端生成）')
    const body = mutationBody({ ...record(input as never), action, reason: input.reason, idempotencyKey: input.idempotencyKey, version: (input as any).version })
    await unwrapData(await api.postColumnsByColumnIdMutate({ columnId }, body as never))
    return realColumnCatalog()
  } catch (error) { return mapHqError(error, ColumnError) }
}

export async function realColumnPublishChapter(input: ColumnChapterPublishRequest) {
  try {
    const body = mutationBody({
      action: 'publish-chapter',
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      version: input.version,
    })
    await unwrapData(await api.postColumnsByColumnIdChaptersByChapterIdPublish(
      { columnId: input.columnId, chapterId: input.chapterId },
      body as never,
    ))
    return realColumnCatalog()
  } catch (error) { return mapHqError(error, ColumnError) }
}

export async function realColumnUpload(file: File) {
  try {
    const { realUploadAsset } = await import('./assets')
    const { isUnsupportedAssetPurposeError } = await import('../../utils/assetsUploadErrors')
    const isVideo = file.type === 'video/mp4' || file.type.startsWith('video/')
    const purpose = isVideo ? 'column-video' : 'course-cms'
    try {
      return await realUploadAsset(file, purpose)
    } catch (error) {
      if (isVideo && isUnsupportedAssetPurposeError(error)) {
        throw new ColumnError('INVALID_INPUT', '后端尚未开通专栏视频上传（purpose=column-video）。请后端按约定新增该用途后再上传 MP4，前端不会改用宣传视频用途绕过。')
      }
      return mapHqError(error, ColumnError)
    }
  } catch (error) {
    if (error instanceof ColumnError) throw error
    return mapHqError(error, ColumnError)
  }
}

export function realColumnAssetUrl(url: string) { return url }

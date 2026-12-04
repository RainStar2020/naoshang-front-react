/** 已上架商品再次「上架发布」时，后端当前会拒绝，前端用来识别并说清楚。 */

export const ALREADY_ON_SALE_REPUBLISH_MESSAGE =
  '服务端当前不允许对已上架商品再次执行上架，因此线上发布快照没有更新。已提交的草稿仍保留在服务端，不会丢失。要让线上内容跟上这次修改，需要后端允许已上架商品重新发布。'

function readErrorMessage(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    return typeof message === 'string' ? message : ''
  }
  return ''
}

/** 后端 on-shelf 在商品已是 on_sale 时返回的明确拒绝文案。 */
export function isAlreadyOnSaleRepublishError(error: unknown): boolean {
  return readErrorMessage(error).includes('该商品已上架')
}

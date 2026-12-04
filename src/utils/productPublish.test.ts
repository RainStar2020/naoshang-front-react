import { expect, it } from 'vitest'
import { ProductError } from '../types/products'
import { isAlreadyOnSaleRepublishError } from './productPublish'

it('识别后端拒绝已上架商品再次上架的文案', () => {
  expect(isAlreadyOnSaleRepublishError(new ProductError('INVALID_STATE', '该商品已上架'))).toBe(true)
  expect(isAlreadyOnSaleRepublishError('该商品已上架')).toBe(true)
  expect(isAlreadyOnSaleRepublishError({ message: '该商品已上架' })).toBe(true)
})

it('不把下架校验或其他上架失败当成再次上架拒绝', () => {
  expect(isAlreadyOnSaleRepublishError(new ProductError('INVALID_STATE', '仅已上架商品可下架'))).toBe(false)
  expect(isAlreadyOnSaleRepublishError(new ProductError('INVALID_STATE', '商品至少需要一个 SKU 才可上架'))).toBe(false)
  expect(isAlreadyOnSaleRepublishError(new ProductError('VERSION_CONFLICT', '版本冲突'))).toBe(false)
  expect(isAlreadyOnSaleRepublishError('')).toBe(false)
})

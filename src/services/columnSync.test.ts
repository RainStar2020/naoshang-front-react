import { beforeEach, expect, it, vi } from 'vitest'
import type { ColumnDraft } from '../types/columns'

let service: typeof import('./columns')['columnsService']
let mock: typeof import('./mock/columns')
let token: string
const id = 'demo-column-memory'
const base = () => ({ columnId: id, reason: '同步验收', idempotencyKey: crypto.randomUUID() })

beforeEach(async () => {
  vi.resetModules()
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  service = (await import('./columns')).columnsService
  mock = await import('./mock/columns')
  token = (await (await import('./auth')).authService.login({ loginAccount: 'hq-admin', password: 'mock-demo-password' })).token
})

const current = async () => (await service.catalog(token)).columns.find((row) => row.draft.columnId === id)!
const publicIds = () => mock.readMockColumn('account-1', id).column.chapters.map((chapter) => chapter.id + ':' + chapter.title)
const pub = (chapterId: string, version: number) => service.publishChapter(token, { ...base(), chapterId, version })

async function prepare() {
  const row = await current()
  const draft: ColumnDraft = structuredClone(row.draft)
  const edited = draft.chapters.find((chapter) => chapter.id === 'column-memory-video')!
  edited.title = '视频：改过但未再发布'
  draft.chapters = [edited, ...draft.chapters.filter((chapter) => chapter.id !== 'column-memory-video' && chapter.id !== 'column-memory-article')]
  draft.chapters.push({ ...structuredClone(draft.chapters[0]), id: 'column-memory-new', title: '新课时', publishStatus: 'draft', published: undefined })
  await service.mutate(token, { ...base(), action: 'save', value: draft, version: row.version })
  return draft
}

it('Mock：删除和排序保存后不同步，发布课程头部后同步且未再发布的修改不外发', async () => {
  const before = publicIds()
  expect(before).toEqual(['column-memory-article:图文：联想记忆入门', 'column-memory-video:视频：观察与回忆练习'])
  await prepare()
  expect(publicIds()).toEqual(before)
  const row = await current()
  await service.mutate(token, { ...base(), action: 'publish', version: row.version })
  expect(publicIds()).toEqual(['column-memory-video:视频：观察与回忆练习'])
})

it('Mock：删除和排序在发布某一节后同步，其余课时保留上次发布内容', async () => {
  const before = publicIds()
  await prepare()
  expect(publicIds()).toEqual(before)
  const row = await current()
  await pub('column-memory-new', row.version)
  expect(publicIds()).toEqual(['column-memory-video:视频：观察与回忆练习', 'column-memory-new:新课时'])
})

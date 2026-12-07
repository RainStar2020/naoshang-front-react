import { afterEach, describe, expect, it } from 'vitest'
import { AxiosHeaders } from 'axios'
import { apiClient } from '../../api/client'
import type { AnnouncementDraft, AnnouncementMutation } from '../../types/announcements'
import { mapManagedAnnouncement, realAnnouncementMutate } from './announcements'

const adapter = apiClient.defaults.adapter
afterEach(() => { apiClient.defaults.adapter = adapter })

const draft = (overrides: Partial<AnnouncementDraft> = {}): AnnouncementDraft => ({
  id: '',
  title: '测试1',
  summary: '摘要',
  content: { version: 1, format: 'nodes', nodes: [] },
  coverUrl: 'https://example.com/cover.png',
  coverAssetId: 'ast_cover_1',
  pinned: true,
  audience: ['parent', 'coach', 'agency', 'partner', 'costore'],
  publishAt: '2026-12-05T08:05:00.000Z',
  ...overrides,
})

function saveInput(value: AnnouncementDraft, version = 0): AnnouncementMutation {
  return { action: 'save', id: value.id, value, version, reason: '后台内容维护：save', idempotencyKey: 'idem-save' }
}

function command(action: 'publish' | 'offline', id = 'hqan_1', version = 1): AnnouncementMutation {
  return { action, id, version, reason: `后台内容维护：${action}`, idempotencyKey: `idem-${action}` }
}

function stubHq(inspect?: (config: { method?: string; url?: string; data?: string; headers: AxiosHeaders }) => void) {
  const posts: Array<{ url: string; body: Record<string, unknown>; reasonHeader: string | null; idemHeader: string | null }> = []
  apiClient.defaults.adapter = async (config) => {
    inspect?.(config as never)
    const url = String(config.url || '')
    const method = String(config.method || 'get').toLowerCase()
    if (method === 'post') {
      const body = JSON.parse(String(config.data || '{}')) as Record<string, unknown>
      posts.push({
        url,
        body,
        reasonHeader: config.headers.get('X-Reason') == null ? null : String(config.headers.get('X-Reason')),
        idemHeader: config.headers.get('Idempotency-Key') == null ? null : String(config.headers.get('Idempotency-Key')),
      })
      return { config, data: { code: 0, message: 'ok', data: { operationId: 'hqop_1' } }, status: 200, statusText: 'OK', headers: new AxiosHeaders() }
    }
    const data = url.includes('/catalog')
      ? { audit: [] }
      : { items: [], total: 0, page: 1, pageSize: 100 }
    return { config, data: { code: 0, message: 'ok', data }, status: 200, statusText: 'OK', headers: new AxiosHeaders() }
  }
  return posts
}

describe('real announcement mutate contract', () => {
  it('新建草稿保存走 POST /announcements/mutate，action 为 create，字段在 body 顶层', async () => {
    const posts = stubHq()
    await realAnnouncementMutate(saveInput(draft()))
    expect(posts).toHaveLength(1)
    expect(posts[0].url).toBe('/announcements/mutate')
    expect(posts[0].body.action).toBe('create')
    expect(posts[0].body).not.toHaveProperty('value')
    expect(posts[0].body).toMatchObject({
      title: '测试1',
      summary: '摘要',
      audience: ['parent', 'coach', 'agency', 'partner', 'costore'],
      coverUrl: 'https://example.com/cover.png',
      coverAssetId: 'ast_cover_1',
      pinned: true,
      publishAt: '2026-12-05T08:05:00.000Z',
      reason: '后台内容维护：save',
      idempotencyKey: 'idem-save',
      version: 0,
    })
    expect(posts[0].reasonHeader).toBe('后台内容维护：save')
    expect(posts[0].idemHeader).toBe('idem-save')
  })

  it('已有草稿保存走 POST /announcements/:id/mutate，action 为 save 而不是 update', async () => {
    const posts = stubHq()
    await realAnnouncementMutate(saveInput(draft({ id: 'hqan_1' }), 3))
    expect(posts).toHaveLength(1)
    expect(posts[0].url).toBe('/announcements/hqan_1/mutate')
    expect(posts[0].body.action).toBe('save')
    expect(posts[0].body.action).not.toBe('update')
    expect(posts[0].body).toMatchObject({
      announcementId: 'hqan_1',
      title: '测试1',
      version: 3,
      reason: '后台内容维护：save',
    })
  })

  it('发布和下线都走带 id 的 mutate，action 分别为 publish / offline，不会误发 unpublish', async () => {
    const publishPosts = stubHq()
    await realAnnouncementMutate(command('publish'))
    expect(publishPosts).toHaveLength(1)
    expect(publishPosts[0].url).toBe('/announcements/hqan_1/mutate')
    expect(publishPosts[0].body).toMatchObject({ action: 'publish', announcementId: 'hqan_1', version: 1, reason: '后台内容维护：publish' })
    expect(publishPosts[0].body).not.toHaveProperty('title')

    const offlinePosts = stubHq()
    await realAnnouncementMutate(command('offline', 'hqan_2', 4))
    expect(offlinePosts).toHaveLength(1)
    expect(offlinePosts[0].url).toBe('/announcements/hqan_2/mutate')
    expect(offlinePosts[0].body.action).toBe('offline')
    expect(offlinePosts[0].body.action).not.toBe('unpublish')
  })

  it('clears coverAssetId when coverUrl is empty and still sends pinned / publishAt', async () => {
    const posts = stubHq()
    await realAnnouncementMutate(saveInput(draft({ coverUrl: '', coverAssetId: 'ast_stale', publishAt: '2026-12-05T08:05:00.000Z' })))
    expect(posts[0].body).toMatchObject({
      coverUrl: '',
      coverAssetId: null,
      pinned: true,
      publishAt: '2026-12-05T08:05:00.000Z',
    })
  })
})

describe('announcement list/detail field mapping', () => {
  it('reads coverUrl, coverAssetId, pinned and publishAt from flat announcement DTOs', () => {
    const row = mapManagedAnnouncement({
      announcementId: 'hqan_9',
      title: '回显',
      summary: '摘要',
      content: { version: 1, format: 'nodes', nodes: [] },
      status: 'draft',
      version: 4,
      coverUrl: 'https://cdn.example/cover.png',
      coverAssetId: 'ast_9',
      pinned: true,
      publishAt: '2026-12-05T08:05:00.000Z',
    })
    expect(row.draft).toMatchObject({
      id: 'hqan_9',
      coverUrl: 'https://cdn.example/cover.png',
      coverAssetId: 'ast_9',
      pinned: true,
      publishAt: '2026-12-05T08:05:00.000Z',
    })
    expect(row.version).toBe(4)
  })
})

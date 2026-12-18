import { describe, expect, it } from 'vitest'
import { columnHasUnpublishedChanges, normalizeManagedColumn } from './columnDraft'
import { emptyContent, normalizeContent } from './richContent'

const paragraph = (text: string) => normalizeContent({
  version: 1,
  format: 'nodes',
  nodes: [{ name: 'p', attrs: {}, children: [{ type: 'text', text }] }],
})

describe('normalizeManagedColumn catalog publication shapes', () => {
  it('真实目录只返回日期时，不把 publication 误当成 column', () => {
    const managed = normalizeManagedColumn({
      draft: {
        columnId: 'col_1',
        productId: 'p1',
        title: '课程A',
        summary: '简介',
        coverUrl: 'https://example.com/a.png',
        carouselUrls: ['https://example.com/a.png'],
        content: paragraph('介绍'),
        chapters: [],
      },
      version: 3,
      status: 'published',
      publication: { publishedAt: '2026-12-01T00:00:00.000Z', offlineAt: null },
    })
    expect(managed.publication).not.toBeNull()
    expect(managed.publication!.revision).toBe(0)
    expect(managed.publication!.column.title).toBe('')
    expect(managed.publication!.column.chapters).toEqual([])
    expect(columnHasUnpublishedChanges(managed)).toBe(true)
  })

  it('完整 publication.column 时能还原快照，且无差异时不误报', () => {
    const draft = {
      columnId: 'col_1',
      productId: 'p1',
      title: '课程A',
      summary: '简介',
      coverUrl: 'https://example.com/a.png',
      carouselUrls: ['https://example.com/a.png'],
      content: paragraph('介绍'),
      chapters: [
        {
          id: 'ch1',
          title: '第1课',
          summary: '小介绍',
          type: 'article' as const,
          order: 1,
          accessibility: 'column-required' as const,
          requireMemberLevel: 'normal' as const,
          content: paragraph('正文'),
          videoUrl: '',
          posterUrl: '',
          publishStatus: 'published' as const,
          published: {
            title: '第1课',
            summary: '小介绍',
            type: 'article' as const,
            content: paragraph('正文'),
            videoUrl: '',
            posterUrl: '',
            requireMemberLevel: 'normal' as const,
          },
        },
      ],
    }
    const managed = normalizeManagedColumn({
      draft,
      version: 4,
      status: 'published',
      publication: {
        revision: 2,
        publishedAt: '2026-12-01T00:00:00.000Z',
        draftVersion: 4,
        offlineAt: null,
        column: draft,
      },
    })
    expect(managed.publication!.revision).toBe(2)
    expect(managed.publication!.column.title).toBe('课程A')
    expect(managed.publication!.column.chapters).toHaveLength(1)
    expect(columnHasUnpublishedChanges(managed)).toBe(false)
  })

  it('草稿课时未发布时标记有未发布修改', () => {
    const publishedColumn = {
      columnId: 'col_1',
      productId: 'p1',
      title: '课程A',
      summary: '简介',
      coverUrl: 'https://example.com/a.png',
      carouselUrls: ['https://example.com/a.png'],
      content: emptyContent(),
      chapters: [],
    }
    const managed = normalizeManagedColumn({
      draft: {
        ...publishedColumn,
        chapters: [
          {
            id: 'ch_new',
            title: '新课',
            summary: '',
            type: 'article',
            order: 1,
            accessibility: 'column-required',
            requireMemberLevel: 'normal',
            content: paragraph('x'),
            videoUrl: '',
            posterUrl: '',
            publishStatus: 'draft',
          },
        ],
      },
      version: 5,
      status: 'published',
      publication: {
        revision: 1,
        publishedAt: '2026-12-01T00:00:00.000Z',
        draftVersion: 4,
        column: publishedColumn,
      },
    })
    expect(columnHasUnpublishedChanges(managed)).toBe(true)
  })
})

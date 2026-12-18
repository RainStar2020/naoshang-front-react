import { useState } from 'react'
import { Alert, Button, Card, Input, Modal, Select, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { ColumnCatalog, ColumnChapter, ColumnDraft, ColumnMutation, ManagedColumn } from '../types/columns'
import { COLUMN_MEMBER_LEVEL_OPTIONS } from '../types/columns'
import { columnsService } from '../services/columns'
import { emptyContent } from '../utils/richContent'
import { chapterHasUnpublishedChanges, normalizeColumnDraft, normalizeColumnLevel, syncColumnCover } from '../utils/columnDraft'
import CmsContentEditor, { CmsAssetInput } from './CmsContentEditor'

function levelLabel(code: string) {
  return COLUMN_MEMBER_LEVEL_OPTIONS.find((item) => item.value === code)?.label ?? code
}

function ChapterEditorModal({
  open,
  chapter,
  index,
  token,
  onClose,
  onChange,
}: {
  open: boolean
  chapter: ColumnChapter
  index: number
  token: string
  onClose: () => void
  onChange: (value: Partial<ColumnChapter>) => void
}) {
  const upload = (file: File) => columnsService.upload(token, file)
  return (
    <Modal
      open={open}
      width={960}
      title={`编辑第 ${index + 1} 课时`}
      onCancel={onClose}
      onOk={onClose}
      okText="完成"
      cancelButtonProps={{ style: { display: 'none' } }}
      maskClosable={false}
      destroyOnClose={false}
    >
      <Space direction="vertical" style={{ width: '100%' }} size={12}>
        <Alert type="info" message="此处修改只写入草稿。保存课程草稿后，再点列表上的「发布课时」才会更新该课时内容；删除课时或调整顺序，要等「发布课程头部」或「发布课时」后才会同步到小程序。" />
        <label>
          课时名称
          <Input
            aria-label={`课时${index + 1}名称`}
            maxLength={80}
            value={chapter.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </label>
        <label>
          课时小介绍
          <Input.TextArea
            aria-label={`课时${index + 1}小介绍`}
            maxLength={200}
            rows={2}
            value={chapter.summary ?? ''}
            onChange={(event) => onChange({ summary: event.target.value })}
            placeholder="列表上显示的小介绍，最多 200 字"
          />
        </label>
        <Space wrap>
          <label>
            课时类型
            <Select
              aria-label={`课时${index + 1}类型`}
              style={{ width: 160, display: 'block' }}
              value={chapter.type}
              onChange={(type) => onChange({ type })}
              options={[{ value: 'article', label: '图文课时' }, { value: 'video', label: '视频课时' }]}
            />
          </label>
          <label>
            解锁会员等级
            <Select
              aria-label={`课时${index + 1}解锁等级`}
              style={{ width: 200, display: 'block' }}
              value={chapter.requireMemberLevel}
              onChange={(requireMemberLevel) => onChange({ requireMemberLevel })}
              options={COLUMN_MEMBER_LEVEL_OPTIONS}
            />
          </label>
        </Space>
        <Typography.Text type="secondary">孩子会员等级达到或高于所选等级，且专栏已激活时，才可学习该课时。</Typography.Text>
        {chapter.type === 'article' ? (
          <CmsContentEditor
            token={token}
            upload={upload}
            label={`课时${index + 1}正文`}
            value={chapter.content}
            onChange={(content) => onChange({ content })}
            mediaPolicy="full"
          />
        ) : (
          <Space direction="vertical" style={{ width: '100%' }}>
            <CmsAssetInput token={token} upload={upload} kind="video" label={`课时${index + 1}视频`} value={chapter.videoUrl} onChange={(videoUrl) => onChange({ videoUrl })} />
            <CmsAssetInput token={token} upload={upload} label={`课时${index + 1}视频封面`} value={chapter.posterUrl} onChange={(posterUrl) => onChange({ posterUrl })} />
            <CmsContentEditor
              token={token}
              upload={upload}
              label={`课时${index + 1}补充说明`}
              value={chapter.content}
              onChange={(content) => onChange({ content })}
              mediaPolicy="full"
            />
          </Space>
        )}
      </Space>
    </Modal>
  )
}

export default function ColumnEditor({
  column,
  catalog: _catalog,
  token,
  onClose,
  onSave,
  onPublishChapter,
}: {
  column: ManagedColumn | null
  catalog: ColumnCatalog
  token: string
  onClose: () => void
  onSave: (request: ColumnMutation) => void
  onPublishChapter?: (chapterId: string) => void
}) {
  const [draft, setDraft] = useState<ColumnDraft>(() => normalizeColumnDraft(
    column?.draft ?? {
      columnId: crypto.randomUUID(),
      productId: '',
      title: '',
      summary: '',
      coverUrl: '',
      carouselUrls: [],
      content: emptyContent(),
      chapters: [],
    },
  ))
  const [error, setError] = useState<string | null>(null)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const upload = (file: File) => columnsService.upload(token, file)
  const change = (value: Partial<ColumnDraft>) => setDraft((current) => ({ ...current, ...value }))
  const chapterChange = (index: number, value: Partial<ColumnChapter>) => {
    setDraft((current) => ({
      ...current,
      chapters: current.chapters.map((chapter, i) => (i === index ? { ...chapter, ...value } : chapter)),
    }))
  }
  const move = (index: number, delta: number) => {
    setDraft((current) => {
      const chapters = [...current.chapters]
      const target = index + delta
      if (target < 0 || target >= chapters.length) return current
      ;[chapters[index], chapters[target]] = [chapters[target], chapters[index]]
      return { ...current, chapters }
    })
  }
  const setCarousel = (carouselUrls: string[]) => {
    const next = carouselUrls.slice(0, 5)
    change({ carouselUrls: next, coverUrl: syncColumnCover(next, '') })
  }
  const save = () => {
    if (!draft.title.trim()) { setError('请填写专栏课程名称'); return }
    if ((draft.summary ?? '').length > 500) { setError('课程简介最多 500 字'); return }
    if ((draft.carouselUrls ?? []).length > 5) { setError('轮播图最多 5 张'); return }
    for (const [index, chapter] of draft.chapters.entries()) {
      if ((chapter.summary ?? '').length > 200) {
        setError(`第 ${index + 1} 课时小介绍最多 200 字`)
        return
      }
    }
    const value: ColumnDraft = {
      ...draft,
      title: draft.title.trim(),
      productId: draft.productId || column?.draft.productId || '',
      coverUrl: syncColumnCover(draft.carouselUrls ?? [], draft.coverUrl),
      carouselUrls: (draft.carouselUrls ?? []).filter(Boolean).slice(0, 5),
      chapters: draft.chapters.map((chapter, index) => ({
        ...chapter,
        order: index + 1,
        accessibility: 'column-required',
        requireMemberLevel: normalizeColumnLevel(chapter.requireMemberLevel),
        summary: (chapter.summary ?? '').slice(0, 200),
        publishStatus: chapter.publishStatus ?? 'draft',
      })),
    }
    setError(null)
    onSave({ action: 'save', columnId: value.columnId, version: column?.version ?? 1, value, reason: '', idempotencyKey: '' })
  }

  const chapterColumns: ColumnsType<ColumnChapter & { index: number }> = [
    {
      title: '课时',
      key: 'order',
      width: 90,
      render: (_, row) => `第 ${row.index + 1} 课`,
    },
    {
      title: '小介绍',
      key: 'summary',
      ellipsis: true,
      render: (_, row) => row.summary?.trim() || row.title || <Typography.Text type="secondary">未填写</Typography.Text>,
    },
    {
      title: '解锁等级',
      key: 'level',
      width: 150,
      render: (_, row) => levelLabel(row.requireMemberLevel),
    },
    {
      title: '发布状态',
      key: 'status',
      width: 140,
      render: (_, row) => {
        const status = row.publishStatus ?? 'published'
        const dirty = chapterHasUnpublishedChanges(row)
        return (
          <Space size={4} wrap>
            <Tag color={status === 'published' ? 'green' : 'default'}>{status === 'published' ? '已发布' : '未发布'}</Tag>
            {dirty && <Tag color="orange">有未发布修改</Tag>}
          </Space>
        )
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 320,
      render: (_, row) => (
        <Space size={0} wrap>
          <Button type="link" size="small" disabled={row.index === 0} onClick={() => move(row.index, -1)}>上移</Button>
          <Button type="link" size="small" disabled={row.index === draft.chapters.length - 1} onClick={() => move(row.index, 1)}>下移</Button>
          <Button type="link" size="small" onClick={() => setEditingIndex(row.index)}>编辑</Button>
          <Button
            type="link"
            size="small"
            disabled={!column || !onPublishChapter}
            onClick={() => onPublishChapter?.(row.id)}
          >
            发布课时
          </Button>
          <Button
            type="link"
            size="small"
            danger
            onClick={() => setDraft((current) => ({ ...current, chapters: current.chapters.filter((_, i) => i !== row.index) }))}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ]

  const tableData = draft.chapters.map((chapter, index) => ({ ...chapter, index }))

  return (
    <Modal
      open
      width={1100}
      title={column ? '编辑专栏课程' : '新建专栏课程'}
      onCancel={onClose}
      onOk={save}
      okText="核对并保存"
      cancelText="取消"
      maskClosable={false}
    >
      {error && <Alert type="error" message={error} style={{ marginTop: 12 }} />}
      <Alert
        type="info"
        style={{ marginTop: 12 }}
        message="上半部分编辑课程名称、简介与轮播图；下半部分管理课时列表。保存只写草稿；「发布课时」按单节发布，「发布课程头部」发布名称/简介/轮播/介绍并恢复上架。"
      />

      <Card size="small" title="课程信息" style={{ marginTop: 16 }}>
        <div className="cms-form-grid">
          <label style={{ gridColumn: 'span 2' }}>
            课程名称
            <Input aria-label="课程名称" value={draft.title} maxLength={60} onChange={(event) => change({ title: event.target.value })} />
          </label>
        </div>
        <Typography.Title level={5} style={{ marginTop: 16 }}>课程简介</Typography.Title>
        <Input.TextArea aria-label="课程简介" value={draft.summary} maxLength={500} rows={2} onChange={(event) => change({ summary: event.target.value })} />
        <Typography.Title level={5}>轮播图（最多 5 张）</Typography.Title>
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>没有单独封面时，使用轮播第一张作为封面。</Typography.Text>
        <Space direction="vertical" style={{ width: '100%' }}>
          {(draft.carouselUrls ?? []).map((url, index) => (
            <div key={`carousel-${index}`}>
              <CmsAssetInput
                token={token}
                upload={upload}
                label={`轮播图${index + 1}`}
                value={url}
                onChange={(next) => setCarousel((draft.carouselUrls ?? []).map((item, i) => (i === index ? next : item)))}
              />
              <Button size="small" danger style={{ marginTop: 4 }} onClick={() => setCarousel((draft.carouselUrls ?? []).filter((_, i) => i !== index))}>移除</Button>
            </div>
          ))}
          <Button disabled={(draft.carouselUrls ?? []).length >= 5} onClick={() => setCarousel([...(draft.carouselUrls ?? []), ''])}>添加轮播图</Button>
        </Space>
        <Typography.Title level={5}>课程介绍</Typography.Title>
        <CmsContentEditor token={token} upload={upload} label="课程介绍" value={draft.content} onChange={(content) => change({ content })} mediaPolicy="full" />
      </Card>

      <Card
        size="small"
        title="课时列表"
        style={{ marginTop: 16 }}
        extra={<Button onClick={() => setDraft((current) => ({
          ...current,
          chapters: [...current.chapters, {
            id: crypto.randomUUID(),
            title: '',
            summary: '',
            type: 'article' as const,
            order: current.chapters.length + 1,
            accessibility: 'column-required' as const,
            requireMemberLevel: 'normal' as const,
            content: emptyContent(),
            videoUrl: '',
            posterUrl: '',
            publishStatus: 'draft' as const,
          }],
        }))}>添加课时</Button>}
      >
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={tableData}
          columns={chapterColumns}
          locale={{ emptyText: '暂无课时，请添加' }}
        />
      </Card>

      {editingIndex != null && draft.chapters[editingIndex] && (
        <ChapterEditorModal
          open
          chapter={draft.chapters[editingIndex]}
          index={editingIndex}
          token={token}
          onClose={() => setEditingIndex(null)}
          onChange={(value) => chapterChange(editingIndex, value)}
        />
      )}
    </Modal>
  )
}

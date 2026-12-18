import { useEffect, useState } from 'react'
import { Alert, Button, Card, Input, Modal, Space, Table, Tabs, Tag, Typography, message } from 'antd'
import { useAuth } from '../auth/AuthProvider'
import { hasPermission } from '../auth/access'
import { columnsService } from '../services/columns'
import { ColumnError, type ColumnCatalog, type ColumnMutation, type ManagedColumn } from '../types/columns'
import ColumnEditor from '../components/ColumnEditor'
import ColumnRecordsDrawer from '../components/ColumnRecordsDrawer'
import { ContentPreview } from '../utils/richContent'
import { formatUserDate } from '../components/UserDetailDrawer'
import HqDataSourceAlert from '../components/HqDataSourceAlert'
import { pagePaginationDefaults } from '../utils/pagination'
import { columnHasUnpublishedChanges } from '../utils/columnDraft'

const labels = { save: '保存课程草稿', publish: '发布课程头部', offline: '下线课程', 'publish-chapter': '发布课时' } as const

type PendingAction =
  | ColumnMutation
  | { action: 'publish-chapter'; columnId: string; chapterId: string; version: number; reason: string; idempotencyKey: string }

function Preview({ column, close }: { column: ManagedColumn; close: () => void }) {
  const [published, setPublished] = useState(false)
  const draft = published ? column.publication!.column : column.draft
  const covers = (draft.carouselUrls?.length ? draft.carouselUrls : draft.coverUrl ? [draft.coverUrl] : []).filter(Boolean)
  return <Modal open width={850} title="专栏课程预览" footer={null} onCancel={close}><Space direction="vertical" style={{ width: '100%' }}>
    <Space><Button onClick={() => setPublished(false)}>当前草稿</Button><Button disabled={!column.publication} onClick={() => setPublished(true)}>发布快照</Button></Space>
    <Alert type="info" message={`${published ? '发布快照' : '当前草稿'}：总部内容预览；学习端仍须校验发布状态、专栏激活与课时会员等级。`} />
    <Typography.Title level={3}>{draft.title}</Typography.Title><p>{draft.summary}</p>
    {covers.length > 0 && <Space wrap>{covers.map((url) => <img key={url} alt="课程轮播" src={columnsService.resolveAsset(url)} style={{ maxWidth: 220, maxHeight: 140, objectFit: 'cover' }} />)}</Space>}
    <ContentPreview value={draft.content} resolveUrl={columnsService.resolveAsset} />
    <Tabs items={(draft.chapters ?? []).map((chapter, index) => ({ key: chapter.id, label: `${index + 1}. ${chapter.title || chapter.summary || '未命名'}`, children: <Space direction="vertical" style={{ width: '100%' }}><Typography.Text type="secondary">{chapter.summary || '无小介绍'} · 解锁：{chapter.requireMemberLevel}</Typography.Text>{chapter.type === 'article' ? <ContentPreview value={chapter.content} resolveUrl={columnsService.resolveAsset} /> : chapter.videoUrl === 'https://mock-assets.invalid/demo-column-video' || !chapter.videoUrl ? <Typography.Text type="secondary">暂无视频</Typography.Text> : <video controls src={columnsService.resolveAsset(chapter.videoUrl)} poster={columnsService.resolveAsset(chapter.posterUrl)} style={{ maxWidth: '100%' }} />}</Space> }))} />
  </Space></Modal>
}

export default function Columns() {
  const { session } = useAuth(); const { token, account } = session!
  const edit = hasPermission(account, 'columns:edit'), publish = hasPermission(account, 'columns:publish')
  const [catalog, setCatalog] = useState<ColumnCatalog | null>(null), [error, setError] = useState(''), [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(true)
  const [keyword, setKeyword] = useState(''), [editor, setEditor] = useState<ManagedColumn | 'new' | null>(null), [preview, setPreview] = useState<ManagedColumn | null>(null), [records, setRecords] = useState<ManagedColumn | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null), [reason, setReason] = useState(''), [submitError, setSubmitError] = useState(''), [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false)
  const [api, holder] = message.useMessage()
  useEffect(() => { let alive = true; setLoading(true); setError(''); columnsService.catalog(token).then(value => { if (alive) setCatalog(value) }).catch(err => { if (alive) setError(err.message) }).finally(() => { if (alive) setLoading(false) }); return () => { alive = false } }, [token, refresh])
  const request = (value: PendingAction) => { setPending({ ...value, idempotencyKey: crypto.randomUUID() }); setReason(''); setSubmitError(''); setBlocked(false) }
  const confirm = async () => {
    if (!pending) return
    setBusy(true)
    try {
      if (pending.action === 'publish-chapter') {
        await columnsService.publishChapter(token, { columnId: pending.columnId, chapterId: pending.chapterId, version: pending.version, reason: `后台内容维护：发布课时`, idempotencyKey: pending.idempotencyKey })
        api.success('课时已发布')
      } else {
        await columnsService.mutate(token, { ...pending, reason: `后台内容维护：${pending.action}` })
        api.success(pending.action === 'save' ? '课程已保存' : pending.action === 'publish' ? '课程头部已发布' : pending.action === 'offline' ? '课程已下线' : '课程操作已完成')
      }
      setCatalog(await columnsService.catalog(token))
      setPending(null)
      setEditor(null)
    }
    catch (err) { setSubmitError(err instanceof Error ? err.message : '结果未知，请保留请求号重试'); setBlocked(err instanceof ColumnError && ['VERSION_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(err.code)) }
    finally { setBusy(false) }
  }
  const pendingTitle = pending
    ? pending.action === 'save'
      ? pending.value.title
      : pending.action === 'publish-chapter'
        ? catalog?.columns.find(row => row.draft.columnId === pending.columnId)?.draft.chapters.find(ch => ch.id === pending.chapterId)?.title
          || catalog?.columns.find(row => row.draft.columnId === pending.columnId)?.draft.title
        : catalog?.columns.find(row => row.draft.columnId === pending.columnId)?.draft.title
    : ''
  return <Space direction="vertical" size={20} style={{ width: '100%' }}>{holder}
    <div className="user-page-heading"><div><Typography.Title level={3} style={{ margin: 0 }}>专栏课程</Typography.Title><Typography.Text type="secondary">单独的课程内容：编辑名称、简介、轮播图与课时；按课时发布，课程头部发布可恢复上架。学习进度由小程序写入，本页不录入。</Typography.Text></div><Button loading={loading} onClick={() => setRefresh(value => value + 1)}>刷新</Button></div>
    <HqDataSourceAlert mockMessage="内存Mock：整页刷新恢复数据；上传仅本页预览，发布不会同步小程序。章节ID稳定、进度按账号隔离；可复购不重置授权/进度。" />{error && <Alert type="error" message={error} />}
    <Tabs items={[{ key: 'catalog', label: '专栏目录', children: <Card loading={loading} title="课程与课时" extra={edit && <Button type="primary" onClick={() => setEditor('new')}>新建课程</Button>}>
      <Input aria-label="搜索课程" placeholder="搜索课程名称" allowClear value={keyword} onChange={event => setKeyword(event.target.value)} style={{ width: 300, marginBottom: 20 }} />
      <Table<ManagedColumn> rowKey={row => row.draft.columnId} dataSource={catalog?.columns.filter(row => row.draft.title.includes(keyword))} scroll={{ x: 980 }} pagination={pagePaginationDefaults} columns={[
        { title: '课程', key: 'name', render: (_, row) => <strong>{row.draft.title}</strong> },
        { title: '课时数', key: 'chapters', width: 80, render: (_, row) => (row.draft.chapters ?? []).length },
        { title: '状态', key: 'status', width: 100, render: (_, row) => <Tag color={row.status === 'published' ? 'green' : 'default'}>{{ published: '已发布', draft: '草稿', offline: '已下线' }[row.status]}</Tag> }, { title: '版本', key: 'version', width: 80, render: (_, row) => `V${row.version}` }, { title: '修订', key: 'revision', width: 80, render: (_, row) => `R${row.publication?.revision ?? 0}` }, { title: '备注', key: 'flags', width: 120, render: (_, row) => columnHasUnpublishedChanges(row) ? <Tag color="orange">有未发布修改</Tag> : null },
        { title: '操作', key: 'action', width: 400, render: (_, row) => <Space size={0} wrap><Button type="link" onClick={() => setPreview(row)}>预览</Button>{edit && <Button type="link" onClick={() => setEditor(row)}>编辑课程</Button>}{publish && <><Button type="link" onClick={() => request({ action: 'publish', columnId: row.draft.columnId, version: row.version, reason: '', idempotencyKey: '' })}>发布课程头部</Button>{row.status === 'published' && <Button type="link" danger onClick={() => request({ action: 'offline', columnId: row.draft.columnId, version: row.version, reason: '', idempotencyKey: '' })}>下线</Button>}</>}{hasPermission(account, 'columns:records') && <Button type="link" onClick={() => setRecords(row)}>账号与学习记录</Button>}</Space> },
      ]} />
    </Card> }, { key: 'audit', label: `操作记录（${catalog?.audit.length ?? 0}）`, children: <Table rowKey="operationId" dataSource={catalog?.audit} scroll={{ x: 850 }} pagination={pagePaginationDefaults} columns={[{ title: '操作', key: 'action', render: (_, row) => labels[row.action] ?? row.action }, { title: '专栏', dataIndex: 'columnId' }, { title: '课时', key: 'chapter', render: (_, row) => row.chapterId || '-' }, { title: '变更前版本', key: 'bv', render: (_, row) => `V${row.beforeVersion}` }, { title: '变更后版本', key: 'av', render: (_, row) => `V${row.afterVersion}` }, { title: '原因', dataIndex: 'reason' }, { title: '请求号', dataIndex: 'requestId' }, { title: '操作人', dataIndex: 'operatorName' }, { title: '时间', key: 'time', render: (_, row) => formatUserDate(row.occurredAt) }]} /> }]} />
    {catalog && editor && <ColumnEditor column={editor === 'new' ? null : editor} catalog={catalog} token={token} onClose={() => setEditor(null)} onSave={request} onPublishChapter={publish && editor !== 'new' ? (chapterId) => request({ action: 'publish-chapter', columnId: editor.draft.columnId, chapterId, version: editor.version, reason: '', idempotencyKey: '' }) : undefined} />}{preview && <Preview column={preview} close={() => setPreview(null)} />}{catalog && records && <ColumnRecordsDrawer column={records} catalog={catalog} token={token} onClose={() => setRecords(null)} />}
    {pending && <Modal open title={labels[pending.action]} onCancel={() => { if (!busy) setPending(null) }} onOk={() => void confirm()} confirmLoading={busy} okText="确认操作" cancelText="返回修改" maskClosable={false} cancelButtonProps={{ disabled: busy }} okButtonProps={{ disabled: blocked }}>
      <p>对象：{pendingTitle}</p>
      <Alert type={pending.action === 'offline' ? 'warning' : 'info'} message={pending.action === 'save' ? '仅保存草稿。课程头部需点「发布课程头部」；单个课时需点「发布课时」。删除课时或调整课时顺序，也要等「发布课程头部」或「发布课时」后才会同步到小程序。' : pending.action === 'offline' ? '下线后小程序不再显示该课程；保留账号授权、订单与学习进度。重新发布课程头部后恢复显示。' : pending.action === 'publish-chapter' ? '仅发布这一节已保存的课时草稿；不会自动恢复已下线课程。同时按已保存草稿同步已发布课时的删除与排序，其余课时内容不变。' : '发布课程名称、简介、封面、轮播与介绍；若课程已下线则恢复上架。不会把全部课时一次发布。同时按已保存草稿同步已发布课时的删除与排序，不发布课时内容。'} />
      {submitError && <Alert type="error" message={submitError} />}{blocked && <Button onClick={() => { setPending(null); setEditor(null); setRefresh(value => value + 1) }}>关闭并刷新</Button>}
    </Modal>}
  </Space>
}

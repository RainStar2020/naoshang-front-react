import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { useLocation } from 'react-router-dom'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd'
import CmsContentEditor from '../components/CmsContentEditor'
import SummaryTable from '../components/SummaryTable'
import { useAuth } from '../auth/AuthProvider'
import { hasPermission } from '../auth/access'
import { promoMaterialService } from '../services/promo-materials'
import {
  DEFAULT_SHARE_URL_TEMPLATE,
  PromoMaterialError,
  type PromoMaterialAction,
  type PromoMaterialCatalog,
  type PromoMaterialDetail,
  type PromoMaterialMutation,
  type PromoMaterialStatus,
  type PromoMaterialTemplate,
  type PromoMaterialType,
  type QrFillRegion,
} from '../types/promo-materials'
import type { RichContent } from '../types/cms'
import { emptyContent } from '../utils/richContent'
import {
  dataUrlToFile,
  isLocalMediaUrl,
  readFileAsDataUrl,
} from '../utils/productDraftCache'
import {
  ASSETS_UPLOAD_UNAVAILABLE_MESSAGE,
  isAssetsUploadUnavailableError,
} from '../utils/assetsUploadErrors'
import { pagePagination } from '../utils/pagination'

const statusLabel: Record<PromoMaterialStatus, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  OFFLINE: '已下线',
}
const statusColor: Record<PromoMaterialStatus, string> = {
  DRAFT: 'default',
  PUBLISHED: 'success',
  OFFLINE: 'warning',
}
const typeLabel: Record<PromoMaterialType, string> = {
  image: '图片',
  article: '图文',
  video: '视频',
}

function defaultShareTemplate(catalog?: PromoMaterialCatalog | null) {
  const fromInvite = catalog?.inviteUrlTemplateDefault?.trim()
  const fromShare = catalog?.shareUrlTemplateDefault?.trim()
  return fromInvite || fromShare || DEFAULT_SHARE_URL_TEMPLATE
}

function partnerOpsLabel(row: PromoMaterialTemplate): string {
  const ops = row.partnerOperations ?? []
  if (!ops.length) return '（未发布）'
  const text = ops.join(', ')
  if (row.type === 'article' || row.type === 'video') {
    return `${text}（copy-link 对象是内容页链，不是邀请注册链）`
  }
  return text
}

const PROMO_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg'])
const PROMO_IMAGE_MAX_BYTES = 10 * 1024 * 1024

function regionStyle(region: QrFillRegion): CSSProperties {
  return {
    position: 'absolute',
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.width * 100}%`,
    height: `${region.height * 100}%`,
    border: '2px dashed #2f6bff',
    background: 'rgba(47,107,255,0.18)',
    boxSizing: 'border-box',
    pointerEvents: 'none',
  }
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n))
}

function normalizeSquareRegion(x0: number, y0: number, x1: number, y1: number): QrFillRegion {
  const left = Math.min(x0, x1)
  const top = Math.min(y0, y1)
  const rawSide = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 0.04)
  const side = Math.min(rawSide, 1 - left, 1 - top, 1)
  return {
    x: Number(clamp01(left).toFixed(4)),
    y: Number(clamp01(top).toFixed(4)),
    width: Number(side.toFixed(4)),
    height: Number(side.toFixed(4)),
  }
}

/** 在底图上拖拽框选唯一正方形二维码区（归一化 0–1）。 */
function ImageQrRegionPicker({
  imageUrl,
  value,
  onChange,
}: {
  imageUrl: string
  value: QrFillRegion | null
  onChange: (region: QrFillRegion) => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const [draft, setDraft] = useState<QrFillRegion | null>(null)

  const toNorm = (e: ReactMouseEvent | MouseEvent) => {
    const el = boxRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return {
      x: clamp01((e.clientX - rect.left) / Math.max(rect.width, 1)),
      y: clamp01((e.clientY - rect.top) / Math.max(rect.height, 1)),
    }
  }

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return
      const cur = toNorm(e)
      setDraft(normalizeSquareRegion(dragRef.current.x, dragRef.current.y, cur.x, cur.y))
    }
    const onUp = (e: MouseEvent) => {
      if (!dragRef.current) return
      const cur = toNorm(e)
      const next = normalizeSquareRegion(dragRef.current.x, dragRef.current.y, cur.x, cur.y)
      dragRef.current = null
      setDraft(null)
      onChange(next)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [onChange])

  const live = draft ?? value

  return (
    <Space direction="vertical" size={8} style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        在底图上按住拖拽框选正方形区域（后续用户端二维码落点）。也可下方微调坐标。
      </Typography.Text>
      <div
        ref={boxRef}
        onMouseDown={(e) => {
          e.preventDefault()
          dragRef.current = toNorm(e)
          setDraft(normalizeSquareRegion(dragRef.current.x, dragRef.current.y, dragRef.current.x, dragRef.current.y))
        }}
        style={{
          position: 'relative',
          display: 'inline-block',
          maxWidth: '100%',
          cursor: 'crosshair',
          userSelect: 'none',
          borderRadius: 8,
          overflow: 'hidden',
          border: '1px solid #e5eaf3',
        }}
      >
        <img src={imageUrl} alt="底图" draggable={false} style={{ maxWidth: '100%', display: 'block', maxHeight: 420 }} />
        {live && live.width > 0 && <div style={regionStyle(live)} />}
      </div>
      <Space wrap>
        <span>x</span>
        <InputNumber
          min={0}
          max={1}
          step={0.01}
          value={value?.x}
          onChange={(v) => {
            const x = Number(v) || 0
            const side = value?.width ?? 0.2
            onChange({ x, y: value?.y ?? 0.7, width: side, height: side })
          }}
        />
        <span>y</span>
        <InputNumber
          min={0}
          max={1}
          step={0.01}
          value={value?.y}
          onChange={(v) => {
            const y = Number(v) || 0
            const side = value?.width ?? 0.2
            onChange({ x: value?.x ?? 0.7, y, width: side, height: side })
          }}
        />
        <span>边长</span>
        <InputNumber
          min={0.04}
          max={1}
          step={0.01}
          value={value?.width}
          onChange={(v) => {
            const side = Number(v) || 0.04
            onChange({ x: value?.x ?? 0.7, y: value?.y ?? 0.7, width: side, height: side })
          }}
        />
      </Space>
    </Space>
  )
}

function VideoH5Preview({ mediaUrl, posterUrl }: { mediaUrl: string; posterUrl?: string | null }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 12,
        alignItems: 'stretch',
        border: '1px solid #e5eaf3',
        borderRadius: 10,
        padding: 12,
        background: '#f7f9fc',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, background: '#111', borderRadius: 8, overflow: 'hidden', minHeight: 160 }}>
        {mediaUrl ? (
          <video src={mediaUrl} poster={posterUrl || undefined} controls style={{ width: '100%', maxHeight: 220, display: 'block' }} />
        ) : (
          <div style={{ color: '#fff', padding: 24, textAlign: 'center' }}>中间视频区</div>
        )}
      </div>
      <div
        style={{
          width: 120,
          flexShrink: 0,
          border: '1px dashed #2f6bff',
          borderRadius: 8,
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          padding: 8,
          textAlign: 'center',
        }}
      >
        <Button type="primary" size="small">聊天框</Button>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          点开展示用户二维码（非烧录进 MP4）
        </Typography.Text>
      </div>
    </div>
  )
}

function ArticleQrSlotPreview({ enabled }: { enabled: boolean }) {
  return (
    <div
      style={{
        marginTop: 12,
        padding: 16,
        border: enabled ? '2px dashed #2f6bff' : '2px dashed #d0d7e5',
        borderRadius: 8,
        background: enabled ? 'rgba(47,107,255,0.06)' : '#fafafa',
        textAlign: 'center',
      }}
    >
      <Typography.Text type={enabled ? undefined : 'secondary'}>
        {enabled ? '末尾唯一二维码预留位（预览占位，非合成终图）' : '未启用末尾二维码预留位 — 不可发布'}
      </Typography.Text>
    </div>
  )
}

type ListSummary = {
  templates: number
  draft: number
  published: number
  offline: number
  imageWithRegion: number
  videoH5: number
  missingQrRegion: number
}

const pageMeta: Record<PromoMaterialType, { title: string; subtitle: string }> = {
  image: {
    title: '图片素材',
    subtitle: '维护图片模板；上传底图并框选唯一正方形二维码填充区后可发布。',
  },
  article: {
    title: '图文素材',
    subtitle: '维护图文模板；正文末尾启用唯一二维码预留位后可发布。对外分享走内容页，邀请注册链只表示二维码指向的注册页。',
  },
  video: {
    title: '视频素材',
    subtitle: '维护视频互动 H5 模板，不烧录二维码。对外分享走内容页；邀请注册链只表示二维码指向的注册页。',
  },
}

function materialTypeFromPath(pathname: string): PromoMaterialType {
  if (pathname.endsWith('/article')) return 'article'
  if (pathname.endsWith('/video')) return 'video'
  return 'image'
}

function readImageNaturalSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height })
    img.onerror = () => reject(new Error('无法读取图片尺寸'))
    img.src = url
  })
}

export default function Materials() {
  const { session } = useAuth()
  const location = useLocation()
  const type = materialTypeFromPath(location.pathname)
  const meta = pageMeta[type]
  const token = session?.token ?? ''
  const canEdit = hasPermission(session?.account ?? null, 'materials:edit')

  const [catalog, setCatalog] = useState<PromoMaterialCatalog | null>(null)
  const [items, setItems] = useState<PromoMaterialTemplate[]>([])
  const [summary, setSummary] = useState<ListSummary | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<PromoMaterialStatus | undefined>()
  const [loading, setLoading] = useState(false)
  const [detail, setDetail] = useState<PromoMaterialDetail | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  /** 图片新建：info → qr；图文/视频仍走 form。 */
  const [createStep, setCreateStep] = useState<'pick-type' | 'form' | 'info' | 'qr'>('form')
  const [editing, setEditing] = useState<PromoMaterialTemplate | null>(null)
  const [articleContent, setArticleContent] = useState<RichContent>(emptyContent())
  const [qrSlotAtEnd, setQrSlotAtEnd] = useState(false)
  const [regionOpen, setRegionOpen] = useState(false)
  const [regionTarget, setRegionTarget] = useState<PromoMaterialTemplate | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [imageNaturalSize, setImageNaturalSize] = useState<{ width: number; height: number } | null>(null)
  const [draftQrRegion, setDraftQrRegion] = useState<QrFillRegion | null>(null)
  const [form] = Form.useForm()
  const [regionForm] = Form.useForm()

  const loadList = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const [cat, list] = await Promise.all([
        catalog ? Promise.resolve(catalog) : promoMaterialService.catalog(token),
        promoMaterialService.list(token, { page, pageSize, keyword: keyword || undefined, type, status }),
      ])
      if (!catalog) setCatalog(cat)
      setItems(list.items)
      setTotal(list.total)
      setSummary(list.summary)
    } catch (err) {
      message.error(err instanceof PromoMaterialError ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [token, page, pageSize, keyword, type, status, catalog])

  useEffect(() => { void loadList() }, [loadList])

  useEffect(() => {
    setPage(1)
    setKeyword('')
    setStatus(undefined)
    setCatalog(null)
  }, [type])

  const watchedType = Form.useWatch('type', form) as PromoMaterialType | undefined
  const watchedMediaUrl = Form.useWatch('mediaUrl', form) as string | undefined
  const watchedPosterUrl = Form.useWatch('posterUrl', form) as string | undefined
  const categoriesForType = useMemo(() => {
    const t = watchedType || editing?.type || type
    return (catalog?.categories ?? []).filter((c) => c.type === t)
  }, [catalog, watchedType, editing, type])

  const watchX = Form.useWatch('x', regionForm)
  const watchY = Form.useWatch('y', regionForm)
  const watchW = Form.useWatch('width', regionForm)

  async function openDetail(row: PromoMaterialTemplate) {
    try {
      const d = await promoMaterialService.detail(token, row.materialId)
      setDetail(d)
      setDetailOpen(true)
    } catch (err) {
      message.error(err instanceof PromoMaterialError ? err.message : '详情加载失败')
    }
  }

  function resetImageDraftState() {
    setImagePreviewUrl('')
    setImageNaturalSize(null)
    setDraftQrRegion(null)
  }

  function openCreateWizard() {
    setEditing(null)
    setArticleContent(emptyContent())
    setQrSlotAtEnd(false)
    form.resetFields()
    resetImageDraftState()
    setEditOpen(true)
    startCreateWithType(type)
  }

  function startCreateWithType(t: PromoMaterialType) {
    if (t === 'image') {
      form.setFieldsValue({
        title: '',
        type: 'image',
        categoryId: catalog?.categories.find((c) => c.type === 'image')?.categoryId,
        coverUrl: '',
        mediaUrl: '',
        posterUrl: '',
        summary: '',
        mediaWidth: undefined,
        mediaHeight: undefined,
        shareUrlTemplate: defaultShareTemplate(catalog),
        reason: '',
      })
      resetImageDraftState()
      setArticleContent(emptyContent())
      setQrSlotAtEnd(false)
      setCreateStep('info')
      return
    }
    form.setFieldsValue({
      title: '',
      type: t,
      categoryId: catalog?.categories.find((c) => c.type === t)?.categoryId,
      coverUrl: '',
      mediaUrl: '',
      posterUrl: '',
      summary: '',
      mediaWidth: undefined,
      mediaHeight: undefined,
      shareUrlTemplate: defaultShareTemplate(catalog),
      reason: '',
    })
    setArticleContent(emptyContent())
    setQrSlotAtEnd(false)
    setCreateStep('form')
  }

  function openEdit(row: PromoMaterialTemplate) {
    setEditing(row)
    form.setFieldsValue({
      title: row.title,
      type: row.type,
      categoryId: row.categoryId,
      coverUrl: row.coverUrl,
      mediaUrl: row.mediaUrl,
      posterUrl: row.posterUrl ?? '',
      summary: row.summary,
      mediaWidth: row.mediaWidth,
      mediaHeight: row.mediaHeight,
      shareUrlTemplate: row.shareUrlTemplate,
      reason: '',
    })
    setArticleContent(row.type === 'article' ? (row.articleContent ?? emptyContent()) : emptyContent())
    setQrSlotAtEnd(row.type === 'article' ? !!row.qrSlotAtEnd : false)
    if (row.type === 'image') {
      setImagePreviewUrl(row.mediaUrl)
      setImageNaturalSize(row.mediaWidth && row.mediaHeight ? { width: row.mediaWidth, height: row.mediaHeight } : null)
      setDraftQrRegion(row.qrRegion)
      setCreateStep('info')
    } else {
      resetImageDraftState()
      setCreateStep('form')
    }
    setEditOpen(true)
  }

  function openRegion(row: PromoMaterialTemplate) {
    if (row.type !== 'image') {
      message.warning(row.type === 'video' ? '视频走互动 H5，不设烧录区' : '图文请在编辑中启用末尾码位')
      return
    }
    const side = row.qrRegion?.width ?? 0.2
    setRegionTarget(row)
    regionForm.setFieldsValue({
      x: row.qrRegion?.x ?? 0.7,
      y: row.qrRegion?.y ?? 0.7,
      width: side,
      height: side,
      reason: '',
    })
    setRegionOpen(true)
  }

  async function applyLocalImage(file: File) {
    const contentType = file.type === 'image/jpg' ? 'image/jpeg' : file.type
    if (!PROMO_IMAGE_TYPES.has(contentType)) {
      message.error('底图仅支持 PNG 或 JPEG')
      return
    }
    if (file.size > PROMO_IMAGE_MAX_BYTES) {
      message.error('底图大小不能超过 10MB')
      return
    }
    setUploadBusy(true)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      const size = await readImageNaturalSize(dataUrl)
      setImagePreviewUrl(dataUrl)
      setImageNaturalSize(size)
      form.setFieldsValue({
        mediaUrl: dataUrl,
        coverUrl: dataUrl,
        mediaWidth: size.width,
        mediaHeight: size.height,
      })
      if (!draftQrRegion) {
        setDraftQrRegion({ x: 0.7, y: 0.7, width: 0.2, height: 0.2 })
      }
      message.success('已加入本地预览（提交时再上传）')
    } catch (err) {
      message.error(err instanceof Error ? err.message : '读取本地图片失败')
    } finally {
      setUploadBusy(false)
    }
  }

  async function resolveMediaUrlForSave(rawUrl: string): Promise<string> {
    if (!isLocalMediaUrl(rawUrl)) return rawUrl
    try {
      const file = await dataUrlToFile(rawUrl, 'promo-material-base')
      const asset = await promoMaterialService.upload(token, file)
      const url = asset.url || asset.previewUrl
      if (!url || isLocalMediaUrl(url)) {
        throw new Error('上传完成未返回已入库的资产地址')
      }
      return url
    } catch (err) {
      if (isAssetsUploadUnavailableError(err)) {
        throw new Error(ASSETS_UPLOAD_UNAVAILABLE_MESSAGE)
      }
      throw err
    }
  }

  async function runMutate(input: PromoMaterialMutation, confirmTitle: string, confirmContent: string) {
    if (!canEdit) {
      message.error('没有推广素材编辑权限')
      return
    }
    Modal.confirm({
      title: confirmTitle,
      content: confirmContent,
      okText: '确认',
      cancelText: '取消',
      onOk: async () => {
        setBusy(true)
        try {
          const result = await promoMaterialService.mutate(token, input)
          message.success(result.message)
          setEditOpen(false)
          setRegionOpen(false)
          setCatalog(null)
          await loadList()
          if (detailOpen && detail?.template.materialId === result.template.materialId && input.action !== 'delete') {
            setDetail(await promoMaterialService.detail(token, result.template.materialId))
          }
          if (input.action === 'delete') setDetailOpen(false)
        } catch (err) {
          message.error(err instanceof PromoMaterialError ? err.message : '操作失败')
          throw err
        } finally {
          setBusy(false)
        }
      },
    })
  }

  async function submitSave() {
    const values = await form.validateFields()
    const t = (editing?.type || values.type || type) as PromoMaterialType
    if (t === 'image') {
      message.error('请使用图片向导完成保存')
      return
    }
    const mutation: PromoMaterialMutation = editing
      ? {
          action: 'save',
          materialId: editing.materialId,
          version: editing.version,
          reason: '后台保存推广素材',
          idempotencyKey: crypto.randomUUID(),
          title: values.title,
          type: editing.type,
          categoryId: values.categoryId,
          coverUrl: values.coverUrl,
          mediaUrl: values.mediaUrl,
          posterUrl: values.posterUrl || null,
          summary: values.summary ?? '',
          mediaWidth: values.mediaWidth,
          mediaHeight: values.mediaHeight,
          shareUrlTemplate: values.shareUrlTemplate || defaultShareTemplate(catalog),
          articleContent: t === 'article' ? articleContent : null,
          qrSlotAtEnd: t === 'article' ? qrSlotAtEnd : false,
        }
      : {
          action: 'save',
          version: 0,
          reason: '后台保存推广素材',
          idempotencyKey: crypto.randomUUID(),
          title: values.title,
          type: values.type,
          categoryId: values.categoryId,
          coverUrl: values.coverUrl,
          mediaUrl: values.mediaUrl,
          posterUrl: values.posterUrl || null,
          summary: values.summary ?? '',
          mediaWidth: values.mediaWidth,
          mediaHeight: values.mediaHeight,
          shareUrlTemplate: values.shareUrlTemplate || defaultShareTemplate(catalog),
          articleContent: t === 'article' ? articleContent : null,
          qrSlotAtEnd: t === 'article' ? qrSlotAtEnd : false,
        }
    await runMutate(mutation, editing ? '保存模板' : '新建草稿', '确认提交？不会在前端合成最终带码图片。')
  }

  async function goImageQrStep() {
    const values = await form.validateFields(['title', 'categoryId', 'summary', 'reason'])
    if (!imagePreviewUrl && !values.mediaUrl) {
      message.error('请先上传一张底图')
      return
    }
    if (!draftQrRegion) {
      setDraftQrRegion({ x: 0.7, y: 0.7, width: 0.2, height: 0.2 })
    }
    setCreateStep('qr')
  }

  async function submitImageWizard() {
    if (!canEdit) {
      message.error('没有推广素材编辑权限')
      return
    }
    const values = await form.validateFields(['title', 'categoryId', 'summary', 'reason'])
    const mediaRaw = imagePreviewUrl || values.mediaUrl
    if (!mediaRaw) {
      message.error('请先上传一张底图')
      setCreateStep('info')
      return
    }
    if (!draftQrRegion || draftQrRegion.width <= 0) {
      message.error('请框选二维码定位区域')
      setCreateStep('qr')
      return
    }
    const side = draftQrRegion.width
    if (Math.abs(draftQrRegion.width - draftQrRegion.height) > 0.001) {
      message.error('二维码区须为正方形')
      return
    }
    if (
      draftQrRegion.x < 0 ||
      draftQrRegion.y < 0 ||
      draftQrRegion.x + side > 1.0001 ||
      draftQrRegion.y + side > 1.0001
    ) {
      message.error('二维码区超出底图范围')
      return
    }

    Modal.confirm({
      title: editing ? '保存图片模板' : '新建图片草稿并框选码区',
      content: '将保存标题/描述/底图，并写入唯一正方形二维码区。前端不合成终图。',
      okText: '确认',
      cancelText: '取消',
      onOk: async () => {
        setBusy(true)
        try {
          const mediaUrl = await resolveMediaUrlForSave(mediaRaw)
          const size = imageNaturalSize ?? (await readImageNaturalSize(mediaRaw).catch(() => ({ width: 800, height: 1200 })))
          const saveMutation: PromoMaterialMutation = editing
            ? {
                action: 'save',
                materialId: editing.materialId,
                version: editing.version,
                reason: values.reason || '保存图片素材',
                idempotencyKey: crypto.randomUUID(),
                title: values.title,
                type: 'image',
                categoryId: values.categoryId,
                coverUrl: mediaUrl,
                mediaUrl,
                posterUrl: null,
                summary: values.summary ?? '',
                mediaWidth: size.width,
                mediaHeight: size.height,
                shareUrlTemplate: editing.shareUrlTemplate || defaultShareTemplate(catalog),
                articleContent: null,
                qrSlotAtEnd: false,
              }
            : {
                action: 'save',
                version: 0,
                reason: values.reason || '新建图片素材草稿',
                idempotencyKey: crypto.randomUUID(),
                title: values.title,
                type: 'image',
                categoryId: values.categoryId,
                coverUrl: mediaUrl,
                mediaUrl,
                posterUrl: null,
                summary: values.summary ?? '',
                mediaWidth: size.width,
                mediaHeight: size.height,
                shareUrlTemplate: defaultShareTemplate(catalog),
                articleContent: null,
                qrSlotAtEnd: false,
              }
          const saved = await promoMaterialService.mutate(token, saveMutation)
          const regioned = await promoMaterialService.mutate(token, {
            action: 'set-qr-region',
            materialId: saved.template.materialId,
            version: saved.template.version,
            reason: values.reason || '框选二维码定位',
            idempotencyKey: crypto.randomUUID(),
            qrRegion: {
              x: draftQrRegion.x,
              y: draftQrRegion.y,
              width: side,
              height: side,
            },
          })
          message.success(regioned.message || '图片素材已保存并框选码区')
          setEditOpen(false)
          setCatalog(null)
          resetImageDraftState()
          await loadList()
          if (detailOpen && detail?.template.materialId === regioned.template.materialId) {
            setDetail(await promoMaterialService.detail(token, regioned.template.materialId))
          }
        } catch (err) {
          message.error(err instanceof PromoMaterialError ? err.message : err instanceof Error ? err.message : '操作失败')
          throw err
        } finally {
          setBusy(false)
        }
      },
    })
  }

  async function submitRegion() {
    if (!regionTarget) return
    const values = await regionForm.validateFields()
    const side = Number(values.width)
    await runMutate(
      {
        action: 'set-qr-region',
        materialId: regionTarget.materialId,
        version: regionTarget.version,
        reason: values.reason || '框选二维码区',
        idempotencyKey: crypto.randomUUID(),
        qrRegion: { x: values.x, y: values.y, width: side, height: side },
      },
      '设置唯一正方形二维码填充区',
      '每模板仅一区且须为正方形；用户侧只上传码，合图由服务端完成。前端不生成终图。',
    )
  }

  function publishHint(row: PromoMaterialTemplate) {
    if (row.type === 'image') return '图片须已框选唯一正方形二维码区。发布后合伙人可上传码并由服务端合成；本页不生成终图。'
    if (row.type === 'article') {
      return '图文须已启用末尾唯一二维码预留位。发布后合伙人可先上传码再生成内容页链接；邀请注册链不是对外分享地址。本页不合成终图。'
    }
    const gap = catalog?.videoH5GapNote || row.h5RouteNote
    const suffix = '该缺口不阻止总部发布。未就绪时合伙人还不能生成视频内容页链接。'
    return gap
      ? `${gap} ${suffix}`
      : `视频将以互动 H5 交付（不烧录二维码）。${suffix}`
  }

  function actionButton(row: PromoMaterialTemplate, action: PromoMaterialAction) {
    if (!(row.allowedActions ?? []).includes(action) || !canEdit) return null
    if (action === 'save') return <Button key="save" size="small" onClick={() => openEdit(row)}>编辑</Button>
    if (action === 'set-qr-region') return <Button key="region" size="small" onClick={() => openRegion(row)}>框选二维码区</Button>
    if (action === 'publish') {
      return (
        <Button
          key="publish"
          size="small"
          type="primary"
          onClick={() =>
            void runMutate(
              { action: 'publish', materialId: row.materialId, version: row.version, reason: '发布推广素材模板', idempotencyKey: crypto.randomUUID() },
              '发布模板',
              publishHint(row),
            )
          }
        >
          发布
        </Button>
      )
    }
    if (action === 'offline') {
      return (
        <Button
          key="offline"
          size="small"
          danger
          onClick={() =>
            void runMutate(
              { action: 'offline', materialId: row.materialId, version: row.version, reason: '下线推广素材模板', idempotencyKey: crypto.randomUUID() },
              '下线模板',
              '确认下线？下线后小程序侧不可再选用该模板。',
            )
          }
        >
          下线
        </Button>
      )
    }
    if (action === 'delete') {
      return (
        <Button
          key="delete"
          size="small"
          danger
          onClick={() =>
            void runMutate(
              { action: 'delete', materialId: row.materialId, version: row.version, reason: '删除草稿模板', idempotencyKey: crypto.randomUUID() },
              '删除草稿',
              '仅草稿可删，确认删除？',
            )
          }
        >
          删除
        </Button>
      )
    }
    return null
  }

  const liveRegion: QrFillRegion | null =
    regionOpen && Number.isFinite(watchX) && Number.isFinite(watchY) && Number.isFinite(watchW)
      ? { x: Number(watchX), y: Number(watchY), width: Number(watchW), height: Number(watchW) }
      : regionTarget?.qrRegion ?? null

  const activeType = (watchedType || editing?.type || type) as PromoMaterialType | undefined
  const isImageWizard = activeType === 'image' && (createStep === 'info' || createStep === 'qr')

  const modalTitle = editing
    ? (activeType === 'image' ? (createStep === 'qr' ? '编辑图片素材 只 框选二维码区' : '编辑图片素材') : '编辑模板')
    : activeType === 'image'
      ? (createStep === 'qr' ? '新建图片素材 只 框选二维码定位' : '新建图片素材')
      : `新建${activeType ? typeLabel[activeType] : ''}草稿`

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3} style={{ marginBottom: 4 }}>{meta.title}</Typography.Title>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {meta.subtitle}
        </Typography.Paragraph>
      </div>

        <Alert type="warning" showIcon message="当前模块功能正在开发中" />

      {catalog && (
        <Card size="small" title="链接口径（目录）">
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="H5 源站">{catalog.h5PublicOrigin || '—'}</Descriptions.Item>
            <Descriptions.Item label="邀请注册链默认模板">
              <div>
                <Typography.Text code style={{ whiteSpace: 'normal' }}>
                  {catalog.inviteUrlTemplateDefault || catalog.shareUrlTemplateDefault || '—'}
                </Typography.Text>
                <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                  这是二维码指向的注册邀请页，不是图文/视频对外分享结果。
                </Typography.Paragraph>
              </div>
            </Descriptions.Item>
            {(type === 'article' || type === 'video' || type === 'image') && (
              <>
                <Descriptions.Item label="图文内容页模板">
                  <Typography.Text code style={{ whiteSpace: 'normal' }}>
                    {catalog.articleContentUrlTemplate || '—'}
                  </Typography.Text>
                </Descriptions.Item>
                <Descriptions.Item label="视频内容页模板">
                  <Typography.Text code style={{ whiteSpace: 'normal' }}>
                    {catalog.videoContentUrlTemplate || '—'}
                  </Typography.Text>
                </Descriptions.Item>
              </>
            )}
            <Descriptions.Item label="视频内容页路由就绪">{catalog.h5RouteReady ? '是' : '否'}</Descriptions.Item>
          </Descriptions>
          {!catalog.h5RouteReady && (
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 12 }}
              message={catalog.videoH5GapNote || '互动 H5 内容页尚未就绪。'}
              description="未就绪时合伙人还不能生成视频内容页链接。该缺口不阻止总部发布视频。此项由服务端按页面是否已部署给出，不是编辑器里的手填开关。"
            />
          )}
        </Card>
      )}

      {summary && (
        <Card size="small">
          <SummaryTable
            items={[
              { key: 'templates', label: '模板数', value: summary.templates },
              { key: 'draft', label: '草稿', value: summary.draft },
              { key: 'published', label: '已发布', value: summary.published },
              { key: 'offline', label: '已下线', value: summary.offline },
              ...(type === 'image'
                ? [
                    { key: 'imageWithRegion', label: '图片已框选区', value: summary.imageWithRegion },
                    { key: 'missingQrRegion', label: '缺码区', value: summary.missingQrRegion },
                  ]
                : []),
              ...(type === 'video'
                ? [{ key: 'videoH5', label: '视频 H5', value: summary.videoH5 }]
                : []),
            ]}
          />
        </Card>
      )}

      <Card
        size="small"
        title="筛选"
        extra={
          canEdit ? (
            <Button type="primary" onClick={openCreateWizard}>新建模板</Button>
          ) : (
            <Typography.Text type="secondary">只读（需 materials:edit）</Typography.Text>
          )
        }
      >
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="标题 / 摘要 / ID"
            style={{ width: 240 }}
            onSearch={(v) => { setPage(1); setKeyword(v.trim()) }}
          />
          <Select
            allowClear
            placeholder="状态"
            style={{ width: 140 }}
            options={(catalog?.statuses ?? [
              { value: 'DRAFT', label: '草稿' },
              { value: 'PUBLISHED', label: '已发布' },
              { value: 'OFFLINE', label: '已下线' },
            ]).map((s) => ({ value: s.value, label: s.label }))}
            onChange={(v) => { setPage(1); setStatus(v) }}
          />
          <Button onClick={() => void loadList()}>刷新</Button>
        </Space>
      </Card>

      <Table
        rowKey="materialId"
        loading={loading}
        dataSource={items}
        pagination={pagePagination({
          page,
          pageSize,
          total,
          onChange: (p, ps) => { setPage(p); setPageSize(ps) },
        })}
        columns={[
          {
            title: '封面',
            dataIndex: 'coverUrl',
            width: 72,
            render: (url: string) => (
              <img src={url} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 6 }} />
            ),
          },
          { title: '标题', dataIndex: 'title', ellipsis: true },
          { title: '分类', dataIndex: 'categoryName', width: 120 },
          {
            title: '状态',
            dataIndex: 'status',
            width: 90,
            render: (s: PromoMaterialStatus) => <Tag color={statusColor[s]}>{statusLabel[s]}</Tag>,
          },
          {
            title: '码区/码位',
            width: 130,
            render: (_: unknown, row: PromoMaterialTemplate) => {
              if (row.type === 'video') return <Tag>H5 不烧录</Tag>
              if (row.type === 'article') return row.qrSlotAtEnd ? <Tag color="blue">末尾码位</Tag> : <Tag color="orange">无码位</Tag>
              return row.qrRegion ? <Tag color="blue">已框选</Tag> : <Tag color="orange">未框选</Tag>
            },
          },
          { title: '版本', dataIndex: 'version', width: 70 },
          {
            title: '操作',
            width: 280,
            render: (_: unknown, row: PromoMaterialTemplate) => (
              <Space wrap size={4}>
                <Button size="small" onClick={() => void openDetail(row)}>详情</Button>
                {(['save', 'set-qr-region', 'publish', 'offline', 'delete'] as PromoMaterialAction[]).map((a) => actionButton(row, a))}
              </Space>
            ),
          },
        ]}
      />

      <Drawer
        title="素材模板详情"
        width={640}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        destroyOnClose
      >
        {detail && (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="ID">{detail.template.materialId}</Descriptions.Item>
              <Descriptions.Item label="标题">{detail.template.title}</Descriptions.Item>
              <Descriptions.Item label="类型">{typeLabel[detail.template.type]}</Descriptions.Item>
              <Descriptions.Item label="状态">{statusLabel[detail.template.status]}</Descriptions.Item>
              <Descriptions.Item label="分类">{detail.template.categoryName}</Descriptions.Item>
              <Descriptions.Item label="摘要">{detail.template.summary || '—'}</Descriptions.Item>
              <Descriptions.Item label="邀请注册链模板">
                <div>
                  <Typography.Text code style={{ whiteSpace: 'normal' }}>{detail.template.shareUrlTemplate}</Typography.Text>
                  <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
                    这是二维码指向的注册邀请页，不是图文/视频对外分享结果。
                  </Typography.Paragraph>
                </div>
              </Descriptions.Item>
              {detail.template.type !== 'image' && catalog && (
                <Descriptions.Item label={detail.template.type === 'video' ? '视频内容页模板' : '图文内容页模板'}>
                  <Typography.Text code style={{ whiteSpace: 'normal' }}>
                    {detail.template.type === 'video' ? catalog.videoContentUrlTemplate : catalog.articleContentUrlTemplate}
                  </Typography.Text>
                </Descriptions.Item>
              )}
              <Descriptions.Item label="合伙人操作">{partnerOpsLabel(detail.template)}</Descriptions.Item>
              <Descriptions.Item label="合图禁止">{detail.template.composedAssetForbidden ? '是（仅服务端）' : '否'}</Descriptions.Item>
              {detail.template.type === 'article' && (
                <Descriptions.Item label="末尾码位">{detail.template.qrSlotAtEnd ? '已启用' : '未启用'}</Descriptions.Item>
              )}
              {detail.template.type === 'video' && (
                <>
                  <Descriptions.Item label="视频交付">{detail.template.videoDeliveryMode}</Descriptions.Item>
                  <Descriptions.Item label="视频内容页路由就绪">{detail.template.h5RouteReady ? '是' : '否'}</Descriptions.Item>
                </>
              )}
              <Descriptions.Item label="版本">{detail.template.version}</Descriptions.Item>
            </Descriptions>

            {detail.template.type === 'image' && (
              <Card size="small" title="原图与唯一正方形二维码填充区（示意，非合成终图）">
                <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
                  <img src={detail.template.mediaUrl} alt="原图" style={{ maxWidth: '100%', display: 'block', borderRadius: 8 }} />
                  {detail.template.qrRegion && <div style={regionStyle(detail.template.qrRegion)} />}
                </div>
                <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
                  {detail.template.qrRegion
                    ? `区：x=${detail.template.qrRegion.x}, y=${detail.template.qrRegion.y}, side=${detail.template.qrRegion.width}（归一化正方形）`
                    : '尚未框选二维码区'}
                </Typography.Paragraph>
              </Card>
            )}

            {detail.template.type === 'article' && (
              <Card size="small" title="图文预览（含末尾码位占位）">
                <Typography.Paragraph type="secondary">正文节点数：{detail.template.articleContent?.nodes?.length ?? 0}（默认不含视频块）</Typography.Paragraph>
                <ArticleQrSlotPreview enabled={!!detail.template.qrSlotAtEnd} />
              </Card>
            )}

            {detail.template.type === 'video' && (
              <Card size="small" title="互动 H5 模板布局预览（非烧录发布）">
                <VideoH5Preview mediaUrl={detail.template.mediaUrl} posterUrl={detail.template.posterUrl} />
                {!detail.template.h5RouteReady && (
                  <Alert
                    type="info"
                    showIcon
                    style={{ marginTop: 8 }}
                    message={detail.videoH5GapNote || detail.template.h5RouteNote || catalog?.videoH5GapNote || '互动 H5 内容页尚未就绪，不阻止总部发布。未就绪时合伙人还不能生成视频内容页链接。'}
                  />
                )}
              </Card>
            )}

            <Card size="small" title="审计（最近）">
              {(detail.audit.length ? detail.audit : []).map((a) => (
                <div key={a.operationId} style={{ marginBottom: 8, fontSize: 12 }}>
                  <div>{a.action} 只 {a.operatorName} 只 {new Date(a.occurredAt).toLocaleString('zh-CN', { hour12: false })}</div>
                  <div>{a.before} → {a.after}</div>
                  <div>原因：{a.reason}</div>
                </div>
              ))}
              {!detail.audit.length && <Typography.Text type="secondary">暂无审计</Typography.Text>}
            </Card>
          </Space>
        )}
      </Drawer>

      <Modal
        title={modalTitle}
        open={editOpen}
        onCancel={() => setEditOpen(false)}
        footer={
          isImageWizard ? (
            <Space>
              <Button onClick={() => setEditOpen(false)}>取消</Button>
              {createStep === 'qr' && (
                <Button onClick={() => setCreateStep('info')}>上一步</Button>
              )}
              {createStep === 'info' ? (
                <Button type="primary" onClick={() => void goImageQrStep()}>下一步：框选二维码区</Button>
              ) : (
                <Button type="primary" loading={busy} onClick={() => void submitImageWizard()}>
                  {editing ? '保存' : '确定新建'}
                </Button>
              )}
            </Space>
          ) : undefined
        }
        onOk={() => {
          if (isImageWizard) return
          void submitSave()
        }}
        okButtonProps={isImageWizard ? { style: { display: 'none' } } : undefined}
        confirmLoading={busy}
        destroyOnClose
        width={720}
      >
        {isImageWizard ? (
          <Form form={form} layout="vertical">
            <Form.Item name="type" hidden initialValue="image"><Input /></Form.Item>
            <Form.Item name="mediaUrl" hidden><Input /></Form.Item>
            <Form.Item name="coverUrl" hidden><Input /></Form.Item>
            <Form.Item name="mediaWidth" hidden><InputNumber /></Form.Item>
            <Form.Item name="mediaHeight" hidden><InputNumber /></Form.Item>
            <Form.Item name="shareUrlTemplate" hidden><Input /></Form.Item>

            {createStep === 'info' && (
              <>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message="流程：填写标题与描述 → 上传一张底图 → 下一步框选用户端二维码落点。"
                />
                <Form.Item name="title" label="标题" rules={[{ required: true, whitespace: true, message: '请填写标题' }]}>
                  <Input maxLength={80} placeholder="图片素材标题" />
                </Form.Item>
                <Form.Item name="summary" label="描述">
                  <Input.TextArea rows={3} maxLength={200} placeholder="素材说明 / 摘要" />
                </Form.Item>
                <Form.Item name="categoryId" label="分类" rules={[{ required: true, message: '请选择分类' }]}>
                  <Select options={categoriesForType.map((c) => ({ value: c.categoryId, label: c.name }))} />
                </Form.Item>
                <Form.Item label="上传底图" required>
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Upload
                      showUploadList={false}
                      accept="image/png,image/jpeg"
                      beforeUpload={(file) => {
                        void applyLocalImage(file)
                        return false
                      }}
                    >
                      <Button loading={uploadBusy}>{imagePreviewUrl ? '重新选择图片' : '选择本地图片'}</Button>
                    </Upload>
                    <Typography.Text type="secondary">
                      仍接受 PNG/JPEG，最大 10MB。需要合图的底图请上传 PNG；JPEG 能过预检，但本期合图未交付。本地仅作预览，保存前走受控上传；不要把本地预览当作已入库。
                    </Typography.Text>
                    {imagePreviewUrl && (
                      <div style={{ border: '1px solid #e5eaf3', borderRadius: 8, overflow: 'hidden', maxWidth: 360 }}>
                        <img src={imagePreviewUrl} alt="预览" style={{ width: '100%', display: 'block' }} />
                      </div>
                    )}
                    {imageNaturalSize && (
                      <Typography.Text type="secondary">
                        尺寸 {imageNaturalSize.width} × {imageNaturalSize.height}
                      </Typography.Text>
                    )}
                  </Space>
                </Form.Item>
                
              </>
            )}

            {createStep === 'qr' && (
              <>
                {imagePreviewUrl ? (
                  <ImageQrRegionPicker
                    imageUrl={imagePreviewUrl}
                    value={draftQrRegion}
                    onChange={setDraftQrRegion}
                  />
                ) : (
                  <Alert type="error" message="缺少底图，请返回上一步上传" />
                )}
              </>
            )}
          </Form>
        ) : (
          <Form form={form} layout="vertical">
            <Form.Item name="title" label="标题" rules={[{ required: true, whitespace: true, message: '请填写标题' }]}>
              <Input maxLength={80} />
            </Form.Item>
            <Form.Item name="type" hidden rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="categoryId" label="分类" rules={[{ required: true, message: '请选择分类' }]}>
              <Select options={categoriesForType.map((c) => ({ value: c.categoryId, label: c.name }))} />
            </Form.Item>


            <Form.Item
              name="mediaUrl"
              label={activeType === 'video' ? '视频 URL' : '封面图/头图 URL'}
              rules={[{ required: true, whitespace: true }]}
            >
              <Input placeholder="请填写可访问的链接（第一期允许直接填 URL）" />
            </Form.Item>
            <Form.Item
              name="coverUrl"
              label="列表封面 URL"
              rules={activeType === 'video' ? [{ required: true, whitespace: true, message: '请填写列表封面 URL' }] : undefined}
            >
              <Input />
            </Form.Item>
            {activeType === 'video' && (
              <Form.Item name="posterUrl" label="视频封面">
                <Input />
              </Form.Item>
            )}
            <Form.Item name="summary" label="摘要">
              <Input.TextArea rows={2} maxLength={200} />
            </Form.Item>
            <Space>
              <Form.Item name="mediaWidth" label="媒体宽" rules={[{ required: true }]}>
                <InputNumber min={1} />
              </Form.Item>
              <Form.Item name="mediaHeight" label="媒体高" rules={[{ required: true }]}>
                <InputNumber min={1} />
              </Form.Item>
            </Space>
            <Form.Item
              name="shareUrlTemplate"
              label="邀请注册链模板"
              extra="须包含 {inviteCode}。这是二维码指向的注册邀请页，不是图文/视频对外分享结果。不要使用示例域名。"
            >
              <Input placeholder={defaultShareTemplate(catalog)} />
            </Form.Item>
            {activeType !== 'image' && catalog && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="图文/视频对外分享走内容页，不使用上面的邀请注册链。"
                description={(
                  <Typography.Text code style={{ whiteSpace: 'normal' }}>
                    {activeType === 'video' ? catalog.videoContentUrlTemplate : catalog.articleContentUrlTemplate}
                  </Typography.Text>
                )}
              />
            )}

            {activeType === 'article' && (
              <div style={{ marginBottom: 16 }}>
                <CmsContentEditor
                  token={token}
                  label="图文正文（文字+图片；默认不含视频块）"
                  value={articleContent}
                  onChange={setArticleContent}
                  mediaPolicy="image-text"
                />
                <Checkbox checked={qrSlotAtEnd} onChange={(e) => setQrSlotAtEnd(e.target.checked)} style={{ marginTop: 12 }}>
                  启用末尾唯一二维码预留位（发布必选）
                </Checkbox>
                <ArticleQrSlotPreview enabled={qrSlotAtEnd} />
              </div>
            )}

            {activeType === 'video' && (
              <Card size="small" title="互动 H5 布局预览" style={{ marginBottom: 16 }}>
                <VideoH5Preview mediaUrl={watchedMediaUrl || ''} posterUrl={watchedPosterUrl} />
                <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 8 }}>
                  中间视频区 + 右侧固定聊天框按钮；点开区域展示用户二维码，不烧录进 MP4。
                </Typography.Paragraph>
                <Alert
                  type="info"
                  showIcon
                  message={catalog?.videoH5GapNote || '互动 H5 内容页尚未就绪。该缺口不阻止总部发布；未就绪时合伙人还不能生成视频内容页链接。'}
                />
              </Card>
            )}

            
          </Form>
        )}
      </Modal>

      <Modal
        title="框选唯一正方形二维码填充区"
        open={regionOpen}
        onCancel={() => setRegionOpen(false)}
        onOk={() => void submitRegion()}
        confirmLoading={busy}
        destroyOnClose
        width={640}
      >
        {regionTarget && (
          <Space direction="vertical" style={{ width: '100%' }} size={12}>
            <ImageQrRegionPicker
              imageUrl={regionTarget.mediaUrl}
              value={
                Number.isFinite(watchX) && Number.isFinite(watchY) && Number.isFinite(watchW)
                  ? { x: Number(watchX), y: Number(watchY), width: Number(watchW), height: Number(watchW) }
                  : regionTarget.qrRegion
              }
              onChange={(region) => {
                regionForm.setFieldsValue({
                  x: region.x,
                  y: region.y,
                  width: region.width,
                  height: region.height,
                })
              }}
            />
            <Form form={regionForm} layout="vertical">
              <Form.Item name="x" hidden><InputNumber /></Form.Item>
              <Form.Item name="y" hidden><InputNumber /></Form.Item>
              <Form.Item name="width" hidden><InputNumber /></Form.Item>
              <Form.Item name="height" hidden><InputNumber /></Form.Item>
              
            </Form>
            {liveRegion && (
              <Typography.Text type="secondary">
                当前区：x={liveRegion.x}, y={liveRegion.y}, side={liveRegion.width}
              </Typography.Text>
            )}
          </Space>
        )}
      </Modal>
    </Space>
  )
}

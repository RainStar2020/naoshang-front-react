import { describe, expect, it } from 'vitest'
import { mapManagedAnnouncement, mapAnnouncementCatalog, mapAnnouncementStats } from './announcements'
import { mapStoreProfile, mapStoreCatalog, mapStoreDetail, mapStoreOwner } from './stores'
import { mapSoftwareCard, mapSoftwareCatalog } from './softwareCards'
import { mapPromoTemplate, mapPromoCatalog, mapPromoDetail } from './promo-materials'
import { asPage, stringList } from './bridge'

describe('v2 real adapters defensive defaults', () => {
  it('stores: regionNames/regionCodes always arrays', () => {
    const store = mapStoreProfile({ id: 's1', name: '梧桐街店', status: 'OPEN' })
    expect(store.regionNames).toEqual(['', '', ''])
    expect(store.regionCodes).toEqual(['', '', ''])
    expect(() => store.regionNames.join(' / ')).not.toThrow()
    const catalog = mapStoreCatalog({})
    expect(Array.isArray(catalog.regionOptions)).toBe(true)
    expect(Array.isArray(catalog.audit)).toBe(true)
    const detail = mapStoreDetail({ id: 's1' })
    expect(detail.store.regionNames).toEqual(['', '', ''])
    expect(Array.isArray(detail.owners)).toBe(true)
      expect(Array.isArray(detail.coaches)).toBe(true)
    expect(Array.isArray(detail.staff)).toBe(true)
    expect(Array.isArray(detail.audit)).toBe(true)
  })

  it('announcements: audience/roles always arrays', () => {
    const row = mapManagedAnnouncement({ id: 'a1', title: '公告' })
    expect(Array.isArray(row.draft.audience)).toBe(true)
    expect(() => row.draft.audience.map((x) => x).join('、')).not.toThrow()
    const catalog = mapAnnouncementCatalog({}, [{ id: 'a1' }])
    expect(Array.isArray(catalog.items)).toBe(true)
    expect(Array.isArray(catalog.audit)).toBe(true)
    const stats = mapAnnouncementStats({ recipients: [{ accountId: 'u1', nickname: 'n', phone: '1' }] })
    expect(Array.isArray(stats.recipients)).toBe(true)
    expect(Array.isArray(stats.recipients[0].roles)).toBe(true)
  })

  
  it('stores: ownerCount from owners array; detail owners mapped', () => {
    const store = mapStoreProfile({
      id: 's2',
      name: '浦东店',
      owners: [
        { id: 'p7', name: '合店老板甲', phone: '13800000007', displayId: 'SD0007' },
        { accountId: 'p8', displayName: '合店老板乙', mobile: '13800000008' },
      ],
    })
    expect(store.ownerCount).toBe(2)
    const detail = mapStoreDetail({
      store: { storeId: 's2', name: '浦东店', ownerCount: 2 },
      owners: [{ id: 'p7', name: '合店老板甲', phone: '13800000007', displayId: 'SD0007' }],
    })
    expect(detail.owners).toHaveLength(1)
    expect(detail.owners[0]).toMatchObject({ name: '合店老板甲', phone: '13800000007', displayId: 'SD0007' })
    expect(mapStoreOwner({ id: 'x', name: '测' }).roleLabel).toBe('合店老板')
  })

  it('software cards: options.stores/accounts always arrays', () => {
    const card = mapSoftwareCard({ id: 'c1' })
    expect(typeof card.cardId).toBe('string')
    expect(card.cardId).toBe('c1')
    const catalog = mapSoftwareCatalog({})
    expect(Array.isArray(catalog.types)).toBe(true)
    expect(Array.isArray(catalog.batches)).toBe(true)
    expect(Array.isArray(catalog.options.stores)).toBe(true)
    expect(Array.isArray(catalog.options.accounts)).toBe(true)
    expect(Array.isArray(catalog.options.orders)).toBe(true)
    expect(() => catalog.options.stores.map((s) => s.storeId)).not.toThrow()
  })

  it('promo materials: partnerOperations always array', () => {
    const tpl = mapPromoTemplate({ id: 't1', title: '物料' })
    expect(Array.isArray(tpl.partnerOperations)).toBe(true)
    expect(Array.isArray(tpl.allowedActions)).toBe(true)
    expect(() => tpl.partnerOperations.join(', ')).not.toThrow()
    const catalog = mapPromoCatalog({})
    expect(Array.isArray(catalog.categories)).toBe(true)
    expect(Array.isArray(catalog.types)).toBe(true)
    expect(Array.isArray(catalog.statuses)).toBe(true)
    expect(catalog.statuses.map((s) => s.value)).toEqual(['DRAFT', 'PUBLISHED', 'OFFLINE'])
    expect(catalog.shareUrlTemplateDefault).toContain('{inviteCode}')
    expect(catalog.shareUrlTemplateDefault).toContain('shotr.xtdub.com.cn')
    expect(catalog.inviteUrlTemplateDefault).toBe(catalog.shareUrlTemplateDefault)
    expect(catalog.h5PublicOrigin).toBe('https://shotr.xtdub.com.cn')
    expect(catalog.articleContentUrlTemplate).toContain('/pages/promo-content/article/index?shareId={shareId}')
    expect(catalog.videoContentUrlTemplate).toContain('/pages/promo-content/video/index?shareId={shareId}')
    expect(catalog.h5RouteReady).toBe(false)
    expect(catalog.mockOnly).toBe(false)
    expect(catalog.pendingPolicy.clientSideComposeForbidden).toBe(true)
    expect(catalog.pendingPolicy.dedicatedWebViewRoutePending).toBe(true)
    expect(mapPromoTemplate({ status: 'online', title: 'x' }).status).toBe('DRAFT')
    const detail = mapPromoDetail({ id: 't1' })
    expect(Array.isArray(detail.template.partnerOperations)).toBe(true)
    expect(Array.isArray(detail.audit)).toBe(true)
  })

  it('promo catalog does not treat invite shareUrl as a ready content page', () => {
    const catalog = mapPromoCatalog({
      shareUrlTemplateDefault: 'https://h5.naoshang.example.com/#/pages/register/index?inviteCode={inviteCode}',
      articleContentUrlTemplate: 'https://shotr.xtdub.com.cn/#/pages/register/index?inviteCode={inviteCode}',
      videoContentUrlTemplate: 'https://shotr.xtdub.com.cn/#/pages/register/index?inviteCode={inviteCode}',
    })
    expect(catalog.h5PublicOrigin).toBe('https://shotr.xtdub.com.cn')
    expect(catalog.inviteUrlTemplateDefault).toContain('shotr.xtdub.com.cn')
    expect(catalog.inviteUrlTemplateDefault).toContain('{inviteCode}')
    expect(catalog.articleContentUrlTemplate).toBe('https://shotr.xtdub.com.cn/#/pages/promo-content/article/index?shareId={shareId}')
    expect(catalog.videoContentUrlTemplate).toBe('https://shotr.xtdub.com.cn/#/pages/promo-content/video/index?shareId={shareId}')
    expect(catalog.articleContentUrlTemplate).not.toContain('inviteCode')
    expect(catalog.h5RouteReady).toBe(false)

    const ready = mapPromoCatalog({
      h5PublicOrigin: 'https://shotr.xtdub.com.cn',
      h5RouteReady: true,
      inviteUrlTemplateDefault: 'https://shotr.xtdub.com.cn/#/pages/register/index?inviteCode={inviteCode}',
      articleContentUrlTemplate: 'https://shotr.xtdub.com.cn/#/pages/promo-content/article/index?shareId={shareId}',
      videoContentUrlTemplate: 'https://shotr.xtdub.com.cn/#/pages/promo-content/video/index?shareId={shareId}',
    })
    expect(ready.h5RouteReady).toBe(true)
    expect(ready.pendingPolicy.dedicatedWebViewRoutePending).toBe(false)
  })


  it('asPage/stringList tolerate missing list fields', () => {
    expect(asPage({ list: [{ id: 1 }], pageNum: 2, pageSize: 10, total: 1 }).items).toHaveLength(1)
    expect(asPage({ items: null }).items).toEqual([])
    expect(asPage(null).items).toEqual([])
    expect(stringList(undefined)).toEqual([])
    expect(stringList(['a', null, 2])).toEqual(['a', '2'])
  })
})

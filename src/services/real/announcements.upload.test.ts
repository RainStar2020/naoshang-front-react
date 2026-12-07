import { afterEach, describe, expect, it } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { apiClient, setApiToken } from '../../api/client'
import { AnnouncementError } from '../../types/announcements'
import { realAnnouncementUpload } from './announcements'

const originalAdapter = apiClient.defaults.adapter

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  setApiToken(null)
})

describe('realAnnouncementUpload', () => {
  it('uploads announcement images via POST /assets with purpose announcement first', async () => {
    const paths: string[] = []
    const purposes: string[] = []
    setApiToken('hq-token')
    apiClient.defaults.adapter = async (config) => {
      paths.push(`${config.method}:${config.url}`)
      expect(config.data).toBeInstanceOf(FormData)
      const form = config.data as FormData
      purposes.push(String(form.get('purpose')))
      expect(form.get('fileName')).toBe('cover.png')
      expect(form.get('file')).toBeTruthy()
      return {
        data: {
          status: 'success',
          message: '上传成功',
          url: 'https://cdn.example/cover.png',
          assetId: 'ast_ann_1',
          fileId: 'ast_ann_1',
        },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      }
    }

    const file = new File(['img'], 'cover.png', { type: 'image/png' })
    await expect(realAnnouncementUpload(file)).resolves.toEqual({
      assetId: 'ast_ann_1',
      url: 'https://cdn.example/cover.png',
      previewUrl: 'https://cdn.example/cover.png',
      kind: 'image',
      mockOnly: false,
    })
    expect(paths).toEqual(['post:/assets'])
    expect(purposes).toEqual(['announcement'])
  })

  it('falls back to generic when the live server does not recognize purpose announcement', async () => {
    const purposes: string[] = []
    apiClient.defaults.adapter = async (config) => {
      const form = config.data as FormData
      const purpose = String(form.get('purpose'))
      purposes.push(purpose)
      if (purpose === 'announcement') {
        throw new AxiosError('bad request', 'ERR_BAD_REQUEST', config, null, {
          data: {
            error: 'purpose 不支持（可用：generic/product）',
            status: 'fail',
            message: 'purpose 不支持（可用：generic/product）',
            url: null,
            assetId: null,
          },
          status: 400,
          statusText: 'Bad Request',
          headers: new AxiosHeaders(),
          config,
        })
      }
      return {
        data: {
          status: 'success',
          message: '上传成功',
          url: 'https://cdn.example/legacy.png',
          assetId: 'ast_generic',
          fileId: 'ast_generic',
        },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      }
    }
    await expect(realAnnouncementUpload(new File(['x'], 'cover.png', { type: 'image/png' }))).resolves.toMatchObject({
      assetId: 'ast_generic',
      url: 'https://cdn.example/legacy.png',
    })
    expect(purposes).toEqual(['announcement', 'generic'])
  })

  it('maps backend upload failures to AnnouncementError instead of claiming the interface is missing', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('bad request', 'ERR_BAD_REQUEST', config, null, {
        data: {
          error: '公告图片仅支持 image/png、image/jpeg',
          status: 'fail',
          message: '公告图片仅支持 image/png、image/jpeg',
          url: null,
          assetId: null,
        },
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config,
      })
    }
    const file = new File(['x'], 'x.png', { type: 'image/png' })
    await expect(realAnnouncementUpload(file)).rejects.toBeInstanceOf(AnnouncementError)
    await expect(realAnnouncementUpload(file)).rejects.toMatchObject({ message: '公告图片仅支持 image/png、image/jpeg' })
    await expect(realAnnouncementUpload(file)).rejects.not.toMatchObject({
      message: expect.stringContaining('后端未提供「upload」对应接口'),
    })
  })
})

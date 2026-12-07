import { afterEach, describe, expect, it } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { apiClient, setApiToken } from '../../api/client'
import { realUploadAsset, realUploadAssetWithPurposeFallback } from './assets'
import { ASSETS_UPLOAD_UNAVAILABLE_MESSAGE } from '../../utils/assetsUploadErrors'

const originalAdapter = apiClient.defaults.adapter

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  setApiToken(null)
})

describe('realUploadAsset', () => {
  it('calls POST /assets once and returns the public AssetUploadResult shape', async () => {
    const paths: string[] = []
    setApiToken('hq-token')
    apiClient.defaults.adapter = async (config) => {
      paths.push(`${config.method}:${config.url}`)
      expect(config.data).toBeInstanceOf(FormData)
      const form = config.data as FormData
      expect(form.get('purpose')).toBe('course-cms')
      expect(form.get('fileName')).toBe('lesson.png')
      return {
        data: {
          status: 'success',
          message: '上传成功',
          url: 'https://cdn.example/lesson.png',
          assetId: 'ast_9',
          fileId: 'ast_9',
        },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      }
    }

    const file = new File(['img'], 'lesson.png', { type: 'image/png' })
    await expect(realUploadAsset(file, 'course-cms')).resolves.toEqual({
      assetId: 'ast_9',
      url: 'https://cdn.example/lesson.png',
      previewUrl: 'https://cdn.example/lesson.png',
      kind: 'image',
      mockOnly: false,
    })
    expect(paths).toEqual(['post:/assets'])
  })

  it('surfaces a flat fail message to callers and never falls back to upload-intents', async () => {
    const paths: string[] = []
    apiClient.defaults.adapter = async (config) => {
      paths.push(String(config.url))
      throw new AxiosError('bad request', 'ERR_BAD_REQUEST', config, null, {
        data: {
          error: '不支持的 purpose',
          status: 'fail',
          message: '不支持的 purpose',
          url: null,
          assetId: null,
        },
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config,
      })
    }
    await expect(realUploadAsset(new File(['x'], 'x.png', { type: 'image/png' }), 'product')).rejects.toMatchObject({
      message: '不支持的 purpose',
      status: 400,
    })
    expect(paths).toEqual(['/assets'])
  })

  it('uses the shared unavailable message when POST /assets is missing', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('not found', 'ERR_BAD_REQUEST', config, null, {
        data: { message: 'Not Found' },
        status: 404,
        statusText: 'Not Found',
        headers: new AxiosHeaders(),
        config,
      })
    }
    await expect(realUploadAsset(new File(['x'], 'x.png', { type: 'image/png' }))).rejects.toMatchObject({
      name: 'AssetsUploadUnavailableError',
      message: ASSETS_UPLOAD_UNAVAILABLE_MESSAGE,
    })
  })
})

describe('realUploadAssetWithPurposeFallback', () => {
  it('retries with the next purpose only when the current purpose is unrecognized', async () => {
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
          url: 'https://cdn.example/ann.png',
          assetId: 'ast_fallback',
          fileId: 'ast_fallback',
        },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      }
    }
    await expect(realUploadAssetWithPurposeFallback(new File(['x'], 'ann.png', { type: 'image/png' }), ['announcement', 'generic'])).resolves.toMatchObject({
      assetId: 'ast_fallback',
      url: 'https://cdn.example/ann.png',
    })
    expect(purposes).toEqual(['announcement', 'generic'])
  })

  it('does not fall back on 403 or ordinary validation errors', async () => {
    const purposes: string[] = []
    apiClient.defaults.adapter = async (config) => {
      const form = config.data as FormData
      purposes.push(String(form.get('purpose')))
      throw new AxiosError('forbidden', 'ERR_BAD_REQUEST', config, null, {
        data: { error: '无该模块操作权限', status: 'fail', message: '无该模块操作权限', url: null, assetId: null },
        status: 403,
        statusText: 'Forbidden',
        headers: new AxiosHeaders(),
        config,
      })
    }
    await expect(realUploadAssetWithPurposeFallback(new File(['x'], 'ann.png', { type: 'image/png' }), ['announcement', 'generic'])).rejects.toMatchObject({
      message: '无该模块操作权限',
      status: 403,
    })
    expect(purposes).toEqual(['announcement'])

    purposes.length = 0
    apiClient.defaults.adapter = async (config) => {
      purposes.push(String((config.data as FormData).get('purpose')))
      throw new AxiosError('bad request', 'ERR_BAD_REQUEST', config, null, {
        data: { error: '公告图片仅支持 image/png、image/jpeg', status: 'fail', message: '公告图片仅支持 image/png、image/jpeg', url: null, assetId: null },
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config,
      })
    }
    await expect(realUploadAssetWithPurposeFallback(new File(['x'], 'ann.png', { type: 'image/png' }), ['announcement', 'generic'])).rejects.toMatchObject({
      message: '公告图片仅支持 image/png、image/jpeg',
    })
    expect(purposes).toEqual(['announcement'])
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { AxiosHeaders } from 'axios'
import { ApiError, apiClient, setApiToken } from '../../api/client'
import { realCmsCatalog } from './cms'

const adapter = apiClient.defaults.adapter
afterEach(() => { apiClient.defaults.adapter = adapter; setApiToken(null) })

describe('课程 CMS 目录对接', () => {
  it('配置未加载时把后端错误展示出来，不再回退到旧目录接口', async () => {
    const urls: string[] = []
    apiClient.defaults.adapter = async (config) => {
      urls.push(String(config.url || ''))
      if (String(config.url || '').includes('/course/cms/catalog')) {
        throw new ApiError({ code: 50000, message: '课程配置未加载', data: null }, 500)
      }
      throw new Error('不应回退到其他目录接口: ' + config.url)
    }
    await expect(realCmsCatalog()).rejects.toMatchObject({ message: '课程配置未加载' })
    expect(urls).toEqual(['/course/cms/catalog'])
  })
})

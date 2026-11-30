/** 健脑官写操作。 */
import { apiClient, mergeRequestHeaders, type RequestOptions } from './client'
import type { CoachesEndpoints } from '../types/hq/coaches'

/**
 * 健脑官写操作：重置密码（action=reset-password，必填 reason）。
 * 一次性口令只在当次响应的 oneTimePassword，列表/详情不会再返回密码。
 * @see POST /api/hq/coaches/:coachId/mutate
 */
export async function postCoachesByCoachIdMutate(
  path: CoachesEndpoints['POST /coaches/:coachId/mutate']['path'],
  request: CoachesEndpoints['POST /coaches/:coachId/mutate']['request'],
  options: RequestOptions = {},
): Promise<CoachesEndpoints['POST /coaches/:coachId/mutate']['response']> {
  const response = await apiClient.post<CoachesEndpoints['POST /coaches/:coachId/mutate']['response']>(
    `/coaches/${encodeURIComponent(path.coachId)}/mutate`,
    request.body,
    {
      ...options,
      headers: mergeRequestHeaders(options, request.headers),
    },
  )
  return response.data
}

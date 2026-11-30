/** 健脑官写操作。一次性口令只出现在重置密码当次响应中。 */
import type { Endpoint, MutationRequest, MutationData } from './common'

export type CoachesAction = 'reset-password' | 'freeze' | 'unfreeze'
export type CoachesMutationRequest<T extends object = Record<string, unknown>> = MutationRequest<{ action: CoachesAction } & T>
export interface CoachResetPasswordData {
  oneTimePassword: string
  mustChangePassword: true
}

export interface CoachesEndpoints {
  /** 健脑官写操作：重置密码等。一次性口令仅出现在当次响应的 oneTimePassword。 */
  'POST /coaches/:coachId/mutate': Endpoint<{ coachId: string }, never, CoachesMutationRequest, MutationData<Partial<CoachResetPasswordData>>>
}

import type { GroupRole } from './api'

export const ROLE_LABELS: Record<GroupRole, string> = {
  admin: '管理員',
  member: '一般成員',
  viewer: '唯讀成員',
}

/** 能記帳（新增紀錄、開牌局、記一把） */
export const canWrite = (role: GroupRole | null) => role === 'admin' || role === 'member'

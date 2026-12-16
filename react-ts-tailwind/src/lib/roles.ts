import type { GroupRole } from './api'

export const ROLE_LABELS: Record<GroupRole, string> = {
  admin: '管理員',
  member: '一般成員',
  viewer: '唯讀成員',
}

/** 能記帳（新增紀錄、開牌局、記一把） */
export const canWrite = (role: GroupRole | null) => role === 'admin' || role === 'member'

/** 能管理名單（牌咖、場地） */
export const canManage = (role: GroupRole | null) => role === 'admin'

/**
 * 能改、刪這筆紀錄或放棄這場牌局：管理員都可以；一般成員只能動自己記的（開局的人）。
 * 舊資料沒有記錄者，只有管理員能改。
 */
export const canChange = (role: GroupRole | null, userId: string | null, createdBy: string | null | undefined) =>
  role === 'admin' || (role === 'member' && userId !== null && createdBy === userId)

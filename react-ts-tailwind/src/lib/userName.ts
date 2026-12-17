import type { User } from '@supabase/supabase-js'

/** 帳號顯示的名字：Google 的 full_name、LINE 的 name，都沒有就用 email 前段 */
export const userName = (user: User): string =>
  (user.user_metadata?.full_name as string | undefined) ??
  (user.user_metadata?.name as string | undefined) ??
  user.email?.split('@')[0] ??
  '我'

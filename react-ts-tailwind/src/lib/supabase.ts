import { createClient } from '@supabase/supabase-js'
import { createApi } from './api'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

const client =
  url && key
    ? createClient(url, key, {
        // Google 登入：session 存在這台裝置、自動更新；登入後從網址取回 session（PKCE）
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null

/** 沒設定 .env.local 時為 null，畫面會提示設定方式 */
export const api = client ? createApi(client) : null

/** 帳號登入；沒設定 .env.local 時為 null */
export const auth = client?.auth ?? null

/**
 * 看板連結用的 API：每個請求都帶 x-share-token 標頭，資料庫靠它判斷能讀哪一群。
 * 不帶登入身分（另外的 storageKey、不保存 session），和登入的 client 互不影響。
 */
export function createShareApi(token: string) {
  if (!url || !key) return null
  return createApi(
    createClient(url, key, {
      global: { headers: { 'x-share-token': token } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'mjscore-share' },
    }),
  )
}

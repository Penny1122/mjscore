/**
 * LINE 的內建瀏覽器：Google 不允許在 App 內建的瀏覽器登入（會顯示已封鎖），
 * 在這裡按 Google 登入時，改用手機的瀏覽器重新打開同一頁。
 * LINE 看到網址帶 openExternalBrowser=1 就會用外部瀏覽器開。
 */

const EXTERNAL_PARAM = 'openExternalBrowser'

export function isLineInApp(userAgent: string = navigator.userAgent): boolean {
  return /\bLine\/\d/i.test(userAgent)
}

/** 同一頁加上 openExternalBrowser=1 */
export function externalBrowserUrl(href: string): string {
  const url = new URL(href)
  url.searchParams.set(EXTERNAL_PARAM, '1')
  return url.toString()
}

/** 在外部瀏覽器打開後，把網址上的 openExternalBrowser 拿掉，分享出去的網址才乾淨 */
export function stripExternalParam(href: string): string | null {
  const url = new URL(href)
  if (!url.searchParams.has(EXTERNAL_PARAM)) return null
  url.searchParams.delete(EXTERNAL_PARAM)
  return url.toString()
}

/**
 * 登入失敗時 Supabase 會導回來並在網址帶 error_description（query 或 hash），
 * 讀出訊息並把這些參數拿掉；沒有錯誤回傳 null。
 */
export function takeAuthError(): string | null {
  const url = new URL(window.location.href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const message = url.searchParams.get('error_description') ?? hash.get('error_description')
  if (!message) return null
  for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key)
  url.hash = ''
  window.history.replaceState(window.history.state, '', url.toString())
  return message
}

/** LINE 登入按鈕要等 Supabase 設好 LINE 供應商才顯示（Vercel 環境變數 VITE_LINE_LOGIN=1） */
export const LINE_LOGIN_ENABLED = import.meta.env.VITE_LINE_LOGIN === '1'

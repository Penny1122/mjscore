/**
 * 底色主題：這台裝置先記（localStorage），登入時另外存到帳號（user_metadata.theme），
 * 換裝置登入會套用帳號的主題；最後選的會同步到每一台。
 * 顏色定義在 index.css 的 html[data-theme='…']；深色是預設，不設 data-theme。
 * index.html 開頭有一段內嵌 script 用同一個 key 先套用，避免載入時閃一下深色；新增主題時兩邊都要加。
 */

export type ThemeId = 'dark' | 'sky' | 'lavender' | 'mint' | 'scoreking' | 'milktea' | 'felt' | 'redgold'

export type Theme = {
  id: ThemeId
  label: string
  /** 選單色塊：底色、卡片色 */
  swatch: [string, string]
  /** 手機瀏覽器網址列顏色 */
  themeColor: string
}

export const THEMES: Theme[] = [
  { id: 'dark', label: '深色', swatch: ['#020617', '#0f172a'], themeColor: '#0b1120' },
  { id: 'sky', label: '淺藍', swatch: ['#e8f2fb', '#ffffff'], themeColor: '#e8f2fb' },
  { id: 'lavender', label: '薰衣草', swatch: ['#e3c8ff', '#fbf7ff'], themeColor: '#e3c8ff' },
  { id: 'mint', label: '薄荷', swatch: ['#d0eaea', '#f7fcfc'], themeColor: '#d0eaea' },
  { id: 'scoreking', label: '計分王', swatch: ['#376b3e', '#ebebeb'], themeColor: '#376b3e' },
  { id: 'milktea', label: '奶茶', swatch: ['#f3ebe1', '#fffaf4'], themeColor: '#f3ebe1' },
  { id: 'felt', label: '牌桌綠', swatch: ['#0b1f16', '#e0b84a'], themeColor: '#0b1f16' },
  { id: 'redgold', label: '紅金', swatch: ['#1e0a0c', '#f2c14e'], themeColor: '#1e0a0c' },
]

const KEY = 'mjscore.theme'

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value)
}

export function loadTheme(): ThemeId {
  try {
    const value = localStorage.getItem(KEY)
    return isThemeId(value) ? value : 'dark'
  } catch {
    return 'dark'
  }
}

export function saveTheme(id: ThemeId): void {
  try {
    if (id === 'dark') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, id)
  } catch {
    // 無法儲存時只在這次開啟期間有效
  }
}

type ThemeSaver = (id: ThemeId) => void
let accountSaver: ThemeSaver | null = null

/** 登入時設定：選了主題後也存到帳號；登出時設回 null */
export function setAccountThemeSaver(saver: ThemeSaver | null): void {
  accountSaver = saver
}

/** 使用者選了主題：套用、存在這台裝置，登入時也存到帳號 */
export function chooseTheme(id: ThemeId): void {
  saveTheme(id)
  applyTheme(id)
  accountSaver?.(id)
}

/** 登入後帳號存的主題跟這台不同時，改用帳號的；回傳有沒有換 */
export function adoptAccountTheme(value: unknown): boolean {
  if (!isThemeId(value) || value === loadTheme()) return false
  saveTheme(value)
  applyTheme(value)
  return true
}

/** 套用到頁面：html 的 data-theme 與網址列顏色 */
export function applyTheme(id: ThemeId): void {
  const root = document.documentElement
  if (id === 'dark') delete root.dataset.theme
  else root.dataset.theme = id
  const theme = THEMES.find((t) => t.id === id)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme?.themeColor ?? '')
}

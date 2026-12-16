// 逐把計台的開局：規則設定、牌桌入座、記住上次的設定
import type { LiveGameInput, LiveGameSettings } from '../types'
import { validateSettings } from './handReplay'
import { NAME_MAX } from './validation'

/** 只當 React key 用；畫面上的門風看 seatWind（跟著莊家走） */
export const SEAT_LABELS = ['東', '南', '西', '北'] as const

export const WINDS = ['東', '南', '西', '北'] as const

/** 門風跟著莊家走：莊家是東，逆時針（座位 + 1）依序南、西、北 */
export const seatWind = (seat: number, dealerSeat: number) => WINDS[(seat - dealerSeat + 4) % 4]

/** 開局第一步：規則。欄位都是字串，方便輸入到一半的狀態 */
export type LiveSetupDraft = {
  date: string
  venue: string
  baseAmount: string
  taiAmount: string
  houseFeeMode: 'none' | 'per_jiang'
  houseFeeAmount: string
  houseFeeTimes: string
  allowMultiWin: boolean
}

/** 規則都填好時的內容；座位與起莊在牌桌上決定 */
export type LiveRules = {
  date: string
  venue: string
  settings: Omit<LiveGameSettings, 'firstDealer'>
}

export type LiveSetupValidation = {
  dateError?: string
  venueError?: string
  baseError?: string
  taiError?: string
  houseFeeAmountError?: string
  houseFeeTimesError?: string
  messages: string[]
  rules?: LiveRules
}

/** 底、每台、東錢方式、一炮多響：每台裝置記住上次開局的設定 */
type LiveDefaults = Pick<
  LiveSetupDraft,
  'baseAmount' | 'taiAmount' | 'houseFeeMode' | 'houseFeeAmount' | 'houseFeeTimes' | 'allowMultiWin'
>

const DEFAULTS_KEY = 'mjscore.liveDefaults'

const FALLBACK: LiveDefaults = {
  baseAmount: '100',
  taiAmount: '20',
  houseFeeMode: 'none',
  houseFeeAmount: '100',
  houseFeeTimes: '3',
  allowMultiWin: false,
}

export function loadLiveDefaults(storage: Pick<Storage, 'getItem'> = localStorage): LiveDefaults {
  try {
    const saved = JSON.parse(storage.getItem(DEFAULTS_KEY) ?? 'null') as Partial<LiveDefaults> | null
    if (!saved || typeof saved !== 'object') return FALLBACK
    return {
      baseAmount: typeof saved.baseAmount === 'string' ? saved.baseAmount : FALLBACK.baseAmount,
      taiAmount: typeof saved.taiAmount === 'string' ? saved.taiAmount : FALLBACK.taiAmount,
      houseFeeMode: saved.houseFeeMode === 'per_jiang' ? 'per_jiang' : 'none',
      houseFeeAmount:
        typeof saved.houseFeeAmount === 'string' ? saved.houseFeeAmount : FALLBACK.houseFeeAmount,
      houseFeeTimes:
        typeof saved.houseFeeTimes === 'string' ? saved.houseFeeTimes : FALLBACK.houseFeeTimes,
      allowMultiWin: saved.allowMultiWin === true,
    }
  } catch {
    return FALLBACK
  }
}

export function saveLiveDefaults(
  draft: LiveSetupDraft,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  const defaults: LiveDefaults = {
    baseAmount: draft.baseAmount,
    taiAmount: draft.taiAmount,
    houseFeeMode: draft.houseFeeMode,
    houseFeeAmount: draft.houseFeeAmount,
    houseFeeTimes: draft.houseFeeTimes,
    allowMultiWin: draft.allowMultiWin,
  }
  try {
    storage.setItem(DEFAULTS_KEY, JSON.stringify(defaults))
  } catch {
    // 無痕模式等存不了就算了
  }
}

const DIGITS = /^\d+$/

function parseNonNegative(value: string): number | null {
  const v = value.trim()
  if (!DIGITS.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) ? n : null
}

export function validateLiveSetup(draft: LiveSetupDraft): LiveSetupValidation {
  const result: LiveSetupValidation = { messages: [] }
  const fail = (key: keyof LiveSetupValidation, message: string) => {
    ;(result as Record<string, unknown>)[key] = message
    result.messages.push(message)
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) fail('dateError', '請選擇日期')

  const venue = draft.venue.trim()
  if (!venue) fail('venueError', '請選擇場地')
  else if ([...venue].length > NAME_MAX) fail('venueError', `場地名稱最多 ${NAME_MAX} 個字`)

  const base = parseNonNegative(draft.baseAmount)
  if (base === null) fail('baseError', '底必須是 0 以上的整數')
  const tai = parseNonNegative(draft.taiAmount)
  if (tai === null || tai === 0) fail('taiError', '每台必須是正整數')

  let houseFee: LiveGameSettings['houseFee'] = { mode: 'none' }
  if (draft.houseFeeMode === 'per_jiang') {
    const amount = parseNonNegative(draft.houseFeeAmount)
    const times = parseNonNegative(draft.houseFeeTimes)
    if (amount === null || amount === 0) fail('houseFeeAmountError', '東錢每次金額必須是正整數')
    if (times === null || times === 0) fail('houseFeeTimesError', '東錢每將次數必須是正整數')
    houseFee = { mode: 'per_jiang', amount: amount ?? 0, times: times ?? 0 }
  }

  if (result.messages.length > 0) return result

  const settings = { baseAmount: base!, taiAmount: tai!, houseFee, allowMultiWin: draft.allowMultiWin }
  // 與資料庫、重播共用同一套設定檢查（正常不會到這裡才失敗）
  const settingsError = validateSettings({ ...settings, firstDealer: 0 })
  if (settingsError) {
    result.messages.push(settingsError)
    return result
  }
  result.rules = { date: draft.date, venue, settings }
  return result
}

/** 牌桌上的座位，空位為 null；座位依逆時針排列 */
export type DraftSeats = [string | null, string | null, string | null, string | null]

/** 加入或更換玩家：名字去掉空白、不能和同桌重複 */
export function seatPlayer(
  seats: DraftSeats,
  index: number,
  name: string,
): { seats: DraftSeats } | { error: string } {
  const trimmed = name.trim()
  if (!trimmed) return { error: '請填名字' }
  if ([...trimmed].length > NAME_MAX) return { error: `名字最多 ${NAME_MAX} 個字` }
  if (seats.some((s, i) => i !== index && s === trimmed)) return { error: `${trimmed}已經在桌上` }
  const next = [...seats] as DraftSeats
  next[index] = trimmed
  return { seats: next }
}

/** 交換兩個座位上的人 */
export function swapSeats<T extends (string | null)[]>(seats: T, a: number, b: number): T {
  const next = [...seats] as T
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}

/** 四位都坐好時產生開局內容 */
export function buildLiveGameInput(
  rules: LiveRules,
  seats: DraftSeats,
  firstDealer: number,
): LiveGameInput | null {
  if (seats.some((s) => !s)) return null
  return {
    date: rules.date,
    venue: rules.venue,
    seats: seats as LiveGameInput['seats'],
    settings: { ...rules.settings, firstDealer },
  }
}

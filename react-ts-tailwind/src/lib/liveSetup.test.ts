import { describe, expect, it } from 'vitest'
import {
  buildLiveGameInput,
  loadLiveDefaults,
  saveLiveDefaults,
  seatPlayer,
  seatWind,
  swapSeats,
  validateLiveSetup,
  type DraftSeats,
  type LiveSetupDraft,
} from './liveSetup'

const draft = (patch: Partial<LiveSetupDraft> = {}): LiveSetupDraft => ({
  date: '2026-12-15',
  venue: '阿明家',
  baseAmount: '100',
  taiAmount: '20',
  houseFeeMode: 'none',
  houseFeeAmount: '100',
  houseFeeTimes: '3',
  allowMultiWin: false,
  ...patch,
})

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  }
}

describe('validateLiveSetup', () => {
  it('填好時產生規則，場地去掉前後空白', () => {
    const v = validateLiveSetup(draft({ venue: ' 阿明家 ' }))
    expect(v.messages).toEqual([])
    expect(v.rules).toEqual({
      date: '2026-12-15',
      venue: '阿明家',
      settings: { baseAmount: 100, taiAmount: 20, houseFee: { mode: 'none' }, allowMultiWin: false },
    })
  })

  it('東錢計入時帶出每次金額與每將次數', () => {
    const v = validateLiveSetup(draft({ houseFeeMode: 'per_jiang', houseFeeAmount: '50', houseFeeTimes: '4' }))
    expect(v.rules?.settings.houseFee).toEqual({ mode: 'per_jiang', amount: 50, times: 4 })
  })

  it('東錢不計入時不檢查金額與次數', () => {
    expect(validateLiveSetup(draft({ houseFeeAmount: '', houseFeeTimes: '0' })).rules).toBeDefined()
  })

  it('底可以是 0，每台不行', () => {
    expect(validateLiveSetup(draft({ baseAmount: '0' })).rules?.settings.baseAmount).toBe(0)
    const v = validateLiveSetup(draft({ taiAmount: '0' }))
    expect(v.rules).toBeUndefined()
    expect(v.taiError).toBe('每台必須是正整數')
  })

  it('場地必填、最多 30 字', () => {
    expect(validateLiveSetup(draft({ venue: '  ' })).venueError).toBe('請選擇場地')
    expect(validateLiveSetup(draft({ venue: '一'.repeat(31) })).venueError).toBe('場地名稱最多 30 個字')
  })

  it('東錢計入時金額與次數要是正整數', () => {
    const v = validateLiveSetup(draft({ houseFeeMode: 'per_jiang', houseFeeAmount: '0', houseFeeTimes: '' }))
    expect(v.houseFeeAmountError).toBe('東錢每次金額必須是正整數')
    expect(v.houseFeeTimesError).toBe('東錢每將次數必須是正整數')
  })
})

describe('牌桌入座', () => {
  const empty: DraftSeats = [null, null, null, null]

  it('加入玩家：名字去掉空白，不能和同桌重複；換回自己可以', () => {
    const r = seatPlayer(empty, 2, ' 小陳 ')
    expect(r).toEqual({ seats: [null, null, '小陳', null] })
    if (!('seats' in r)) return
    expect(seatPlayer(r.seats, 0, '小陳')).toEqual({ error: '小陳已經在桌上' })
    expect(seatPlayer(r.seats, 2, '小陳')).toEqual({ seats: r.seats })
    expect(seatPlayer(r.seats, 1, ' ')).toEqual({ error: '請填名字' })
    expect(seatPlayer(r.seats, 1, '一'.repeat(31))).toEqual({ error: '名字最多 30 個字' })
  })

  it('交換座位', () => {
    expect(swapSeats(['A', 'B', null, 'D'] as DraftSeats, 0, 2)).toEqual([null, 'B', 'A', 'D'])
  })

  it('四位都坐好才產生開局內容，帶上起莊', () => {
    const rules = validateLiveSetup(draft()).rules!
    expect(buildLiveGameInput(rules, ['A', 'B', null, 'D'], 0)).toBeNull()
    expect(buildLiveGameInput(rules, ['A', 'B', 'C', 'D'], 2)).toEqual({
      date: '2026-12-15',
      venue: '阿明家',
      seats: ['A', 'B', 'C', 'D'],
      settings: { ...rules.settings, firstDealer: 2 },
    })
  })

  it('莊家是東，逆時針依序南、西、北', () => {
    expect([0, 1, 2, 3].map((s) => seatWind(s, 0))).toEqual(['東', '南', '西', '北'])
    expect([0, 1, 2, 3].map((s) => seatWind(s, 2))).toEqual(['西', '北', '東', '南'])
  })
})

describe('記住上次開局的設定', () => {
  it('沒有存過時用預設值', () => {
    expect(loadLiveDefaults(memoryStorage())).toMatchObject({
      baseAmount: '100',
      taiAmount: '20',
      houseFeeMode: 'none',
      allowMultiWin: false,
    })
  })

  it('存了之後讀得回來，不記日期與場地', () => {
    const storage = memoryStorage()
    saveLiveDefaults(
      draft({ baseAmount: '50', taiAmount: '10', houseFeeMode: 'per_jiang', allowMultiWin: true }),
      storage,
    )
    const loaded = loadLiveDefaults(storage)
    expect(loaded).toEqual({
      baseAmount: '50',
      taiAmount: '10',
      houseFeeMode: 'per_jiang',
      houseFeeAmount: '100',
      houseFeeTimes: '3',
      allowMultiWin: true,
    })
    expect(loaded).not.toHaveProperty('venue')
  })

  it('資料損壞時用預設值', () => {
    const storage = memoryStorage()
    storage.setItem('mjscore.liveDefaults', '{壞掉')
    expect(loadLiveDefaults(storage).baseAmount).toBe('100')
  })
})
